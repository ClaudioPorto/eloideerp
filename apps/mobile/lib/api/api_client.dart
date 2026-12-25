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

/// A sessão terminou ou foi encerrada em outro aparelho. O app volta para a entrada.
class SessionEnded extends ApiException {
  const SessionEnded() : super('Sua sessão terminou. Entre de novo para continuar.');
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

  static const _timeout = Duration(seconds: 20);
  static const _failed = 'Não foi possível concluir. Tente de novo em instantes.';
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
      throw ApiException(_signInMessage(response.statusCode, _error(response)['code']));
    }
    final cookie = _sessionCookie.stringMatch(response.headers['set-cookie'] ?? '');
    if (cookie == null) throw const ApiException(_failed);
    await _store.write(cookie);
    _cookie = cookie;
    signedIn.value = true;
  }

  /// Encerra a sessão no servidor e apaga a do aparelho. Sem internet, falha sem apagar: a sessão
  /// continuaria valendo no servidor.
  Future<void> signOut() async {
    final response = await _send('POST', 'auth/sign-out', const {});
    if (response.statusCode != 200 && response.statusCode != 401) {
      throw const ApiException(_failed);
    }
    await _forget();
  }

  Future<dynamic> get(String path) async => _read(await _send('GET', path));

  Future<dynamic> post(String path, Map<String, Object?> body) async =>
      _read(await _send('POST', path, body));

  Future<dynamic> put(String path, Map<String, Object?> body) async =>
      _read(await _send('PUT', path, body));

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
      throw const ApiException('Sem conexão com o servidor. Verifique a internet.');
    }
  }

  Future<dynamic> _read(http.Response response) async {
    final status = response.statusCode;
    if (status == 401) {
      await _forget();
      throw const SessionEnded();
    }
    if (status >= 200 && status < 300) {
      return response.body.isEmpty ? null : jsonDecode(utf8.decode(response.bodyBytes));
    }
    // Nestes casos a mensagem da API já vem em português, pronta para a pessoa ler.
    final message = _error(response)['message'];
    throw ApiException(
      const {400, 403, 404, 409}.contains(status) && message is String ? message : _failed,
    );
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

  static String _signInMessage(int status, Object? code) => switch (code) {
    'ACCOUNT_RATE_LIMITED' =>
      'Muitas tentativas nesta conta. Aguarde 15 minutos ou redefina a senha no site.',
    'INVALID_EMAIL' => 'Informe um e-mail válido.',
    'INVALID_EMAIL_OR_PASSWORD' => 'E-mail ou senha incorretos.',
    'EMAIL_NOT_VERIFIED' => 'Confirme seu e-mail antes de entrar. Enviamos um novo link para você.',
    _ when status == 429 => 'Muitas tentativas. Aguarde um minuto e tente de novo.',
    _ => _failed,
  };
}
