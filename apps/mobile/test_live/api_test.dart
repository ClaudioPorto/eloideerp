// Prova que o app e a API de verdade se entendem. Exige site, API, banco e Mailpit no ar:
// flutter test test_live
import 'dart:convert';
import 'dart:io';

import 'package:eloide_mobile/api/api_client.dart';
import 'package:eloide_mobile/api/models.dart';
import 'package:eloide_mobile/api/workspace.dart';
import 'package:eloide_mobile/driver/shift.dart';
import 'package:eloide_mobile/format.dart';
import 'package:eloide_mobile/offline/sync_service.dart';
import 'package:eloide_mobile/purchases.dart';
import 'package:eloide_mobile/setup/setup.dart';
import 'package:eloide_mobile/setup/setup_draft.dart';
import 'package:eloide_mobile/setup/setup_store.dart';
import 'package:eloide_mobile/stock.dart';
import 'package:eloide_mobile/vehicles.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:intl/date_symbol_data_local.dart';
import 'package:uuid/uuid.dart';

import '../test/fakes.dart' show MemoryOfflineStore, MemoryStore;

const _site = 'http://localhost:3000';
const _mail = 'http://localhost:8025/api/v1';

Future<String> _confirmationToken(String email) async {
  for (var attempt = 0; attempt < 20; attempt++) {
    final search = Uri.parse('$_mail/search').replace(queryParameters: {'query': 'to:"$email"'});
    final messages = jsonDecode(await http.read(search))['messages'] as List;
    if (messages.isNotEmpty) {
      final mail = jsonDecode(await http.read(Uri.parse('$_mail/message/${messages.first['ID']}')));
      return RegExp(r'token=(\S+)').firstMatch(mail['Text'] as String)!.group(1)!;
    }
    await Future<void>.delayed(const Duration(milliseconds: 500));
  }
  fail('O e-mail de confirmação não chegou.');
}

/// Rede de verdade, que o teste pode desligar.
class _Network extends http.BaseClient {
  final _inner = http.Client();
  bool offline = false;

  /// O pedido chega à API, mas a resposta se perde.
  bool losesAnswers = false;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    if (offline) throw http.ClientException('sem rede');
    final response = await _inner.send(request);
    if (losesAnswers && request.method != 'GET') throw http.ClientException('sem resposta');
    return response;
  }
}

/// Os números e as listas que a pessoa vê, para comparar.
Map<String, Object?> _visible(Summary summary) => {
  'entradas': summary.income,
  'saídas': summary.expense,
  'resultado': summary.result,
  'saldo': summary.balance,
  'a receber': summary.receivable,
  'a pagar': summary.payable,
  'em aberto': [
    for (final item in summary.open)
      [
        item.description,
        item.openAmount,
        item.dueDate,
        for (final title in item is Invoice ? item.purchases : [item as OpenTitle])
          '${title.category.name}, ${title.contact?.name}',
      ],
  ],
  // Do mesmo dia, a API devolve na ordem em que gravou.
  'pagos': [
    for (final entry in summary.entries)
      [
        entry.description,
        entry.amount,
        entry.account.name,
        entry.category?.name,
        entry.contact?.name,
      ].join(', '),
  ]..sort(),
  'orçamentos': [
    for (final quote in summary.quotes) [quote.text('Loja'), quote.total, quote.contact.name],
  ],
  'obrigações': [
    for (final item in summary.obligations!) [item.name, item.doneOn, item.status],
  ],
};

void main() {
  // O Flutter bloqueia a rede nos testes; aqui ela é o que se quer testar.
  setUpAll(() async {
    HttpOverrides.global = null;
    await initializeDateFormatting('pt_BR');
  });

  test('cria a conta e cadastra a empresa inteira pelo app', () async {
    final email = 'app-${const Uuid().v4()}@example.com';
    const password = 'senha-do-app-1';
    final network = _Network();
    final api = ApiClient(site: Uri.parse(_site), store: MemoryStore(), client: network);
    await expectLater(
      api.signUp(name: 'Motorista Fictício', email: email, password: 'curta'),
      throwsA(isA<ApiException>().having((e) => e.message, 'message', contains('10 caracteres'))),
    );
    await api.signUp(name: 'Motorista Fictício', email: email, password: password);
    await api.get('auth/verify-email?token=${await _confirmationToken(email)}');
    await api.signIn(email, password);

    final setup = SetupApi(api);
    final today = todayInBrazil();
    String id() => const Uuid().v4();
    var kept = <String, Object?>{};
    Future<void> keep(SetupDraft draft) async => kept = jsonDecode(jsonEncode(draft.toJson()));
    var draft = SetupDraft({
      'company': {
        'cnpj': '12ABC34501DE35',
        'legalName': 'Motorista Fictício',
        'tradeName': '',
        'meiSince': '2024-03-15',
      },
    });
    final store = DraftStore(draft, setup, () => keep(draft));
    await store.setActivities([(await setup.findActivities('4923-0/02')).first]);
    await store.setPay({
      ...{'monthlyIncome': '3000', 'daysPerMonth': 22, 'payDay': 5},
      'owner': {
        ...{'name': 'Motorista Fictício', 'document': '52998224725'},
        ...{'phone': '', 'specialty': 'Motorista'},
      },
    });
    final vehicle = id();
    await store.createVehicle({
      ...{'id': vehicle, 'name': 'Gol', 'plate': null, 'odometer': 50000},
      'fuels': [
        {'fuel': 'GASOLINE', 'consumption': '10', 'fuelPrice': '6', 'productId': null},
        {'fuel': 'ETHANOL', 'consumption': null, 'fuelPrice': null, 'productId': null},
      ],
    });
    await store.addPart(vehicle, {
      ...{'id': id(), 'name': 'Óleo', 'unitCost': '200', 'quantity': '1', 'lifespanKm': 10000},
      'productId': null,
    });
    await store.changeVehicle(vehicle, {
      'fixedCosts': {
        ...{'insurance': '2400', 'vehicleTax': '1200', 'licensing': null, 'otherYearly': null},
        ...{'purchasePrice': '60000', 'resalePrice': '40000', 'yearsOfUse': 5, 'dailyKm': 150},
        'includesSalary': true,
        'extras': [
          {'name': 'Rastreador', 'amount': '600', 'period': 'YEAR', 'bill': null},
          {
            ...{'name': 'Garagem', 'amount': '100', 'period': 'MONTH'},
            'bill': {'nextDueDate': toApiDate(nextDueDate(today, 10)), 'installments': null},
          },
          {
            ...{'name': 'Financiamento', 'amount': '900', 'period': 'MONTH'},
            'financedAmount': '30000',
            'bill': {
              'nextDueDate': toApiDate(nextDueDate(today, 15)),
              'installments': {'total': 48, 'paid': 12},
            },
          },
        ],
      },
    });
    await store.createAccount({
      ...{'id': id(), 'name': 'Dinheiro', 'kind': 'CASH', 'openingBalance': '100'},
      'openingDate': toApiDate(today),
    });
    await store.createCard({'id': id(), 'name': 'Azul', 'closingDay': 28, 'dueDay': 5});
    final (rides, bills) = (id(), id());
    await store.createCategory({
      'id': rides,
      'name': 'Corridas',
      'kind': 'INCOME',
      'parentId': null,
    });
    await store.classifyCategory(rides, {'fromYear': today.year, 'activity': 'SERVICE'});
    await store.createCategory({
      ...{'id': bills, 'name': 'Contas do mês', 'kind': 'EXPENSE', 'parentId': null},
    });
    await store.createBill({
      ...{'id': id(), 'description': 'Internet', 'amount': '185.95', 'categoryId': bills},
      ...{'startDate': toApiDate(nextDueDate(today, 10)), 'contactId': null, 'cardId': null},
    });

    // A resposta de cada pedido se perde uma vez: tentar de novo continua sem repetir.
    network.losesAnswers = true;
    var attempts = 0;
    while (true) {
      try {
        await draft.save(setup, keep: () => keep(draft), onProgress: (_, _) {});
        break;
      } on SetupFailure catch (failure) {
        expect(failure.error, isA<Unreachable>());
        expect(++attempts, lessThan(3));
        network.losesAnswers = false;
        draft = SetupDraft(kept);
      }
    }
    expect(attempts, 1);

    // Os números que a pessoa conferiu são os que a API calcula.
    final expected = draft.data;
    final saved = await setup.load(draft.companyId!, today);
    expect(saved.missing, isEmpty);
    expect(saved.steps.every((step) => step.done), isTrue);
    expect(saved.goal!.lines, expected.goal!.lines);
    expect(saved.goal!.dailyTarget, expected.goal!.dailyTarget);
    expect(saved.goal!.dailyMinimum, expected.goal!.dailyMinimum);
    expect(saved.goal!.driving, expected.goal!.driving);
    expect(saved.vehicle!.variablePerKm, expected.vehicle!.variablePerKm);
    expect(saved.vehicle!.costPerKm, expected.vehicle!.costPerKm);
    for (final items in [
      (SetupData data) => data.accounts,
      (SetupData data) => data.cards,
      (SetupData data) => data.categories,
      (SetupData data) => data.bills,
      (SetupData data) => data.vehicle!.parts,
    ]) {
      // A API cria sozinha as categorias do salário.
      expect(items(saved).map((item) => item.id), containsAll(items(expected).map((e) => e.id)));
    }
    for (final driving in [false, true]) {
      final sync = SyncService(api: api, store: MemoryOfflineStore(), driving: driving);
      await sync.sync();
      expect(sync.workspace!.blocker, isNull);
      expect(sync.workspace!.setup!.blocking, isEmpty);
    }
  });

  test('entra, registra sem internet, sincroniza sem duplicar e sai', () async {
    final email = 'app-${const Uuid().v4()}@example.com';
    const password = 'senha-do-app-1';
    final store = MemoryStore();
    final device = MemoryOfflineStore();
    final network = _Network();
    final api = ApiClient(site: Uri.parse(_site), store: store, client: network);
    await api.post('auth/sign-up/email', {
      'name': 'Pessoa do App',
      'email': email,
      'password': password,
    });
    await expectLater(
      api.signIn(email, password),
      throwsA(isA<ApiException>().having((e) => e.message, 'message', contains('Confirme'))),
    );
    await api.get('auth/verify-email?token=${await _confirmationToken(email)}');
    await expectLater(
      api.signIn(email, 'senha-errada-1'),
      throwsA(isA<ApiException>().having((e) => e.message, 'message', contains('incorretos'))),
    );
    await api.signIn(email, password);
    var sync = SyncService(api: api, store: device);
    Future<Workspace> refresh() async {
      // A cópia nova pode ainda estar chegando.
      while (sync.isSyncing) {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      }
      await sync.sync();
      expect(sync.error, isNull);
      expect(sync.unsent, isEmpty);
      return sync.workspace!;
    }

    expect((await refresh()).blocker, Blocker.noCompany);

    // O cadastro inicial é feito no site.
    await api.post('companies', {
      'cnpj': '12ABC34501DE35',
      'legalName': 'Empresa Fictícia',
      'tradeName': 'Loja do App',
      'meiSince': '2024-03-15',
    });
    final company = 'companies/${(await refresh()).companyId}';
    expect(sync.workspace!.companyName, 'Loja do App');
    final today = todayInBrazil();
    DateTime later(int days) => DateTime(today.year, today.month, today.day + days);

    /// Registra sem internet, com o app fechado e aberto no meio, e depois sincroniza. Os números
    /// que o app calculou sozinho têm de ser os que a API devolve.
    Future<Summary> offline(Future<void> Function(Workspace workspace) register) async {
      await refresh();
      network.offline = true;
      await register(sync.workspace!);
      sync = SyncService(api: api, store: device);
      await sync.sync();
      final expected = _visible(sync.workspace!.summary!);
      // A API grava, a resposta se perde e o pedido vai de novo.
      network
        ..offline = false
        ..losesAnswers = true;
      await sync.sync();
      expect(sync.error, isA<Unreachable>());
      expect(sync.unsent, isNotEmpty);
      network.losesAnswers = false;
      final summary = (await refresh()).summary!;
      expect(_visible(summary), expected);
      return summary;
    }

    String id() => const Uuid().v4();
    final registered = await offline((workspace) async {
      for (final (name, kind, balance) in [('Banco', 'CHECKING', '100'), ('Caixa', 'CASH', '0')]) {
        await workspace.createAccount(
          name: name,
          kind: kind,
          openingBalance: balance,
          openingDate: later(-1),
        );
      }
      for (final (name, kind) in [
        ('Vendas', Kind.income),
        ('Combustível', Kind.expense),
        ('Máquinas', Kind.expense),
      ]) {
        await workspace.createCategory(name: name, kind: kind);
      }
      final parent = await workspace.createCategory(name: 'Casa', kind: Kind.expense);
      await workspace.createCategory(name: 'Luz', kind: Kind.expense, parent: parent);
      await workspace.createCard(name: 'Azul', closingDay: 28, dueDay: 5);
    });
    expect(registered.balance, '100.00');
    final start = await refresh();
    final [bank, cash] = start.accounts;
    final income = start.categories.firstWhere((item) => item.kind == Kind.income).id;
    String category(String name) => start.categories.firstWhere((item) => item.name == name).id;
    final expense = category('Combustível');
    expect(start.categories.map((item) => item.name), contains('Casa › Luz'));
    final card = start.cards.single;

    final sold = await offline((workspace) async {
      final client = await workspace.createContact(
        name: 'Ana Fictícia',
        document: '529.982.247-25',
        phone: '',
        email: '',
      );
      await workspace.createEntry(
        id: id(),
        accountId: bank.id,
        categoryId: income,
        amount: parseReais('1.234,56')!,
        description: 'Venda pelo app',
        paymentDate: today,
        competenceDate: today,
        contactId: client.id,
      );
      // Do mês passado: muda o saldo, e não o resultado deste mês.
      await workspace.createEntry(
        id: id(),
        accountId: bank.id,
        categoryId: expense,
        amount: '4.5',
        description: 'Gasolina antiga',
        paymentDate: today,
        competenceDate: DateTime(today.year, today.month - 1, 15),
      );
    });
    expect(sold.balance, '1330.06');
    expect(sold.result, '1234.56');
    expect(sold.meiLimit!.exceeded, isFalse);
    expect(sync.workspace!.contacts.single.name, 'Ana Fictícia');

    final open = await offline((workspace) async {
      await workspace.createTitle(
        id: id(),
        categoryId: income,
        amount: '300',
        description: 'Encomenda',
        dueDate: toApiDate(later(10)),
        competenceDate: today,
      );
      // Os centavos que sobram e os meses mais curtos seguem a conta da API.
      await workspace.createTitle(
        id: id(),
        categoryId: expense,
        amount: '100',
        description: 'Batedeira',
        dueDate: '2027-01-31',
        competenceDate: today,
        installments: 3,
      );
      for (final (amount, installments) in [('100.10', 1), ('0.20', 1), ('50', 7)]) {
        await workspace.createTitle(
          id: id(),
          categoryId: expense,
          amount: amount,
          description: 'Compra de $amount',
          dueDate: card.invoiceFor(today),
          competenceDate: today,
          cardId: card.id,
          installments: installments,
        );
      }
    });
    expect(open.receivable, '300.00');
    expect(open.payable, '250.30');

    // O app calcula sozinho os meses que já aparecem de uma conta fixa, também no cartão.
    final fixed = await offline((workspace) async {
      for (final (description, startDate, cardId) in [
        ('Aluguel', later(-40), null),
        ('Internet', later(0), card.id),
        ('Seguro', later(31), null),
      ]) {
        await workspace.createRecurring(
          id: id(),
          categoryId: expense,
          amount: '80',
          description: description,
          startDate: startDate,
          cardId: cardId,
        );
      }
    });
    expect(
      fixed.open.where((item) => item.description == 'Aluguel').length,
      inInclusiveRange(2, 3),
    );
    expect(fixed.open.where((item) => item.description == 'Seguro'), isEmpty);
    expect(await api.get('$company/recurring-titles'), hasLength(3));

    OpenTitle order(Summary from) =>
        from.open.whereType<OpenTitle>().firstWhere((item) => item.description == 'Encomenda');
    final paid = await offline((workspace) async {
      await workspace.settle(
        order(fixed),
        id: id(),
        accountId: bank.id,
        amount: '102',
        lateFee: '2',
        discount: '10',
        paymentDate: today,
      );
      await workspace.payInvoice(
        fixed.open.whereType<Invoice>().first,
        id: id(),
        accountId: bank.id,
        paymentDate: today,
      );
      await workspace.transfer(
        id: id(),
        fromAccountId: bank.id,
        toAccountId: cash.id,
        amount: '34.56',
        date: today,
      );
      await workspace.mark(open.obligations!.firstWhere((item) => item.isPayment), today);
    });
    expect(order(paid).openAmount, '190.00');
    expect(paid.obligations!.firstWhere((item) => item.isPayment).status, ObligationStatus.done);
    final month = toApiDate(today).substring(0, 7);
    expect(await api.get('$company/financial-transfers?month=$month'), hasLength(1));

    // As edições feitas sem internet mostram o mesmo que a API devolve depois.
    final edited = await offline((workspace) async {
      final supplier = await workspace.createContact(
        name: 'Loja Fictícia',
        document: '',
        phone: '',
        email: '',
      );
      Entry entry(String description) =>
          paid.entries.firstWhere((item) => item.description == description);
      await workspace.editEntry(
        entry('Gasolina antiga'),
        accountId: cash.id,
        categoryId: category('Máquinas'),
        contactId: supplier.id,
      );
      // O recebimento de um valor muda também o valor.
      await workspace.editEntry(
        entry('Encomenda'),
        accountId: cash.id,
        categoryId: income,
        contactId: supplier.id,
      );
      await workspace.editEntry(
        paid.entries.firstWhere((item) => item.isInvoice),
        accountId: cash.id,
        categoryId: null,
        contactId: null,
      );
      await workspace.editTitle(
        paid.open.whereType<OpenTitle>().firstWhere((item) => item.isInstallment),
        categoryId: category('Máquinas'),
        contactId: supplier.id,
      );
    });
    expect(order(edited).contact!.name, 'Loja Fictícia');
    expect(
      edited.open
          .whereType<OpenTitle>()
          .where((item) => item.isInstallment)
          .map((item) => item.category.name),
      ['Máquinas', 'Máquinas', 'Máquinas'],
    );

    final settled = await offline((workspace) async {
      await workspace.settle(
        order(paid),
        id: id(),
        accountId: bank.id,
        amount: '190',
        paymentDate: today,
      );
      await workspace.mark(paid.obligations!.firstWhere((item) => item.isPayment), null);
    });
    expect(settled.receivable, '0.00');

    // Orçamentos: o que o app calcula sem internet é o que a API devolve.
    final customer = sync.workspace!.contacts.first.id;
    Future<bool> quote(String description, String quantity, [Quote? change]) =>
        sync.workspace!.saveQuote(
          id: id(),
          quote: change,
          contactId: customer,
          issueDate: today,
          validUntil: later(15),
          discount: '0.5',
          notes: 'Entrega no sábado.\nPagamento por Pix.',
          items: [
            QuoteItem(description: description, quantity: quantity, unitPrice: '10.05'),
            const QuoteItem(description: 'Meio centavo', quantity: '0.5', unitPrice: '0.03'),
          ],
          total: '0',
        );
    await refresh();
    for (final name in ['Bolo', 'Torta', 'Doces']) {
      expect(await quote(name, '1.5'), isTrue);
    }
    Quote named(String name) =>
        sync.workspace!.summary!.quotes.firstWhere((item) => item.items.first.description == name);
    await refresh();
    expect(named('Bolo').number, 1);
    final answered = await offline((workspace) async {
      await quote('Bolo', '2.333', named('Bolo'));
      await sync.workspace!.approveQuote(
        named('Bolo'),
        id: id(),
        categoryId: income,
        saleDate: today,
        accountId: bank.id,
      );
      await sync.workspace!.approveQuote(
        named('Torta'),
        id: id(),
        categoryId: income,
        saleDate: today,
        dueDate: later(10),
        installments: 3,
      );
      await sync.workspace!.refuseQuote(named('Doces'));
    });
    expect(answered.quotes, isEmpty);
    // 2,333 × 10,05 + 0,02 − 0,50
    expect(
      answered.entries.firstWhere((item) => item.description.startsWith('Venda do')).amount,
      '22.97',
    );
    expect(answered.receivable, '14.60');

    // Criado e aprovado sem internet, o número só chega com o envio.
    await refresh();
    network.offline = true;
    await quote('Pudim', '1');
    await sync.workspace!.approveQuote(
      named('Pudim'),
      id: id(),
      categoryId: income,
      saleDate: today,
      accountId: bank.id,
    );
    network.offline = false;
    final settledQuotes = (await refresh()).summary!;
    expect(settledQuotes.entries.map((item) => item.description), contains('Venda do orçamento 4'));

    // Estoque: as contas que o app faz sem internet são as que a API devolve.
    Map<String, Object?> stock() => {
      for (final product in sync.workspace!.catalog)
        product.name: [
          product.type,
          product.unit,
          sumAmounts([product.price ?? '0']),
          product.stock,
          product.minStock,
          product.onOrder,
          product.supplier?.name,
          '${product.content}',
          product.literWeight,
          for (final Offer(:name, :package, :price, :minQuantity, :deliveryDays, :quality)
              in product.suppliers)
            '$name, $package, $price, $minQuantity, $deliveryDays, $quality',
          product.archived,
          product.recipe?.makes,
          '${product.recipe?.items}',
        ],
      'pedidos': [
        for (final order in sync.workspace!.purchaseOrders)
          [order.supplier?.name, order.notes, order.freight, '${order.items}'],
      ],
      // O que foi cadastrado agora fica no fim da lista até a cópia nova chegar.
      'fornecedores': [
        for (final contact in sync.workspace!.contacts)
          [contact.name, contact.minOrder, contact.freight].join(', '),
      ]..sort(),
    };
    Future<void> stockOffline(Future<void> Function(Workspace workspace) register) async {
      late Map<String, Object?> expected;
      await offline((workspace) async {
        await register(workspace);
        expected = stock();
      });
      expect(stock(), expected);
    }

    ProductData data(
      String name, {
      ProductKind type = ProductKind.product,
      bool forSale = false,
      Unit unit = Unit.kilogram,
      String? price,
      String? minStock,
      Content? content,
      String? literWeight,
    }) => (
      name: name,
      type: type,
      forSale: forSale,
      price: price,
      cost: null,
      tracksStock: true,
      unit: unit,
      content: content,
      literWeight: literWeight,
      minStock: minStock,
    );
    Product found(String name) =>
        sync.workspace!.catalog.firstWhere((product) => product.name == name);
    OrderLine line(String name, String quantity) =>
        (productId: found(name).id, quantity: quantity, package: null, price: null);
    Future<bool> move(String name, StockChange change, String quantity) => sync.workspace!
        .moveStock(found(name), change, id: id(), quantity: quantity, note: 'Pelo app');

    await stockOffline((workspace) async {
      final supplier = await workspace.createContact(
        name: 'Atacado Fictício',
        document: '',
        phone: '',
        email: '',
      );
      await workspace.createProduct(data('Farinha', minStock: '2'), supplierId: supplier.id);
      await workspace.createProduct(data('Leite', literWeight: '1.03'));
      await workspace.createProduct(data('Recheio'));
      await workspace.createProduct(data('Bolo', forSale: true, price: '45.9'));
      await workspace.createProduct(
        data('Entrega', type: ProductKind.service, forSale: true, unit: Unit.unit),
      );
      await workspace.createProduct(data('Fita', unit: Unit.meter));
      await workspace.createProduct(
        data('Viagem', type: ProductKind.service, forSale: true, unit: Unit.kilometer, price: '3'),
      );
      await workspace.createProduct(data('Ovo', unit: Unit.dozen));
      await workspace.createProduct(data('Luva', unit: Unit.pair));
      await sync.workspace!.saveRecipe(found('Viagem'), (
        makes: '100',
        items: [
          (productId: found('Ovo').id, quantity: '0.416667'),
          (productId: found('Luva').id, quantity: '1'),
        ],
      ));
      await move('Ovo', StockChange.entry, '3');
      await move('Luva', StockChange.entry, '4');
      await sync.workspace!.saveRecipe(found('Entrega'), (
        makes: '1',
        items: [(productId: found('Fita').id, quantity: '1.5')],
      ));
      await move('Fita', StockChange.entry, '10');
      await sync.workspace!.editProduct(
        found('Bolo'),
        data('Bolo grande', forSale: true, price: '60'),
        archived: false,
      );
      await sync.workspace!.saveRecipe(found('Recheio'), (
        makes: '3',
        items: [(productId: found('Leite').id, quantity: '0.5')],
      ));
      await sync.workspace!.saveRecipe(found('Bolo grande'), (
        makes: '2',
        items: [
          (productId: found('Farinha').id, quantity: '1'),
          (productId: found('Recheio').id, quantity: '0.4'),
        ],
      ));
      await move('Farinha', StockChange.count, '10');
      await move('Farinha', StockChange.loss, '0.25');
      await move('Leite', StockChange.entry, '1.5');
      await move('Recheio', StockChange.count, '0.1');
      await sync.workspace!.produce(found('Bolo grande'), id: id(), quantity: '3.7');
    });
    expect(found('Farinha').stock, '7.9');
    // 0,74 de recheio: 0,1 estava pronto, e os outros 0,64 levam leite.
    expect(found('Leite').stock, '1.393333');

    await sync.workspace!.saveQuote(
      id: id(),
      contactId: customer,
      issueDate: today,
      validUntil: null,
      discount: '0',
      notes: '',
      items: [
        QuoteItem(
          productId: found('Bolo grande').id,
          description: 'Bolo grande',
          quantity: '30.333',
          unitPrice: '60',
        ),
        QuoteItem(
          productId: found('Viagem').id,
          description: 'Viagem',
          quantity: '120.5',
          unitPrice: '3',
        ),
        // Vender o serviço baixa os insumos da ficha dele.
        QuoteItem(
          productId: found('Entrega').id,
          description: 'Entrega',
          quantity: '1.5',
          unitPrice: '10',
        ),
      ],
      total: '0',
    );
    await refresh();
    await stockOffline((workspace) async {
      await sync.workspace!.approveQuote(
        sync.workspace!.summary!.quotes.first,
        id: id(),
        categoryId: income,
        saleDate: today,
        accountId: bank.id,
      );
      final [order] = replenish(sync.workspace!.catalog).orders;
      expect(order.supplier!.name, 'Atacado Fictício');
      await sync.workspace!.createPurchaseOrder(
        id: id(),
        supplierId: order.supplier!.id,
        notes: 'Entregar cedo.',
        items: [
          for (final item in order.items) line(item.product.name, item.quantity!),
          line('Leite', '2'),
        ],
      );
    });
    // 120,5 km levam meia dúzia, em fração, e o segundo par de luvas inteiro.
    expect((found('Ovo').stock, found('Luva').stock), ('2.497916', '2'));
    expect((found('Entrega').stock, found('Fita').stock), (null, '7.75'));
    expect(found('Leite').supplier!.name, 'Atacado Fictício');
    expect(replenish(sync.workspace!.catalog).orders, isEmpty);

    await stockOffline((workspace) async {
      final order = workspace.purchaseOrders.single;
      await workspace.receivePurchaseOrder(
        order,
        id: id(),
        items: [
          for (final item in order.items)
            (productId: item.productId, quantity: item.name == 'Leite' ? '0' : item.quantity),
        ],
        expense: (
          categoryId: expense,
          amount: '100',
          purchaseDate: today,
          accountId: null,
          dueDate: card.invoiceFor(today),
          installments: 3,
          cardId: card.id,
        ),
      );
      final another = id();
      await workspace.createPurchaseOrder(
        id: another,
        supplierId: null,
        notes: '',
        items: [line('Leite', '1')],
      );
      await sync.workspace!.cancelPurchaseOrder(
        sync.workspace!.purchaseOrders.firstWhere((order) => order.id == another),
      );
      await sync.workspace!.removeRecipe(found('Recheio'));
    });
    // O dobro do aviso, e o que o arredondamento da compra para cima deixou.
    expect(found('Farinha').stock, '4.0005');
    expect(sync.workspace!.purchaseOrders, isEmpty);
    expect(await api.get('$company/purchase-orders'), hasLength(2));

    // Criado e recebido sem internet, com o valor já pago.
    await refresh();
    network.offline = true;
    await sync.workspace!.createPurchaseOrder(
      id: id(),
      supplierId: null,
      notes: '',
      items: [line('Leite', '1')],
    );
    await sync.workspace!.receivePurchaseOrder(
      sync.workspace!.purchaseOrders.single,
      id: id(),
      items: [(productId: found('Leite').id, quantity: '1')],
      expense: (
        categoryId: expense,
        amount: '7.5',
        purchaseDate: today,
        accountId: bank.id,
        dueDate: null,
        installments: 1,
        cardId: null,
      ),
    );
    final arrived = stock();
    network.offline = false;
    var last = (await refresh()).summary!;
    expect(stock(), arrived);
    expect(last.entries.map((item) => item.description), contains('Pedido de compra 3'));
    await sync.workspace!.editProduct(
      found('Entrega'),
      data('Entrega', type: ProductKind.service, unit: Unit.unit),
      archived: true,
    );
    await refresh();
    expect(sync.workspace!.products.map((product) => product.name), ['Bolo grande', 'Viagem']);

    // Cada fornecedor com a sua embalagem, e a lata que sai inteira.
    Option seller(String name) =>
        sync.workspace!.contacts.firstWhere((contact) => contact.name == name);
    await stockOffline((workspace) async {
      for (final (name, minOrder, freight) in [
        ('Mercado 1', '150', '20'),
        ('Mercado 2', null, null),
      ]) {
        await workspace.createContact(
          name: name,
          document: '',
          phone: '',
          email: '',
          minOrder: minOrder,
          freight: freight,
        );
      }
      await workspace.createProduct(
        data(
          'Leite condensado',
          unit: Unit.unit,
          minStock: '3',
          content: (quantity: '0.3', unit: Unit.liter),
        ),
      );
      await workspace.createProduct(data('Pudim', forSale: true, unit: Unit.unit));
      await sync.workspace!.saveSupplier(found('Leite condensado'), seller('Mercado 2'), (
        package: null,
        price: '6.5',
        minQuantity: null,
        deliveryDays: 0,
        quality: null,
      ));
      await sync.workspace!.saveSupplier(found('Leite condensado'), seller('Mercado 1'), (
        package: (name: 'caixa', quantity: '12'),
        price: '72',
        minQuantity: '2',
        deliveryDays: 3,
        quality: 5,
      ));
      await sync.workspace!.makeMainSupplier(found('Leite condensado'), seller('Mercado 1'));
      await sync.workspace!.saveRecipe(found('Pudim'), (
        makes: '1',
        items: [(productId: found('Leite condensado').id, quantity: '0.333333')],
      ));
      await move('Leite condensado', StockChange.count, '5');
      // Quatro terços de lata abrem duas.
      await sync.workspace!.produce(found('Pudim'), id: id(), quantity: '4');
    });
    expect(found('Leite condensado').stock, '3');
    expect(found('Leite condensado').suppliers.map((offer) => offer.name), [
      'Mercado 1',
      'Mercado 2',
    ]);
    await stockOffline((workspace) async {
      final order = replenish(workspace.catalog).orders
          .firstWhere((order) => order.supplier?.name == 'Mercado 1');
      final (:product, :offer, :quantity) = order.items.single;
      // O mínimo são duas caixas.
      expect(quantity, '24');
      expect(suggestedTotal(order.items), '144.00');
      await workspace.createPurchaseOrder(
        id: id(),
        supplierId: order.supplier!.id,
        notes: '',
        freight: '20',
        items: [
          (productId: product.id, quantity: quantity!, package: offer!.package, price: offer.price),
        ],
      );
      await sync.workspace!.removeSupplier(product, seller('Mercado 1'));
    });
    expect(found('Leite condensado').supplier!.name, 'Mercado 2');
    await stockOffline((workspace) async {
      final order = workspace.purchaseOrders.single;
      expect(orderedTotal(order.items), '144.00');
      await workspace.receivePurchaseOrder(
        order,
        id: id(),
        items: [(productId: order.items.single.productId, quantity: '24')],
        expense: null,
      );
    });
    expect(found('Leite condensado').stock, '27');

    // Veículos: cadastrados no site. O km, as trocas, o estoque e a despesa são os que a API devolve.
    final car = id();
    await api.post('$company/vehicles', {
      'id': car,
      'name': 'Gol',
      'plate': 'ABC1D23',
      'odometer': 50000,
      'fuels': [
        {'fuel': 'GASOLINE', 'consumption': '10', 'fuelPrice': '6'},
        {'fuel': 'ETHANOL', 'consumption': '7', 'fuelPrice': '4.2'},
      ],
    });
    await stockOffline((workspace) async {
      await workspace.createProduct(data('Pneu', unit: Unit.unit));
      await move('Pneu', StockChange.count, '6');
    });
    for (final (name, product, quantity, lifespan) in [
      ('Óleo', null, '1', 10000),
      ('Pneus', found('Pneu').id, '4', 50000),
    ]) {
      await api.post('$company/vehicles/$car/parts', {
        'id': id(),
        'name': name,
        'productId': product,
        'quantity': quantity,
        'unitCost': '400',
        'lifespanKm': lifespan,
        'installedAtKm': 45000,
      });
    }
    Object kilometers() => [
      for (final vehicle in sync.workspace!.vehicles)
        [
          vehicle.odometer,
          vehicle.lastOdometer,
          vehicle.lastDate,
          for (final part in vehicle.parts) [part.name, part.installedAtKm, part.remainingKm],
        ],
    ];
    late Object driven;
    await stockOffline((workspace) async {
      final gol = workspace.vehicles.single;
      Future<bool> record(String kind, int km, {VehiclePart? part, PurchaseExpense? expense}) =>
          sync.workspace!.recordVehicleLog(
            gol,
            id: id(),
            kind: kind,
            name: 'Registro',
            date: today,
            odometer: km,
            refuel: kind == 'REFUEL' ? (fuel: 'GASOLINE', liters: '40', amount: '280') : null,
            replacement: part == null ? null : (partId: part.id, unitCost: '420'),
            expense: expense,
          );
      await record(
        'REFUEL',
        50300,
        expense: (
          categoryId: expense,
          amount: '280',
          purchaseDate: today,
          accountId: bank.id,
          dueDate: null,
          installments: 1,
          cardId: null,
        ),
      );
      await record(
        'REPLACEMENT',
        50350,
        part: gol.parts.firstWhere((part) => part.product != null),
      );
      await record('READING', 50400);
      driven = kilometers();
    });
    expect(kilometers(), driven);
    expect(found('Pneu').stock, '2');
    // R$ 7,00 o litro, a 10 km por litro, mais 0,04 do óleo e 4 × 0,0084 dos pneus.
    expect(toParts(sync.workspace!.vehicles.single.costPerKm!), toParts('0.7736'));
    final ethanol = sync.workspace!.vehicles.single.fuels.last;
    expect(toParts(ethanol.savingPerKm!), toParts('0.1'));
    // O orçamento ganha o número no envio.
    final trip = found('Viagem');
    await sync.workspace!.saveQuote(
      id: id(),
      contactId: customer,
      issueDate: today,
      validUntil: null,
      discount: '0',
      notes: '',
      items: [
        QuoteItem(productId: trip.id, description: 'Viagem', quantity: '100.4', unitPrice: '3.5'),
      ],
      total: '0',
      vehicleId: car,
    );
    await refresh();
    final travel = sync.workspace!.summary!.quotes.firstWhere((quote) => quote.vehicle != null);
    expect(travel.result!.perKm!.cost, startsWith('0.7736'));
    expect(travel.result!.cost, '77.67');
    await stockOffline((workspace) async {
      await workspace.approveQuote(
        travel,
        id: id(),
        categoryId: income,
        saleDate: today,
        accountId: bank.id,
      );
      driven = kilometers();
    });
    expect(kilometers(), driven);
    expect(sync.workspace!.vehicles.single.odometer, 50500);
    last = sync.workspace!.summary!;

    // Desligado o controle, o saldo some, e o custo fica.
    await stockOffline(
      (workspace) => workspace.editProduct(found('Pneu'), (
        name: 'Pneu',
        type: ProductKind.product,
        forSale: false,
        price: null,
        cost: '400',
        tracksStock: false,
        unit: Unit.unit,
        minStock: null,
        content: null,
        literWeight: null,
      ), archived: false),
    );
    expect(found('Pneu').stock, isNull);
    expect(found('Pneu').unitCost, '400');

    // O valor foi pago no site enquanto o app estava sem internet: a API recusa o segundo.
    network.offline = true;
    await sync.sync();
    await sync.workspace!.settle(
      order(paid),
      id: id(),
      accountId: bank.id,
      amount: '1',
      paymentDate: today,
    );
    network.offline = false;
    await sync.sync();
    expect(sync.unsent.single.refusal, 'Não há mais valor em aberto.');
    await sync.discard(sync.unsent.single);
    expect(_visible((await refresh()).summary!), _visible(last));

    // App de quem dirige: o turno inteiro sem internet, com as contas iguais às da API.
    final garage = MemoryOfflineStore();
    var driver = SyncService(api: api, store: garage, driving: true);
    List<Object?> visibleShifts() => [
      for (final shift in driver.workspace!.shifts)
        [
          ...[shift.isOpen, shift.vehicle.name, shift.fuel, shift.startOdometer, shift.endOdometer],
          ...[shift.revenue, shift.kilometers, shift.emptyKilometers],
          ...[shift.cost, shift.profit, shift.leftover],
          for (final trip in shift.trips) [trip.amount, trip.kilometers, trip.profit],
        ],
      driver.workspace!.goal!.dailyMinimum,
      driver.workspace!.goal!.dailyTarget,
      driver.workspace!.goal!.driving,
      driver.workspace!.vehicles.single.odometer,
    ];
    Future<void> drive(Future<void> Function(Workspace workspace) register) async {
      await driver.sync();
      expect(driver.error, isNull);
      network.offline = true;
      await register(driver.workspace!);
      driver = SyncService(api: api, store: garage, driving: true);
      await driver.sync();
      final expected = visibleShifts();
      network
        ..offline = false
        ..losesAnswers = true;
      await driver.sync();
      network.losesAnswers = false;
      await driver.sync();
      expect(driver.error, isNull);
      expect(driver.unsent, isEmpty);
      expect(visibleShifts(), expected);
    }

    Shift shift() => driver.workspace!.shifts.single;
    Future<void> ride(String amount, int from, int to) => driver.workspace!.addTrip(
      shift(),
      id: id(),
      occurredAt: DateTime.now(),
      amount: amount,
      startOdometer: from,
      endOdometer: to,
    );
    Future<void> close(int odometer, {Fuel? fuel}) => driver.workspace!.closeShift(
      shift(),
      id: id(),
      endedAt: DateTime.now(),
      odometer: odometer,
      fuel: fuel,
      income: (categoryId: income, accountId: bank.id, dueDate: null),
    );
    await drive((workspace) async {
      await workspace.setGoal(monthlyIncome: '4000', daysPerMonth: 23);
      await workspace.openShift(
        workspace.vehicles.single,
        id: id(),
        startedAt: DateTime.now(),
        odometer: 50510,
        fuel: Fuel.ethanol,
      );
      await ride('32.50', 50510, 50523);
      await ride('18', 50530, 50537);
    });
    expect(shift().lastOdometer, 50537);
    await drive((workspace) async {
      await ride('90', 50537, 50538);
      await workspace.undoTrip(shift(), shift().trips.last);
      await close(50550);
    });
    expect(
      (await refresh()).summary!.entries.where((entry) => entry.amount == '50.50'),
      hasLength(1),
    );
    // Reabrir estorna, e fechar de novo registra a certa.
    await drive((workspace) async {
      await workspace.reopenShift(shift());
      await ride('9.50', 50550, 50553);
      // Rodou mais com gasolina, que tem outro custo por km.
      await close(50560, fuel: Fuel.gasoline);
    });
    final incomes = (await refresh()).summary!.entries.where(
      (entry) => entry.description.startsWith('Corridas do turno'),
    );
    expect(incomes.map((entry) => entry.amount), ['60.00']);

    final cookie = store.value;
    await sync.signOut();
    expect(store.value, isNull);
    expect(device.content, isNot(contains('Pessoa do App')));
    // O cookie antigo não vale mais no servidor.
    final old = ApiClient(site: Uri.parse(_site), store: MemoryStore(cookie));
    await old.restore();
    await expectLater(old.get('me'), throwsA(isA<SessionEnded>()));
  });
}
