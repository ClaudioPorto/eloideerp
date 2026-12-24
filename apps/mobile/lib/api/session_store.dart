import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Guarda o cookie da sessão entre uma abertura e outra do app.
abstract class SessionStore {
  Future<String?> read();
  Future<void> write(String? cookie);
}

/// Usa o Keychain do iOS e o Keystore do Android. A senha nunca é guardada.
class SecureSessionStore implements SessionStore {
  const SecureSessionStore();

  static const _key = 'session';
  static const _storage = FlutterSecureStorage(
    iOptions: IOSOptions(accessibility: KeychainAccessibility.unlocked_this_device),
  );

  @override
  Future<String?> read() async {
    try {
      return await _storage.read(key: _key);
    } on PlatformException {
      // A chave do aparelho mudou, e o que estava guardado não pode mais ser lido.
      return null;
    }
  }

  @override
  Future<void> write(String? cookie) =>
      cookie == null ? _storage.delete(key: _key) : _storage.write(key: _key, value: cookie);
}
