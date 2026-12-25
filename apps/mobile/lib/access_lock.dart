import 'dart:convert';

import 'package:flutter/foundation.dart';

import 'api/api_client.dart';
import 'api/session_store.dart';
import 'device_auth.dart';

/// A senha lembrada e a trava do app. Ligada, o app pede digital, rosto ou PIN para abrir, e a
/// mesma confirmação entra de novo quando a sessão termina. Funciona sem internet enquanto houver
/// sessão. Avisa quem escuta quando muda.
class AccessLock extends ChangeNotifier {
  AccessLock({
    required this._api,
    required this._store,
    required this._auth,
    this._now = DateTime.now,
  }) {
    _api.signedIn.addListener(_openAfterSignIn);
  }

  /// Tempo fora do app sem precisar confirmar de novo.
  static const tolerance = Duration(minutes: 5);

  final ApiClient _api;
  final SessionStore _store;
  final DeviceAuth _auth;
  final DateTime Function() _now;
  int _signIns = 0;

  String? _password;
  DateTime? _leftAt;

  /// Se o aparelho tem bloqueio de tela para confirmar quem é.
  bool get available => _available;
  bool _available = false;

  bool get enabled => _enabled;
  bool _enabled = false;

  /// E-mail da conta lembrada.
  String? get email => _email;
  String? _email;

  /// O conteúdo do app fica coberto até a confirmação.
  bool get locked => _locked;
  bool _locked = false;

  bool get remembersPassword => _password != null;

  /// Se a confirmação basta para entrar, sem digitar a senha.
  bool get canUnlock =>
      _available && _enabled && (_api.signedIn.value == true || remembersPassword);

  /// Lê o que o aparelho guarda. Chamado uma vez, antes de `ApiClient.restore`.
  Future<void> restore() async {
    _available = await _auth.available;
    final saved = _decode(await _store.read());
    if (saved == null) return;
    _enabled = true;
    _email = saved['email'] as String?;
    _password = saved['password'] as String?;
    _locked = true;
    notifyListeners();
  }

  /// Entra com a senha digitada. Com [remember], ela passa a ser lembrada; sem, a anterior é
  /// esquecida.
  Future<void> signIn(String email, String password, {required bool remember}) async {
    await _api.signIn(email, password);
    // Já entrou: uma falha do armazenamento não pode parecer senha errada.
    try {
      remember ? await _save(email, password) : await disable();
    } on Exception {
      _enabled = false;
    }
  }

  /// Pede a confirmação ao aparelho. Sem sessão, entra com a senha lembrada.
  Future<void> unlock() async {
    if (!await _auth.confirm()) return;
    if (_api.signedIn.value != true) {
      final (email, password) = (_email, _password);
      if (email == null || password == null) return;
      try {
        await _api.signIn(email, password);
      } on WrongPassword {
        await _save(email, null);
        throw const ApiException('A senha mudou. Digite a nova para continuar.');
      }
    } else {
      _setLocked(false);
    }
  }

  /// Liga a trava para quem já entrou. A senha não é conhecida aqui: passa a ser lembrada na
  /// próxima vez que for digitada. Falso se a pessoa não confirmou.
  Future<bool> enable(String? email) async {
    if (!await _auth.confirm()) return false;
    await _save(email, null);
    return true;
  }

  /// Desliga a trava e apaga a senha do aparelho.
  Future<void> disable() async {
    await _store.write(null);
    _enabled = false;
    _email = null;
    _password = null;
    notifyListeners();
  }

  void left() => _leftAt ??= _now();

  /// Volta a pedir a confirmação depois de um tempo fora.
  Future<void> returned() async {
    final leftAt = _leftAt;
    _leftAt = null;
    if (_enabled && leftAt != null && _now().difference(leftAt).abs() >= tolerance) {
      _setLocked(true);
    }
    // O bloqueio de tela pode ter sido criado ou retirado enquanto o app estava fora.
    final available = await _auth.available;
    if (available == _available) return;
    _available = available;
    notifyListeners();
  }

  Future<void> _save(String? email, String? password) async {
    await _store.write(jsonEncode({'email': email, 'password': password}));
    _enabled = true;
    _email = email;
    _password = password;
    notifyListeners();
  }

  /// Quem acabou de entrar já provou quem é. Destrava antes de as telas mudarem, para que elas não
  /// peçam a confirmação de novo.
  void _openAfterSignIn() {
    if (_api.signIns == _signIns) return;
    _signIns = _api.signIns;
    _setLocked(false);
  }

  void _setLocked(bool value) {
    _locked = value;
    notifyListeners();
  }

  static Map<String, dynamic>? _decode(String? saved) {
    if (saved == null) return null;
    try {
      return jsonDecode(saved) as Map<String, dynamic>;
    } on FormatException {
      return null;
    }
  }
}
