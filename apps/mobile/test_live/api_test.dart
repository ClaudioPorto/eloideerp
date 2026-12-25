// Prova que o app e a API de verdade se entendem. Exige site, API, banco e Mailpit no ar:
// flutter test test_live
import 'dart:convert';
import 'dart:io';

import 'package:eloide_mobile/api/api_client.dart';
import 'package:eloide_mobile/api/models.dart';
import 'package:eloide_mobile/api/workspace.dart';
import 'package:eloide_mobile/format.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:uuid/uuid.dart';

import '../test/fakes.dart' show MemoryStore;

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

void main() {
  // O Flutter bloqueia a rede nos testes; aqui ela é o que se quer testar.
  setUpAll(() => HttpOverrides.global = null);

  test('entra, lança sem duplicar, vê o resumo e sai', () async {
    final email = 'app-${const Uuid().v4()}@example.com';
    const password = 'senha-do-app-1';
    final store = MemoryStore();
    final api = ApiClient(site: Uri.parse(_site), store: store);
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
    expect((await Workspace.load(api)).blocker, Blocker.noCompany);

    // O cadastro inicial é feito no site.
    await api.post('companies', {
      'cnpj': '12ABC34501DE35',
      'legalName': 'Empresa Fictícia',
      'tradeName': 'Loja do App',
      'meiSince': '2024-03-15',
    });
    final workspace = await Workspace.load(api);
    expect(workspace.blocker, isNull);
    expect(workspace.companyName, 'Loja do App');
    expect(workspace.fiscal, isTrue);
    final company = 'companies/${workspace.companyId}';
    final today = todayInBrazil();
    await api.post('$company/financial-accounts', {
      'name': 'Banco',
      'kind': 'CHECKING',
      'openingBalance': '100.00',
      'openingDate': toApiDate(DateTime(today.year, today.month, today.day - 1)),
    });
    await api.post('$company/financial-categories', {'name': 'Vendas', 'kind': 'INCOME'});

    final accounts = await workspace.accounts();
    final categories = await workspace.categories();
    expect(categories.single.kind, Kind.income);
    final id = const Uuid().v4();
    Future<void> create() => workspace.createEntry(
      id: id,
      accountId: accounts.single.id,
      categoryId: categories.single.id,
      amount: parseReais('1.234,56')!,
      description: 'Venda pelo app',
      paymentDate: today,
      competenceDate: today,
    );
    await create();
    await create();

    final summary = await workspace.summary(today);
    expect(summary.entries.single.description, 'Venda pelo app');
    expect(summary.balance, '1334.56');
    expect(summary.result, '1234.56');
    expect(summary.receivable, '0.00');
    expect(summary.meiLimit!.exceeded, isFalse);

    final titleId = const Uuid().v4();
    await workspace.createTitle(
      id: titleId,
      categoryId: categories.single.id,
      amount: '300.00',
      description: 'Encomenda',
      dueDate: toApiDate(DateTime(today.year, today.month, today.day + 10)),
      competenceDate: today,
    );
    final title = (await workspace.summary(today)).open.single as OpenTitle;
    final settlementId = const Uuid().v4();
    Future<void> settle() => workspace.settle(
      title,
      id: settlementId,
      accountId: accounts.single.id,
      amount: '100',
      paymentDate: today,
    );
    await settle();
    await settle();
    final obligation = summary.obligations!.firstWhere((item) => item.isPayment);
    expect(obligation.doneOn, isNull);
    await workspace.mark(obligation, today);

    final after = await workspace.summary(today);
    expect(after.open.single.openAmount, '200.00');
    expect(after.receivable, '200.00');
    expect(after.balance, '1434.56');
    Obligation marked(Summary from) => from.obligations!.firstWhere(
      (item) => item.code == obligation.code && item.period == obligation.period,
    );
    expect(marked(after).status, ObligationStatus.done);
    expect(marked(after).doneOn, toApiDate(today));
    await workspace.mark(obligation, null);
    expect(marked(await workspace.summary(today)).doneOn, isNull);

    final balance = (await workspace.summary(today)).balance;
    await api.post('$company/financial-accounts', {
      'name': 'Caixa',
      'kind': 'CASH',
      'openingBalance': '0',
      'openingDate': toApiDate(today),
    });
    final [bank, cash] = await workspace.accounts();
    final transferId = const Uuid().v4();
    Future<void> transfer() => workspace.transfer(
      id: transferId,
      fromAccountId: bank.id,
      toAccountId: cash.id,
      amount: '34.56',
      date: today,
    );
    await transfer();
    await transfer();
    expect((await workspace.summary(today)).balance, balance);
    final month = toApiDate(today).substring(0, 7);
    expect(await api.get('$company/financial-transfers?month=$month'), hasLength(1));

    await api.post('$company/financial-categories', {'name': 'Combustível', 'kind': 'EXPENSE'});
    await api.post('$company/credit-cards', {'name': 'Azul', 'closingDay': 28, 'dueDay': 5});
    final card = (await workspace.cards()).single;
    final fuel = (await workspace.categories()).firstWhere((item) => item.kind == Kind.expense);
    for (final amount in ['100.10', '0.20']) {
      await workspace.createTitle(
        id: const Uuid().v4(),
        categoryId: fuel.id,
        amount: amount,
        description: 'Gasolina',
        dueDate: card.invoiceFor(today),
        competenceDate: today,
        cardId: card.id,
      );
    }
    // A compra só muda o saldo quando a fatura é paga, e as duas saem juntas.
    final unpaid = await workspace.summary(today);
    expect(unpaid.balance, balance);
    final invoice = unpaid.open.whereType<Invoice>().single;
    final paymentId = const Uuid().v4();
    Future<void> pay() =>
        workspace.payInvoice(invoice, id: paymentId, accountId: bank.id, paymentDate: today);
    await pay();
    await pay();
    final paid = await workspace.summary(today);
    expect(paid.open.whereType<Invoice>(), isEmpty);
    expect(paid.balance, '1334.26');
    expect(paid.entries.firstWhere((item) => item.kind == Kind.expense).amount, '100.30');

    final cookie = store.value;
    await api.signOut();
    expect(store.value, isNull);
    // O cookie antigo não vale mais no servidor.
    final old = ApiClient(site: Uri.parse(_site), store: MemoryStore(cookie));
    await old.restore();
    await expectLater(old.get('me'), throwsA(isA<SessionEnded>()));
  });
}
