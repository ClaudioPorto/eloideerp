import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Guarda um segredo entre uma abertura e outra do app: o cookie da sessão ou a senha lembrada.
abstract class SessionStore {
  Future<String?> read();
  Future<void> write(String? value);
}

/// Usa o Keychain do iOS e o Keystore do Android, fora do backup do aparelho.
class SecureSessionStore implements SessionStore {
  const SecureSessionStore([this._key = 'session']);

  final String _key;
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
  Future<void> write(String? value) =>
      value == null ? _storage.delete(key: _key) : _storage.write(key: _key, value: value);
}
