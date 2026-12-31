import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'session_store.dart';

/// Falha com uma mensagem pronta para a pessoa ler.
class ApiException implements Exception {
  const ApiException(this.message);

  final String message;

  @override
  String toString() => message;
}

/// O pedido pode dar certo mais tarde, sem mudar nada nele.
class TemporaryFailure extends ApiException {
  const TemporaryFailure([
    super.message = 'Não foi possível concluir. Tente de novo em instantes.',
  ]);
}

/// A API não respondeu: sem internet, servidor fora do ar ou Wi-Fi que ainda pede login.
class Unreachable extends TemporaryFailure {
  const Unreachable() : super('Sem conexão com o servidor. Verifique a internet.');
}

/// A API negou o acesso, por exemplo porque o contrato terminou. Volta a valer se ele for renovado.
class AccessDenied extends ApiException {
  const AccessDenied(super.message);
}

/// A API não achou o que foi pedido.
class NotFound extends ApiException {
  const NotFound(super.message);
}

/// A sessão terminou ou foi encerrada em outro aparelho. O app volta para a entrada.
class SessionEnded extends ApiException {
  const SessionEnded() : super('Sua sessão terminou. Entre de novo para continuar.');
}

/// O e-mail ou a senha não conferem.
class WrongPassword extends ApiException {
  const WrongPassword() : super('E-mail ou senha incorretos.');
}

/// Chama a mesma API da web, pelo endereço do site, com a mesma sessão em cookie (ADR-0005).
class ApiClient {
  ApiClient({required this.site, required this._store, http.Client? client})
    : _http = client ?? http.Client();

  /// Endereço do site, sem caminho. A API fica em `/api/v1`.
  final Uri site;
  final SessionStore _store;
  final http.Client _http;
  String? _cookie;

  /// `null` enquanto a sessão guardada ainda não foi lida.
  final ValueNotifier<bool?> signedIn = ValueNotifier(null);

  /// Quantas vezes alguém entrou. As telas de quem entrou antes são descartadas.
  int get signIns => _signIns;
  int _signIns = 0;

  static const _timeout = Duration(seconds: 20);
  static final _sessionCookie = RegExp(r'(?:__Secure-)?eloide\.session_token=[^;,\s]+');

  Future<void> restore() async {
    _cookie = await _store.read();
    signedIn.value = _cookie != null;
  }

  Future<void> signIn(String email, String password) async {
    final response = await _send('POST', 'auth/sign-in/email', {
      'email': email,
      'password': password,
    });
    if (response.statusCode != 200) {
      final code = _error(response)['code'];
      if (code == 'INVALID_EMAIL_OR_PASSWORD') throw const WrongPassword();
      throw ApiException(_authMessage(response.statusCode, code));
    }
    final cookie = _sessionCookie.stringMatch(response.headers['set-cookie'] ?? '');
    if (cookie == null) throw const TemporaryFailure();
    await _store.write(cookie);
    _cookie = cookie;
    _signIns++;
    // Com a trava ativa, dá para entrar por cima de outra sessão: quem escuta precisa saber.
    signedIn.value = false;
    signedIn.value = true;
  }

  /// Cria a conta. Só dá para entrar depois de abrir o link que chega por e-mail.
  Future<void> signUp({
    required String name,
    required String email,
    required String password,
  }) async {
    final response = await _send('POST', 'auth/sign-up/email', {
      'name': name,
      'email': email,
      'password': password,
    });
    if (response.statusCode != 200) {
      throw ApiException(_authMessage(response.statusCode, _error(response)['code']));
    }
  }

  /// Encerra a sessão no servidor e apaga a do aparelho. Sem internet, falha sem apagar: a sessão
  /// continuaria valendo no servidor.
  Future<void> signOut() async {
    final response = await _send('POST', 'auth/sign-out', const {});
    if (response.statusCode != 200 && response.statusCode != 401) {
      throw const TemporaryFailure();
    }
    await _forget();
  }

  Future<dynamic> get(String path) => request('GET', path);

  Future<dynamic> post(String path, Map<String, Object?> body) => request('POST', path, body);

  Future<dynamic> request(String method, String path, [Map<String, Object?>? body]) async {
    final cookie = _cookie;
    final response = await _send(method, path, body);
    if (response.statusCode == 401) {
      // A recusa de uma sessão antiga não derruba a de quem acabou de entrar.
      if (cookie == _cookie) await _forget();
      throw const SessionEnded();
    }
    return _read(response);
  }

  Future<http.Response> _send(String method, String path, [Map<String, Object?>? body]) async {
    final request = http.Request(method, site.resolve('/api/v1/$path'))
      // Um redirecionamento levaria a sessão para outro endereço.
      ..followRedirects = false
      ..headers['Accept'] = 'application/json';
    if (method != 'GET') request.headers['Origin'] = site.origin;
    if (_cookie case final cookie?) request.headers['Cookie'] = cookie;
    if (body != null) {
      request.headers['Content-Type'] = 'application/json';
      request.body = jsonEncode(body);
    }
    try {
      return await _http.send(request).then(http.Response.fromStream).timeout(_timeout);
    } on Exception {
      throw const Unreachable();
    }
  }

  static dynamic _read(http.Response response) {
    final status = response.statusCode;
    // Um Wi-Fi que pede login responde no lugar da API, com uma página ou um redirecionamento.
    if (status >= 300 && status < 400) throw const Unreachable();
    if (status >= 200 && status < 300) {
      if (response.body.isEmpty) return null;
      try {
        return jsonDecode(utf8.decode(response.bodyBytes));
      } on FormatException {
        throw const Unreachable();
      }
    }
    // Nestes casos a mensagem da API já vem em português, pronta para a pessoa ler. Sem ela, quem
    // respondeu não foi a API.
    final message = _error(response)['message'];
    if (!const {400, 403, 404, 409}.contains(status) || message is! String) {
      throw const TemporaryFailure();
    }
    throw switch (status) {
      403 => AccessDenied(message),
      404 => NotFound(message),
      _ => ApiException(message),
    };
  }

  Future<void> _forget() async {
    _cookie = null;
    await _store.write(null);
    signedIn.value = false;
  }

  static Map<String, dynamic> _error(http.Response response) {
    try {
      final body = jsonDecode(utf8.decode(response.bodyBytes));
      return body is Map<String, dynamic> ? body : const {};
    } on FormatException {
      return const {};
    }
  }

  static String _authMessage(int status, Object? code) => switch (code) {
    'ACCOUNT_RATE_LIMITED' =>
      'Muitas tentativas nesta conta. Aguarde 15 minutos ou redefina a senha no site.',
    'INVALID_EMAIL' => 'Informe um e-mail válido.',
    'PASSWORD_TOO_SHORT' => 'A senha precisa ter pelo menos 10 caracteres.',
    'PASSWORD_TOO_LONG' => 'A senha pode ter no máximo 128 caracteres.',
    'EMAIL_NOT_VERIFIED' => 'Confirme seu e-mail antes de entrar. Enviamos um novo link para você.',
    _ when status == 429 => 'Muitas tentativas. Aguarde um minuto e tente de novo.',
    _ => const TemporaryFailure().message,
  };
}
