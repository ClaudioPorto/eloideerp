import 'dart:convert';

import 'package:eloide_mobile/api/api_client.dart';
import 'package:eloide_mobile/api/models.dart';
import 'package:eloide_mobile/api/workspace.dart';
import 'package:eloide_mobile/format.dart';
import 'package:eloide_mobile/offline/offline_store.dart';
import 'package:eloide_mobile/offline/operation.dart';
import 'package:eloide_mobile/offline/sync_service.dart';
import 'package:eloide_mobile/stock.dart';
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

  test('o que mexe no estoque sai na ordem, mesmo se um envio falha', () async {
    const flour = 'companies/c1/products/farinha/stock-movements';
    final api = await ready({...bakery, 'POST $flour': json({}, 500)});
    api.offline = true;
    Product product(String id) => workspace(api).catalog.firstWhere((item) => item.id == id);
    Future<bool> move(StockChange change, String quantity) => workspace(api)
        .moveStock(product('farinha'), change, id: const Uuid().v4(), quantity: quantity, note: '');
    await move(StockChange.count, '10');
    await workspace(api).produce(product('bolo'), id: const Uuid().v4(), quantity: '2');
    await move(StockChange.entry, '0.5');
    await sell(api);
    expect(product('farinha').stock, '9.5');
    expect(product('leite').stock, '0.8');
    expect(product('bolo').stock, '3');
    // Sem controle de estoque, o recheio só repassa o que leva.
    expect(product('recheio').stock, isNull);

    api.offline = false;
    await api.sync.sync();
    // A venda no Financeiro não espera; a produção, sim.
    expect(descriptions(api), ['Venda']);
    expect(api.sent('POST', 'companies/c1/products/bolo/productions'), isEmpty);
    api.routes['POST $flour'] = <String, Object?>{};
    api.routes['POST companies/c1/products/bolo/productions'] = <String, Object?>{};
    await api.sync.sync();
    expect(api.sync.unsent, isEmpty);
    expect(
      api.requests.where((request) => request.method == 'POST').skip(2).map((r) {
        return r.url.path.split('/').skip(6).join('/');
      }),
      ['farinha/stock-movements', 'bolo/productions', 'farinha/stock-movements'],
    );
  });

  test('recusado o produto, o orçamento espera; apagado, segue sem ele', () async {
    final api = await ready({
      'POST companies/c1/products': json({'message': 'Já existe.'}, 409),
      'POST companies/c1/quotes': <String, Object?>{},
    });
    api.offline = true;
    final (cake, _) = await workspace(api).createProduct((
      name: 'Torta',
      type: ProductKind.product,
      forSale: true,
      price: '30',
      cost: null,
      tracksStock: true,
      unit: Unit.unit,
      minStock: null,
      content: null,
      literWeight: null,
    ));
    await workspace(api).saveQuote(
      id: const Uuid().v4(),
      contactId: 'p1',
      issueDate: todayInBrazil(),
      validUntil: null,
      discount: '0',
      notes: '',
      items: [QuoteItem(productId: cake.id, description: 'Torta', quantity: '1', unitPrice: '30')],
      total: '30.00',
    );
    api.offline = false;
    await api.sync.sync();
    expect(api.sent('POST', 'companies/c1/quotes'), isEmpty);
    await api.sync.discard(api.sync.unsent.first);
    final quote = jsonDecode(api.sent('POST', 'companies/c1/quotes').single.body);
    expect(quote['items'][0]['description'], 'Torta');
    expect(quote['items'][0]['productId'], isNull);
  });

  test('cancelar um pedido de compra tira o que estava a caminho', () async {
    final api = await ready(bakery);
    api.offline = true;
    Product milk() => workspace(api).catalog.firstWhere((item) => item.id == 'leite');
    await workspace(api).createPurchaseOrder(
      id: const Uuid().v4(),
      supplierId: 'p3',
      notes: '',
      items: [(productId: 'leite', quantity: '3', package: null, price: null)],
    );
    expect(milk().onOrder, '3');
    expect(milk().supplier!.name, 'Atacado Fictício');
    await workspace(api).cancelPurchaseOrder(workspace(api).purchaseOrders.single);
    expect(milk().onOrder, '0');
    expect(workspace(api).purchaseOrders, isEmpty);
  });

  test('a cópia de uma versão anterior do app continua abrindo', () async {
    final api = await ready();
    api.offline = true;
    final Json saved = jsonDecode(api.device.content!);
    (saved['snapshot'] as Json)
      ..remove('purchaseOrders')
      ..remove('vehicles');
    api.device.content = jsonEncode(saved);
    api.restart();
    await api.sync.sync();
    expect(workspace(api).products.first.name, 'Bolo de pote');
    expect(workspace(api).products.first.stock, isNull);
    expect(workspace(api).purchaseOrders, isEmpty);
    expect(workspace(api).vehicles, isEmpty);
  });

  test('apagado o cadastro do fornecedor, o que só dizia respeito a ele sai junto', () async {
    final api = await ready({
      ...bakery,
      'POST $_contacts': json({'message': 'CPF ou CNPJ inválido.'}, 400),
      'POST companies/c1/purchase-orders': <String, Object?>{},
    });
    api.offline = true;
    Product flour() => workspace(api).catalog.firstWhere((item) => item.id == 'farinha');
    final supplier = await workspace(api)
        .createContact(name: 'Mercado 1', document: '1', phone: '', email: '');
    const terms = (
      package: (name: 'saco', quantity: '25'),
      price: '90',
      minQuantity: null,
      deliveryDays: null,
      quality: 4,
    );
    await workspace(api).saveSupplier(flour(), supplier, terms);
    await workspace(api).makeMainSupplier(flour(), supplier);
    expect(flour().supplier!.name, 'Mercado 1');
    expect(flour().suppliers.single.price, '90.00');
    expect(flour().suppliers.single.quality, 4);
    await workspace(api).createPurchaseOrder(
      id: const Uuid().v4(),
      supplierId: supplier.id,
      notes: '',
      items: [(productId: 'farinha', quantity: '25', package: terms.package, price: '90')],
    );
    api.offline = false;
    await api.sync.sync();
    // Recusado, segura o que o cita.
    expect(api.sync.unsent, hasLength(4));
    await api.sync.discard(api.sync.unsent.first);
    expect(api.sync.unsent, isEmpty);
    expect(api.requests.where((request) => ['PUT', 'PATCH'].contains(request.method)), isEmpty);
    final order = api.sent('POST', 'companies/c1/purchase-orders').single;
    expect(jsonDecode(order.body)['contactId'], isNull);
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
