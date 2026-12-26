import 'dart:convert';
import 'dart:io';

import 'package:cryptography/cryptography.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path_provider/path_provider.dart';

/// O que estava guardado não pode mais ser lido.
class UnreadableStore implements Exception {
  const UnreadableStore();
}

/// Guarda no aparelho a cópia dos dados e os registros que ainda não foram enviados.
abstract class OfflineStore {
  /// `null` se não há nada guardado.
  Future<String?> read();

  /// Troca o conteúdo inteiro. Quando termina, ele já está gravado.
  Future<void> write(String content);
}

/// Arquivo cifrado na pasta do app. A chave fica no Keychain do iOS ou no Keystore do Android.
class EncryptedFileStore implements OfflineStore {
  EncryptedFileStore({this._storage = _secure, this._folder});

  static const _secure = FlutterSecureStorage(
    iOptions: IOSOptions(accessibility: KeychainAccessibility.unlocked_this_device),
  );

  static const _keyName = 'offline-key';
  static final _cipher = AesGcm.with256bits();

  final FlutterSecureStorage _storage;

  /// Pasta do arquivo, para os testes. Sem ela, a dos dados do app.
  final Directory? _folder;
  SecretKey? _key;

  Future<File> _file() async =>
      File('${(_folder ?? await getApplicationSupportDirectory()).path}/offline.bin');

  @override
  Future<String?> read() async {
    final file = await _file();
    if (!await file.exists()) return null;
    try {
      final key = _key ??= SecretKey(base64Decode((await _storage.read(key: _keyName))!));
      final box = SecretBox.fromConcatenation(
        await file.readAsBytes(),
        nonceLength: _cipher.nonceLength,
        macLength: _cipher.macAlgorithm.macLength,
      );
      return utf8.decode(await _cipher.decrypt(box, secretKey: key));
    } on Object catch (error) {
      debugPrint('Cópia do aparelho ilegível: ${error.runtimeType}');
      throw const UnreadableStore();
    }
  }

  @override
  Future<void> write(String content) async {
    final file = await _file();
    final key = _key ??= await _newKey();
    final box = await _cipher.encrypt(utf8.encode(content), secretKey: key);
    // Se o app fechar no meio, o arquivo anterior continua inteiro.
    final next = File('${file.path}.novo');
    await next.writeAsBytes(Uint8List.fromList(box.concatenation()), flush: true);
    await next.rename(file.path);
  }

  /// Só é chamado quando não há o que ler com a chave antiga.
  Future<SecretKey> _newKey() async {
    final key = await _cipher.newSecretKey();
    await _storage.write(key: _keyName, value: base64Encode(await key.extractBytes()));
    return key;
  }
}
