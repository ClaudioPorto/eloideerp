import 'dart:io';

import 'package:eloide_mobile/offline/offline_store.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory folder;

  setUp(() async {
    FlutterSecureStorage.setMockInitialValues({});
    folder = await Directory.systemTemp.createTemp('eloide');
  });
  tearDown(() => folder.delete(recursive: true));

  EncryptedFileStore open() => EncryptedFileStore(folder: folder);

  test('guarda cifrado e lê depois de reabrir', () async {
    expect(await open().read(), isNull);
    final store = open();
    await store.write('primeiro');
    await store.write('Venda de pão, R\$ 10');
    expect(await open().read(), 'Venda de pão, R\$ 10');
    final [file] = folder.listSync();
    final bytes = String.fromCharCodes(File(file.path).readAsBytesSync());
    expect(bytes, isNot(contains('Venda')));
  });

  test('avisa quando o arquivo foi alterado ou a chave se perdeu, e volta a gravar', () async {
    await open().write('texto');
    final file = File(folder.listSync().single.path);
    final bytes = file.readAsBytesSync();
    file.writeAsBytesSync([...bytes]..[20] ^= 1);
    await expectLater(open().read(), throwsA(isA<UnreadableStore>()));

    file.writeAsBytesSync(bytes);
    FlutterSecureStorage.setMockInitialValues({});
    final store = open();
    await expectLater(store.read(), throwsA(isA<UnreadableStore>()));
    await store.write('novo');
    expect(await open().read(), 'novo');
  });
}
