import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/foundation.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import 'offline_store.dart';
import 'operation.dart';

/// A sessão mudou enquanto a resposta não chegava.
class _Abandoned implements Exception {
  const _Abandoned();
}

/// Faz o app funcionar sem internet (ADR-0008). As telas leem a cópia guardada no aparelho, e todo
/// registro é guardado antes de ser enviado. Com internet, envia o que falta e renova a cópia.
class SyncService extends ChangeNotifier {
  /// `connected` avisa quando o aparelho entra em uma rede. É só uma dica: quem diz se há internet
  /// é a resposta da API.
  SyncService({
    required this.api,
    required this._store,
    this._connected = const Stream<void>.empty(),
    this.driving = false,
  }) {
    api.signedIn.addListener(_sessionChanged);
  }

  final ApiClient api;

  /// Se é o app de quem dirige, que mostra os turnos e não mostra orçamentos nem obrigações.
  final bool driving;
  final OfflineStore _store;
  final Stream<void> _connected;

  /// Quanto um formulário espera a API antes de fechar e deixar o envio para depois.
  static const _patience = Duration(seconds: 8);
  static const _firstRetry = Duration(seconds: 15);
  static const _lastRetry = Duration(minutes: 5);

  // O que fica no aparelho.
  String? _user;

  /// Se a sessão atual é de `_user`. Até confirmar, a cópia não aparece.
  bool _confirmed = false;

  /// Se a sessão terminou, mesmo que antes de o arquivo ser lido.
  bool _mustConfirm = false;
  Json? _snapshot;
  DateTime? _savedAt;
  List<Operation> _queue = [];

  /// Cadastro de empresa que ainda não foi salvo, e de quem é.
  ({String user, Json content})? _setup;

  Workspace? _workspace;
  Future<void>? _loading;
  bool _loaded = false;
  bool _lostData = false;
  Object? _error;

  bool _syncing = false;
  Future<void>? _flushing;

  /// Se a API confirmou a sessão nesta sincronização. Sem isso, nada é enviado.
  bool _ready = false;
  bool _again = false;
  Operation? _sending;
  int _failures = 0;

  /// Muda a cada entrada e saída, para descartar respostas da sessão anterior.
  int _session = 0;
  Timer? _retry;
  StreamSubscription<void>? _subscription;
  bool _active = false;

  /// Na troca de conta, a tela inicial nova abre antes de a anterior fechar.
  int _screens = 0;
  Future<void> _writing = Future.value();
  final Map<String, Completer<bool>> _waiters = {};

  /// `null` enquanto não há o que mostrar.
  Workspace? get workspace => _workspace;

  /// Se ainda pode aparecer algo sem a pessoa fazer nada.
  bool get isLoading => !_loaded || _syncing;
  bool get isSyncing => _syncing;

  /// Por que a última sincronização não terminou.
  Object? get error => _error;
  DateTime? get savedAt => _savedAt;

  /// O que a pessoa já preencheu no cadastro de uma empresa nova.
  Json? get setup => _confirmed && _setup?.user == _user ? _setup?.content : null;

  /// Guarda o cadastro só neste aparelho. `null` apaga.
  Future<void> keepSetup(Json? content) async {
    _setup = content == null ? null : (user: _user!, content: content);
    await _save();
    notifyListeners();
  }

  /// Se o que estava guardado no aparelho não pôde ser lido.
  bool get lostData => _lostData;

  Iterable<Operation> get _mine =>
      _confirmed ? _queue.where((item) => item.user == _user) : const [];

  /// O que ainda não chegou à API, do mais antigo para o mais novo.
  List<Operation> get unsent => _mine.where((item) => item.state != OperationState.sent).toList();
  int get waitingCount => _mine.where((item) => item.state == OperationState.waiting).length;
  int get refusedCount => _mine.where((item) => item.state == OperationState.refused).length;

  bool canDiscard(Operation operation) => operation.canDiscard && operation != _sending;

  /// Começa a acompanhar a conexão. Chamado quando a tela inicial abre.
  Future<void> start() async {
    _screens++;
    _active = true;
    _subscription ??= _connected.listen((_) {
      if (!_syncing && (_error != null || waitingCount > 0)) {
        _failures = 0;
        sync();
      }
    });
    await _load();
    if (_active) await sync();
  }

  /// Para de tentar sozinho, quando a tela inicial fecha ou o app sai da frente.
  void pause() {
    _active = false;
    _retry?.cancel();
  }

  void stop() {
    if (--_screens > 0) return;
    pause();
    _subscription?.cancel();
    _subscription = null;
  }

  Future<void> resume() {
    _active = true;
    return sync();
  }

  /// Envia o que falta e renova a cópia. Não falha: o resultado fica em `error`.
  Future<void> sync() async {
    if (_syncing) {
      // Os números que estão chegando podem não ter o que for enviado agora.
      _again = true;
      try {
        await _flush();
      } on Exception {
        // A sincronização em andamento vai encontrar o mesmo problema.
      }
      return;
    }
    var abandoned = false;
    _syncing = true;
    _retry?.cancel();
    notifyListeners();
    try {
      await _load();
      do {
        _again = false;
        await _syncOnce();
      } while (_again);
      _error = null;
      // Com a API no ar, o que sobrou falhou sozinho: a espera cresce também.
      _failures = waitingCount > 0 ? _failures + 1 : 0;
    } on SessionEnded {
      // O app já voltou para a entrada. O que falta enviar espera a mesma pessoa entrar de novo.
      abandoned = true;
    } on _Abandoned {
      abandoned = true;
    } on Object catch (error) {
      _error = error;
      _failures++;
    } finally {
      _syncing = false;
      _ready = false;
      _release();
      _scheduleRetry();
      notifyListeners();
    }
    // Alguém já entrou de novo, e o pedido de sincronizar dessa sessão chegou durante esta.
    if (abandoned && _active && api.signedIn.value == true) await sync();
  }

  Future<void> _syncOnce() async {
    _ready = false;
    final me = await _current<dynamic>(api.get('me')) as Json;
    _adopt(me['email']);
    _ready = true;
    await _flush();
    // Só o que já estava na API antes da leitura sai da fila.
    final included = _mine.where((item) => item.state == OperationState.sent).toSet();
    final snapshot = await _current(Workspace.fetch(api, me, todayInBrazil(), driving: driving));
    _snapshot = snapshot;
    _savedAt = DateTime.now();
    _queue.removeWhere(included.contains);
    await _changed();
  }

  /// A resposta só vale se a sessão ainda é a mesma.
  Future<T> _current<T>(Future<T> answer) async {
    final session = _session;
    try {
      final value = await answer;
      if (session != _session) throw const _Abandoned();
      return value;
    } on SessionEnded {
      rethrow;
    } on ApiException {
      if (session != _session) throw const _Abandoned();
      rethrow;
    }
  }

  void _adopt(String email) {
    if (_user != email) {
      _user = email;
      _snapshot = null;
      _savedAt = null;
    }
    if (!_confirmed) {
      _confirmed = true;
      _rebuild();
      notifyListeners();
    }
  }

  /// Guarda o registro no aparelho e tenta enviar. Devolve `true` se a API recebeu e `false` se o
  /// envio ficou para depois. Se a API recusar enquanto o formulário espera, falha com o motivo e
  /// não guarda nada.
  Future<bool> submit(Operation operation) async {
    final waiter = _waiters[operation.id] = Completer<bool>();
    final answer = waiter.future.timeout(
      _patience,
      onTimeout: () {
        _waiters.remove(operation.id);
        return false;
      },
    )..ignore();
    _queue.add(operation);
    try {
      await _save();
    } on Object {
      _queue.remove(operation);
      _waiters.remove(operation.id);
      if (!waiter.isCompleted) waiter.complete(false);
      rethrow;
    }
    _rebuild();
    notifyListeners();
    unawaited(sync());
    return answer;
  }

  /// Envia em ordem. O que falha sozinho não segura os outros; sem internet, para.
  Future<void> _flush() async {
    if (_ready) await (_flushing ??= _sendAll().whenComplete(() => _flushing = null));
  }

  Future<void> _sendAll() async {
    final skipped = <Operation>{};
    try {
      for (var operation = _next(skipped); operation != null; operation = _next(skipped)) {
        _sending = operation;
        if (!operation.attempted) {
          operation.attempted = true;
          await _saveIfPossible();
        }
        try {
          await _current<dynamic>(api.request(operation.method, operation.path, operation.body));
          operation.state = OperationState.sent;
          _waiters.remove(operation.id)?.complete(true);
        } on Unreachable {
          rethrow;
        } on SessionEnded {
          rethrow;
        } on TemporaryFailure {
          skipped.add(operation);
        } on AccessDenied {
          skipped.add(operation);
        } on ApiException catch (error) {
          if (_waiters.remove(operation.id) case final waiter?) {
            _queue.remove(operation);
            waiter.completeError(error);
          } else {
            operation
              ..state = OperationState.refused
              ..refusal = error.message;
          }
        }
        _sending = null;
        await _changed();
      }
    } finally {
      _sending = null;
      _release();
    }
  }

  Operation? _next(Set<Operation> skipped) {
    final missing = <Operation>[];
    for (final operation in _mine) {
      if (operation.state == OperationState.sent) continue;
      if (operation.state == OperationState.waiting &&
          !skipped.contains(operation) &&
          !missing.any(operation.waitsFor)) {
        return operation;
      }
      missing.add(operation);
    }
    return null;
  }

  /// Libera os formulários: o que não foi enviado até aqui fica para depois.
  void _release() {
    final waiters = _waiters.values.toList();
    _waiters.clear();
    for (final waiter in waiters) {
      waiter.complete(false);
    }
  }

  /// Tenta de novo um registro recusado.
  Future<void> retry(Operation operation) async {
    operation
      ..state = OperationState.waiting
      ..refusal = null;
    await _changed();
    await sync();
  }

  /// Apaga do aparelho um registro que não está na API.
  Future<void> discard(Operation operation) async {
    if (!canDiscard(operation)) return;
    _queue.remove(operation);
    if (operation.type == OperationType.contact) {
      // O que só dizia respeito a ele sai junto; o resto que o citava segue sem ele.
      _queue.removeWhere(
        (item) =>
            item.path.endsWith('/suppliers/${operation.id}') ||
            (item.type == OperationType.productEdit &&
                item.body.length == 1 &&
                item.body['supplierId'] == operation.id),
      );
      for (final Operation(:body) in _queue) {
        for (final field in ['contactId', 'supplierId']) {
          if (body[field] == operation.id) body[field] = null;
        }
      }
    }
    if (operation.type == OperationType.product) {
      // O orçamento tem o nome e o preço, e segue sem baixar o estoque.
      for (final item in _queue.where((item) => item.quoteId != null)) {
        for (final line in (item.body['items'] as List? ?? const []).cast<Json>()) {
          if (line['productId'] == operation.id) line['productId'] = null;
        }
      }
    }
    await _changed();
    if (waitingCount > 0) await sync();
  }

  /// Encerra a sessão e apaga do aparelho a cópia e o que não foi enviado. Exige internet.
  Future<void> signOut() async {
    final user = _user;
    await api.signOut();
    _queue.removeWhere((item) => item.user == user);
    _snapshot = null;
    _savedAt = null;
    _setup = null;
    await _changed();
  }

  void _sessionChanged() {
    _session++;
    _error = null;
    if (api.signedIn.value == true) {
      // Outra pessoa pode ter entrado sem a tela inicial ter fechado.
      if (_active) sync();
      return;
    }
    // Já, e não depois de ler o arquivo: a entrada seguinte pode vir na mesma chamada.
    _confirmed = false;
    _mustConfirm = true;
    if (_loaded) _changed();
  }

  void _scheduleRetry() {
    if (!_active || (_error == null && waitingCount == 0)) return;
    if (api.signedIn.value != true) return;
    final wait = _firstRetry * pow(2, min(_failures, 10)).toInt();
    _retry = Timer(wait < _lastRetry ? wait : _lastRetry, sync);
  }

  void _rebuild() {
    final snapshot = _confirmed ? _snapshot : null;
    _workspace = snapshot == null
        ? null
        : Workspace.fromSnapshot(
            snapshot,
            sync: this,
            operations: _mine.where((item) => item.state != OperationState.refused),
          );
  }

  Future<void> _changed() {
    _rebuild();
    notifyListeners();
    return _saveIfPossible();
  }

  /// Se gravar falhar, o arquivo anterior continua valendo: no máximo, um registro é enviado de
  /// novo, e a API não o duplica.
  Future<void> _saveIfPossible() async {
    try {
      await _save();
    } on Object catch (error) {
      debugPrint('Cópia do aparelho não gravada: ${error.runtimeType}');
    }
  }

  Future<void> _load() => _loading ??= _read();

  Future<void> _read() async {
    try {
      if (await _store.read() case final content?) {
        final Json json = jsonDecode(content);
        _user = json['user'];
        _confirmed = json['confirmed'] && !_mustConfirm;
        _snapshot = json['snapshot'];
        _savedAt = DateTime.tryParse(json['savedAt'] ?? '');
        _queue = [for (final item in json['queue'] as List) Operation.fromJson(item)];
        if (json['setup'] case {'user': final String user, 'content': final Json content}) {
          _setup = (user: user, content: content);
        }
        _rebuild();
      }
    } on Object {
      _user = null;
      _confirmed = false;
      _snapshot = null;
      _workspace = null;
      _queue = [];
      _setup = null;
      _lostData = true;
    }
    _loaded = true;
    notifyListeners();
  }

  /// Um de cada vez, na ordem em que foram pedidos.
  Future<void> _save() {
    final content = jsonEncode({
      'user': _user,
      'confirmed': _confirmed,
      'snapshot': _snapshot,
      'savedAt': _savedAt?.toIso8601String(),
      'queue': _queue,
      if (_setup case (:final user, :final content)) 'setup': {'user': user, 'content': content},
    });
    final writing = _writing.then((_) => _store.write(content));
    _writing = writing.then((_) {}, onError: (_) {});
    return writing;
  }
}
