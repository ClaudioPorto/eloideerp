import 'dart:convert';

import 'package:eloide_mobile/api/api_client.dart';
import 'package:eloide_mobile/api/models.dart';
import 'package:eloide_mobile/api/workspace.dart';
import 'package:eloide_mobile/format.dart';
import 'package:eloide_mobile/offline/offline_store.dart';
import 'package:eloide_mobile/offline/operation.dart';
import 'package:eloide_mobile/offline/sync_service.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:intl/date_symbol_data_local.dart';
import 'package:uuid/uuid.dart';

import 'fakes.dart';

const _entries = 'companies/c1/financial-entries';
const _contacts = 'companies/c1/contacts';

/// Aparelho em que não dá para gravar.
class _BrokenStore implements OfflineStore {
  _BrokenStore(this.content);

  /// `null` se o arquivo não pode ser lido.
  final String? content;

  SyncService service(FakeApi api) => SyncService(api: api.client, store: this);

  @override
  Future<String?> read() async => content ?? (throw const UnreadableStore());

  @override
  Future<void> write(String content) async => throw Exception('sem espaço');
}

void main() {
  setUpAll(() => initializeDateFormatting('pt_BR'));

  Future<FakeApi> ready([Map<String, Object?> routes = const {}]) async {
    final api = FakeApi({
      'POST $_entries': json({}, 201),
      'POST $_contacts': json({}, 201),
      ...routes,
    });
    await api.client.restore();
    await api.sync.sync();
    return api;
  }

  Workspace workspace(FakeApi api) => api.sync.workspace!;

  Future<bool> sell(FakeApi api, {String description = 'Venda', String? contactId}) =>
      workspace(api).createEntry(
        id: const Uuid().v4(),
        accountId: 'a1',
        categoryId: 'g1',
        amount: '10',
        description: description,
        paymentDate: todayInBrazil(),
        competenceDate: todayInBrazil(),
        contactId: contactId,
      );

  List<Object?> descriptions(FakeApi api) => [
    for (final request in api.sent('POST', _entries)) jsonDecode(request.body)['description'],
  ];

  test('o que foi registrado sem internet sobrevive a fechar o app e sai na ordem', () async {
    final api = await ready();
    api.offline = true;
    expect(await sell(api, description: 'Primeira'), isFalse);
    expect(await sell(api, description: 'Segunda'), isFalse);
    api.restart();
    await api.sync.sync();
    expect(api.sync.error, isA<Unreachable>());
    expect(workspace(api).summary!.balance, '24587.00');
    expect(api.sync.unsent.map((item) => item.title), ['Primeira', 'Segunda']);

    api.offline = false;
    await api.sync.sync();
    expect(descriptions(api), ['Primeira', 'Segunda']);
    expect(api.sync.unsent, isEmpty);
    expect(api.sync.error, isNull);
    // Vale o saldo que a API devolveu.
    expect(workspace(api).summary!.balance, '24567.00');
  });

  test('se a resposta se perde, repete o mesmo pedido, com o mesmo identificador', () async {
    final api = await ready();
    api.lost.add('POST $_entries');
    expect(await sell(api), isFalse);
    // A API pode ter gravado: apagar aqui esconderia o registro.
    expect(api.sync.canDiscard(api.sync.unsent.single), isFalse);
    api.lost.clear();
    api.restart();
    await api.sync.sync();
    final [first, second] = api.sent('POST', _entries).map((request) => request.body).toList();
    expect(second, first);
    expect(api.sync.unsent, isEmpty);
  });

  test('com internet, só confirma depois de a API receber', () async {
    final api = await ready();
    expect(await sell(api), isTrue);
    await api.sync.sync();
    expect(api.sync.unsent, isEmpty);
  });

  test('uma falha do servidor em um registro não segura os outros', () async {
    final api = await ready({'PUT companies/c1/mei-obligations/DAS/2026-12-01': json({}, 500)});
    api.offline = true;
    final das = workspace(api).summary!.obligations!.last;
    await workspace(api).mark(das, todayInBrazil());
    expect(workspace(api).summary!.obligations!.last.status, ObligationStatus.done);
    await sell(api);
    api.offline = false;
    await api.sync.sync();
    expect(descriptions(api), ['Venda']);
    expect(api.sync.unsent.single.state, OperationState.waiting);
  });

  test('o cliente novo vai antes do que o cita; recusado, segura só o que depende dele', () async {
    final api = await ready({
      'POST $_contacts': json({'message': 'Já existe.'}, 409),
    });
    api.offline = true;
    final contact = await workspace(api)
        .createContact(name: 'Bia Fictícia', document: '', phone: '', email: '');
    expect(workspace(api).contacts.last.name, 'Bia Fictícia');
    await sell(api, description: 'Com a Bia', contactId: contact.id);
    await sell(api, description: 'Sem ninguém');
    api.offline = false;
    await api.sync.sync();
    expect(descriptions(api), ['Sem ninguém']);
    expect(api.sync.refusedCount, 1);

    // Apagado o cadastro, a venda segue sem ele.
    await api.sync.discard(api.sync.unsent.first);
    expect(descriptions(api), ['Sem ninguém', 'Com a Bia']);
    expect(jsonDecode(api.sent('POST', _entries).last.body)['contactId'], isNull);
    expect(api.sync.unsent, isEmpty);
  });

  test('sem direito de acesso, nada se perde: espera o contrato voltar', () async {
    final api = await ready();
    api.offline = true;
    await sell(api);
    api
      ..offline = false
      ..routes['POST $_entries'] = json({'message': 'Sem contrato.'}, 403)
      ..routes['GET contract'] = {'capabilities': <String>[], 'contract': null};
    await api.sync.sync();
    expect(workspace(api).blocker, Blocker.noContract);
    expect(api.sync.waitingCount, 1);
  });

  test('um Wi-Fi que pede login conta como sem internet', () async {
    final api = await ready();
    for (final answer in [
      http.Response('<html>Entre na rede</html>', 200),
      http.Response('', 302, headers: {'location': 'http://rede.exemplo'}),
    ]) {
      final me = api.routes['GET me'];
      api.routes['GET me'] = answer;
      expect(await sell(api), isFalse);
      expect(api.sync.error, isA<Unreachable>());
      expect(workspace(api).name, 'Marina Souza');
      api.routes['GET me'] = me;
    }
    await api.sync.sync();
    expect(api.sync.unsent, isEmpty);
  });

  test('a sessão vencida esconde a cópia, e outra pessoa não vê nem envia nada', () async {
    final signIn = json({}, 200, {'set-cookie': '$cookie; Path=/'});
    final api = await ready({'POST auth/sign-in/email': signIn});
    final marina = api.routes['GET me'];
    api.offline = true;
    await sell(api);
    api
      ..offline = false
      ..routes['GET me'] = json({}, 401);
    await api.sync.sync();
    expect(api.client.signedIn.value, isFalse);
    await pumpEventQueue();
    expect(api.sync.workspace, isNull);
    expect(descriptions(api), isEmpty);

    api.routes['GET me'] = {...marina! as Map<String, Object?>, 'email': 'outra@example.com'};
    await api.client.signIn('outra@example.com', 'x');
    expect(api.sync.workspace, isNull);
    await api.sync.sync();
    expect(api.sync.unsent, isEmpty);
    expect(descriptions(api), isEmpty);

    // Quando quem registrou entra de novo, o registro segue.
    api.routes['GET me'] = json({}, 401);
    await api.sync.sync();
    await pumpEventQueue();
    api.routes['GET me'] = marina;
    await api.client.signIn('marina@example.com', 'x');
    await api.sync.sync();
    expect(descriptions(api), ['Venda']);
    expect(api.sync.unsent, isEmpty);
  });

  test('trocar de conta sem fechar a tela inicial esconde a cópia na hora', () async {
    final api = await ready();
    await api.sync.start();
    api.routes['GET me'] = {
      'name': 'Outra',
      'email': 'outra@example.com',
      'memberships': <Object>[],
      'activeTenantId': null,
    };
    api.client.signedIn.value = false;
    api.client.signedIn.value = true;
    expect(api.sync.workspace, isNull);
    await pumpEventQueue();
    expect(workspace(api).name, 'Outra');
    api.sync.stop();
  });

  test('a resposta de uma sessão antiga não aparece para quem acabou de entrar', () async {
    final api = await ready({
      'POST auth/sign-in/email': json({}, 200, {'set-cookie': '$cookie; Path=/'}),
      'POST auth/sign-out': <String, Object?>{},
    });
    final old = api.sync.sync();
    await api.sync.signOut();
    api.routes['GET me'] = {
      'name': 'Outra',
      'email': 'outra@example.com',
      'memberships': <Object>[],
      'activeTenantId': null,
    };
    await api.client.signIn('outra@example.com', 'x');
    await old;
    await api.sync.sync();
    expect(workspace(api).name, 'Outra');
  });

  test('sem conseguir guardar no aparelho, avisa em vez de fingir que salvou', () async {
    final api = await ready();
    api.offline = true;
    final sync = _BrokenStore(api.device.content).service(api);
    await sync.sync();
    await expectLater(
      sync.workspace!.createEntry(
        id: 'x',
        accountId: 'a1',
        categoryId: 'g1',
        amount: '10',
        description: 'Venda',
        paymentDate: todayInBrazil(),
        competenceDate: todayInBrazil(),
      ),
      throwsException,
    );
    expect(sync.unsent, isEmpty);
  });

  test('avisa se o que estava guardado ficou ilegível, e o app segue', () async {
    final api = FakeApi();
    await api.client.restore();
    final sync = _BrokenStore(null).service(api);
    await sync.sync();
    expect(sync.lostData, isTrue);
    expect(sync.workspace!.name, 'Marina Souza');
  });
}
