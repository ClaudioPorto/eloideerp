// Prova que o app e a API de verdade se entendem. Exige site, API, banco e Mailpit no ar:
// flutter test test_live
import 'dart:convert';
import 'dart:io';

import 'package:eloide_mobile/api/api_client.dart';
import 'package:eloide_mobile/api/models.dart';
import 'package:eloide_mobile/api/workspace.dart';
import 'package:eloide_mobile/format.dart';
import 'package:eloide_mobile/offline/sync_service.dart';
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
      await workspace.createCard(name: 'Azul', closingDay: 28, dueDay: 5);
    });
    expect(registered.balance, '100.00');
    final start = await refresh();
    final [bank, cash] = start.accounts;
    final income = start.categories.firstWhere((item) => item.kind == Kind.income).id;
    String category(String name) => start.categories.firstWhere((item) => item.name == name).id;
    final expense = category('Combustível');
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
    // O número só vem com a cópia nova, que pode ainda estar chegando.
    while (sync.isSyncing) {
      await Future<void>.delayed(const Duration(milliseconds: 50));
    }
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

    // Produtos: o que o app mostra sem internet é o que a API devolve.
    List<List<Object?>> products() => [
      for (final product in sync.workspace!.products)
        [
          product.id,
          product.name,
          product.isService,
          sumAmounts([product.price ?? '0']),
        ],
    ];
    network.offline = true;
    final (cake, _) = await sync.workspace!.createProduct(
      name: 'Bolo',
      isService: false,
      price: '45.9',
    );
    await sync.workspace!.createProduct(name: 'Entrega', isService: true, price: null);
    await sync.workspace!.editProduct(
      cake,
      name: 'Bolo grande',
      isService: false,
      price: '60',
      archived: false,
    );
    final typed = products();
    expect(typed, hasLength(2));
    network.offline = false;
    await refresh();
    expect(products(), typed);
    expect(sync.unsent, isEmpty);
    await sync.workspace!.editProduct(
      sync.workspace!.products.first,
      name: 'Bolo grande',
      isService: false,
      price: '60',
      archived: true,
    );
    await refresh();
    expect(products().single, contains('Entrega'));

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
    expect(_visible((await refresh()).summary!), _visible(settledQuotes));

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
