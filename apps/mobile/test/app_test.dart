import 'dart:convert';

import 'package:eloide_mobile/app.dart';
import 'package:eloide_mobile/widgets/form.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:material_ui/material_ui.dart';

import 'fakes.dart';

void main() {
  setUpAll(() => initializeDateFormatting('pt_BR'));

  /// Abre o app em um celular de 360 x 740.
  Future<void> open(WidgetTester tester, FakeApi api, {double textScale = 1}) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = textScale;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await api.client.restore();
    await tester.pumpWidget(EloideApp(api: api.client));
    await tester.pumpAndSettle();
  }

  Future<void> expectAccessible(WidgetTester tester) async {
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    await expectLater(tester, meetsGuideline(textContrastGuideline));
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  Future<void> choose(WidgetTester tester, String label, String option) async {
    final dropdown = find.widgetWithText(DropdownButtonFormField<String>, label);
    await tester.ensureVisible(dropdown);
    await tester.tap(dropdown);
    await tester.pumpAndSettle();
    await tester.tap(find.text(option).last);
    await tester.pumpAndSettle();
  }

  testWidgets('entra e mostra o resumo do mês', (tester) async {
    final api = FakeApi({
      'POST auth/sign-in/email': json({}, 200, {'set-cookie': '$cookie; Path=/'}),
    });
    api.store.value = null;
    await open(tester, api);
    await expectAccessible(tester);
    await tester.enterText(find.widgetWithText(TextField, 'E-mail'), ' marina@example.com ');
    await tester.enterText(find.widgetWithText(TextField, 'Senha'), 'senha-de-teste');
    await tester.tap(find.widgetWithText(FilledButton, 'Entrar'));
    await tester.pumpAndSettle();
    expect(jsonDecode(api.requests.first.body), {
      'email': 'marina@example.com',
      'password': 'senha-de-teste',
    });

    expect(find.text('Doces da Marina'), findsOneWidget);
    expect(find.text('R\$\u00A024.567,00'), findsOneWidget);
    expect(find.text('R\$\u00A05.883,60'), findsOneWidget);
    await expectAccessible(tester);
    await tester.scrollUntilVisible(find.text('Conta de luz'), 200);
    expect(find.text('-R\$\u00A0190,50'), findsOneWidget);
    expect(find.text('Venda errada'), findsNothing);
    expect(find.text('Você usou 47,5% do limite'), findsOneWidget);
    await expectAccessible(tester);
  });

  testWidgets('avisa do que venceu ou vence em até sete dias', (tester) async {
    await open(tester, FakeApi());
    await tester.scrollUntilVisible(find.text('Fornecedor de chocolate'), 200);
    expect(find.textContaining('Venceu em'), findsOneWidget);
    expect(find.textContaining('Vence em'), findsOneWidget);
    expect(find.text('Bolo de março'), findsNothing);
  });

  testWidgets('lança uma despesa e não duplica ao tentar de novo', (tester) async {
    final api = FakeApi({'POST companies/c1/financial-entries': json({}, 201)});
    await open(tester, api);
    await tester.tap(find.text('Lançar'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Informe a descrição.'), findsOneWidget);
    expect(find.textContaining('Informe o valor com vírgula'), findsOneWidget);
    expect(find.text('Escolha a categoria.'), findsOneWidget);
    await expectAccessible(tester);

    await tester.enterText(field('Valor (R\$)'), '1.234,56');
    await tester.enterText(field('Descrição'), 'Aluguel da loja');
    await choose(tester, 'Categoria', 'Aluguel');
    expect(find.text('Conta antiga'), findsNothing);
    await choose(tester, 'Cliente ou fornecedor, se quiser', 'Ana Fictícia');

    api.offline = true;
    await tester.ensureVisible(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Sem conexão'), findsOneWidget);
    api.offline = false;
    await tester.ensureVisible(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Lançamento salvo.'), findsOneWidget);

    final [first, second] = api
        .sent('POST', 'companies/c1/financial-entries')
        .map((request) => jsonDecode(request.body) as Map<String, dynamic>)
        .toList();
    expect(second, first);
    expect(second..remove('id'), {
      'accountId': 'a1',
      'categoryId': 'g2',
      'amount': '1234.56',
      'description': 'Aluguel da loja',
      'paymentDate': day(0),
      'competenceDate': day(0),
      'contactId': 'p1',
    });
    // O resumo foi lido de novo.
    expect(api.sent('GET', 'companies/c1/financial-result'), hasLength(2));
  });

  testWidgets('a categoria acompanha o tipo do lançamento', (tester) async {
    await open(tester, FakeApi());
    await tester.tap(find.text('Lançar'));
    await tester.pumpAndSettle();
    await choose(tester, 'Categoria', 'Aluguel');
    await tester.ensureVisible(find.text('Receita'));
    await tester.tap(find.text('Receita'));
    await tester.pumpAndSettle();
    expect(find.text('Aluguel'), findsNothing);
    await choose(tester, 'Categoria', 'Vendas');
    expect(find.text('Vendas'), findsOneWidget);
    await tester.ensureVisible(find.text('A venda foi em outro dia'));
    await tester.tap(find.text('A venda foi em outro dia'));
    await tester.pumpAndSettle();
    expect(find.text('Data da venda'), findsOneWidget);
  });

  testWidgets('uma compra parcelada no lançamento vai para os valores em aberto', (tester) async {
    const path = 'companies/c1/financial-titles/installments';
    final api = FakeApi({'POST $path': json([], 201)});
    await open(tester, api);
    await tester.tap(find.text('Lançar'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Valor (R\$)'), '300');
    await tester.enterText(field('Descrição'), 'Batedeira');
    await choose(tester, 'Categoria', 'Aluguel');
    await choose(tester, 'Cliente ou fornecedor, se quiser', 'Ana Fictícia');
    await tester.ensureVisible(find.text('A prazo ou parcelado'));
    await tester.tap(find.text('A prazo ou parcelado'));
    await tester.pumpAndSettle();
    // O que já foi preenchido continua, e o que é só do pagamento sai.
    expect(find.text('Batedeira'), findsOneWidget);
    expect(find.text('Ana Fictícia'), findsOneWidget);
    expect(find.text('Pago em'), findsNothing);
    await tester.enterText(field('Número de parcelas'), '3');
    await tester.pumpAndSettle();
    final dueDate = find.widgetWithText(DateField, 'Vencimento da primeira parcela');
    await tester.ensureVisible(dueDate);
    await tester.tap(dueDate);
    await tester.pumpAndSettle();
    await tester.tap(find.text('28').last);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    await expectAccessible(tester);
    await tester.ensureVisible(find.text('Salvar'));
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Parcelas salvas em “Em aberto”.'), findsOneWidget);
    expect(api.sent('POST', 'companies/c1/financial-entries'), isEmpty);
    expect(jsonDecode(api.sent('POST', path).single.body)..remove('id'), {
      'categoryId': 'g2',
      'amount': '300',
      'description': 'Batedeira',
      'dueDate': '${day(0).substring(0, 8)}28',
      'competenceDate': day(0),
      'contactId': 'p1',
      'installments': 3,
    });
  });

  testWidgets('explica o que falta para usar o app', (tester) async {
    Future<void> expectTitle(Map<String, Object?> routes, String title) async {
      await tester.pumpWidget(const SizedBox());
      await open(tester, FakeApi(routes));
      expect(find.text(title), findsOneWidget);
      expect(find.text('Lançar'), findsNothing);
      await expectAccessible(tester);
    }

    Map<String, Object?> contract(List<String> capabilities) => {
      'GET contract': {'capabilities': capabilities, 'contract': null},
    };
    Map<String, Object?> me(List<Object> memberships) => {
      'GET me': {
        'name': 'Marina',
        'email': 'marina@example.com',
        'memberships': memberships,
        'activeTenantId': 't1',
      },
    };
    await expectTitle(me([]), 'Cadastre sua empresa no site');
    await expectTitle(contract([]), 'Sua conta está sem contrato ativo');
    await expectTitle(contract(['COMPANY']), 'O financeiro não está liberado para você');
    await expectTitle(
      me([
        {'tenantId': 't1', 'role': 'MEMBER'},
      ]),
      'O financeiro não está liberado para você',
    );
  });

  testWidgets('sem o recurso fiscal, não pede nem mostra o limite', (tester) async {
    final api = FakeApi({
      'GET contract': {
        'capabilities': ['COMPANY', 'FINANCIAL'],
        'contract': null,
      },
    });
    await open(tester, api);
    await tester.scrollUntilVisible(find.text('Últimos lançamentos'), 200);
    expect(find.textContaining('Limite do MEI'), findsNothing);
    expect(api.sent('GET', 'companies/c1/gross-revenue'), isEmpty);
    expect(api.sent('GET', 'companies/c1/mei-obligations'), isEmpty);
    expect(find.text('Obrigações'), findsNothing);
  });

  testWidgets('sem internet, avisa e deixa tentar de novo', (tester) async {
    final api = FakeApi()..offline = true;
    await open(tester, api);
    expect(find.textContaining('Sem conexão'), findsOneWidget);
    api.offline = false;
    await tester.tap(find.text('Tentar de novo'));
    await tester.pumpAndSettle();
    expect(find.text('Olá, Marina Souza'), findsOneWidget);
  });

  testWidgets('a sessão encerrada em outro lugar fecha o que estava aberto', (tester) async {
    final api = FakeApi();
    await open(tester, api);
    api.routes['GET companies/c1/financial-accounts'] = json({}, 401);
    await tester.tap(find.text('Lançar'));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(FilledButton, 'Entrar'), findsOneWidget);
    expect(find.text('Novo lançamento'), findsNothing);
  });

  testWidgets('sai da conta', (tester) async {
    final api = FakeApi({'POST auth/sign-out': <String, Object?>{}});
    await open(tester, api);
    await tester.tap(find.byTooltip('Conta'));
    await tester.pumpAndSettle();
    expect(find.text('marina@example.com'), findsOneWidget);
    await expectAccessible(tester);
    await tester.tap(find.text('Sair'));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(FilledButton, 'Entrar'), findsOneWidget);
    expect(api.store.value, isNull);
  });

  testWidgets('as telas cabem com o texto no dobro do tamanho', (tester) async {
    final api = FakeApi();
    await open(tester, api, textScale: 2);
    await tester.scrollUntilVisible(find.text('Conta de luz'), 200);
    await tester.tap(find.text('Em aberto').last);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Bolo de março'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Bolo de março'));
    await tester.pumpAndSettle();
    expect(find.text('Registrar recebimento'), findsOneWidget);
    await tester.tap(find.byTooltip('Voltar'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Obrigações'));
    await tester.pumpAndSettle();
    expect(find.text('Obrigações'), findsWidgets);
    await tester.tap(find.text('Resumo'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Lançar'));
    await tester.pumpAndSettle();
    expect(find.text('Novo lançamento'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    final signedOut = FakeApi()..store.value = null;
    await open(tester, signedOut, textScale: 2);
    expect(find.widgetWithText(FilledButton, 'Entrar'), findsOneWidget);
  });

  testWidgets('registra um pagamento parcial e não paga duas vezes ao tentar de novo', (
    tester,
  ) async {
    const path = 'companies/c1/financial-titles/t2/settlements';
    final api = FakeApi({'POST $path': json({}, 201)});
    await open(tester, api);
    await tester.tap(find.text('Em aberto').last);
    await tester.pumpAndSettle();
    expect(find.text('Bolo de março'), findsOneWidget);
    await expectAccessible(tester);
    await tester.tap(find.text('Fornecedor de chocolate'));
    await tester.pumpAndSettle();
    expect(find.text('Registrar pagamento'), findsOneWidget);
    expect(find.widgetWithText(TextFormField, '415,90'), findsOneWidget);
    await expectAccessible(tester);

    Future<void> confirm() async {
      await tester.ensureVisible(find.text('Confirmar'));
      await tester.tap(find.text('Confirmar'));
      await tester.pumpAndSettle();
    }

    await tester.enterText(field('Valor pago (R\$)'), '102');
    await tester.enterText(field('Juros e multa (R\$), se houver'), '2.5');
    await confirm();
    expect(find.textContaining('Informe o valor com vírgula'), findsOneWidget);
    expect(api.sent('POST', path), isEmpty);
    await tester.enterText(field('Juros e multa (R\$), se houver'), '2,50');
    api.offline = true;
    await confirm();
    expect(find.textContaining('Sem conexão'), findsOneWidget);
    api.offline = false;
    await confirm();
    expect(find.text('Pagamento registrado.'), findsOneWidget);
    // Volta para a lista, e não para o resumo.
    expect(find.text('Bolo de março'), findsOneWidget);

    final [first, second] = api
        .sent('POST', path)
        .map((request) => jsonDecode(request.body) as Map<String, dynamic>)
        .toList();
    expect(second, first);
    expect(second..remove('id'), {
      'accountId': 'a1',
      'amount': '102',
      'lateFee': '2.50',
      'discount': '0',
      'paymentDate': day(0),
    });
    expect(api.sent('GET', 'companies/c1/financial-titles'), hasLength(2));
  });

  testWidgets('cadastra um valor a receber', (tester) async {
    final api = FakeApi({'POST companies/c1/financial-titles': json({}, 201)});
    await open(tester, api);
    await tester.tap(find.text('Em aberto').last);
    await tester.pumpAndSettle();
    api.offline = true;
    await tester.tap(find.text('Adicionar'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Sem conexão'), findsOneWidget);
    api.offline = false;
    await tester.tap(find.text('Tentar de novo'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('A receber'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Salvar'));
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Escolha a data.'), findsOneWidget);
    expect(api.sent('POST', 'companies/c1/financial-titles'), isEmpty);
    await expectAccessible(tester);

    await tester.enterText(field('Valor total (R\$)'), '640,00');
    await tester.enterText(field('Descrição'), 'Bolo de casamento');
    await choose(tester, 'Categoria', 'Vendas');
    // Cadastro arquivado não aparece, e dá para voltar a não informar.
    await choose(tester, 'Cliente ou fornecedor, se quiser', 'Ana Fictícia');
    expect(find.text('Antigo Fictício'), findsNothing);
    await choose(tester, 'Cliente ou fornecedor, se quiser', 'Não informar');
    await tester.ensureVisible(find.widgetWithText(DateField, 'Vencimento'));
    await tester.tap(find.widgetWithText(DateField, 'Vencimento'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('28').last);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Salvar'));
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Valor salvo.'), findsOneWidget);
    final body = jsonDecode(api.sent('POST', 'companies/c1/financial-titles').single.body);
    expect(body..remove('id'), {
      'categoryId': 'g1',
      'amount': '640.00',
      'description': 'Bolo de casamento',
      'dueDate': '${day(0).substring(0, 8)}28',
      'competenceDate': day(0),
      'contactId': null,
    });
  });

  testWidgets('parcela uma venda', (tester) async {
    const path = 'companies/c1/financial-titles/installments';
    final api = FakeApi({
      'POST $path': json([], 201),
      'POST companies/c1/contacts': json({'id': 'p3', 'name': 'Bia Fictícia'}, 201),
    });
    await open(tester, api);
    await tester.tap(find.text('Em aberto').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Adicionar'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('A receber'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Valor total (R\$)'), '640,00');
    await tester.enterText(field('Descrição'), 'Bolo de casamento');
    await choose(tester, 'Categoria', 'Vendas');
    await tester.ensureVisible(find.text('Novo cliente ou fornecedor'));
    await tester.tap(find.text('Novo cliente ou fornecedor'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Informe o nome.'), findsOneWidget);
    await expectAccessible(tester);
    await tester.enterText(field('Nome'), 'Bia Fictícia');
    await tester.enterText(field('CPF ou CNPJ, se tiver'), '529.982.247-25');
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(jsonDecode(api.sent('POST', 'companies/c1/contacts').single.body), {
      'name': 'Bia Fictícia',
      'document': '529.982.247-25',
      'phone': '',
      'email': '',
    });
    expect(find.text('Bia Fictícia'), findsOneWidget);
    expect(find.text('Bolo de casamento'), findsOneWidget);
    await tester.enterText(field('Número de parcelas'), '61');
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.widgetWithText(DateField, 'Vencimento da primeira parcela'));
    await tester.tap(find.widgetWithText(DateField, 'Vencimento da primeira parcela'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('28').last);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Salvar'));
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Informe de 1 a 60 parcelas.'), findsOneWidget);
    expect(api.sent('POST', path), isEmpty);
    await expectAccessible(tester);

    await tester.enterText(field('Número de parcelas'), '3');
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Salvar'));
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Parcelas salvas.'), findsOneWidget);
    expect(jsonDecode(api.sent('POST', path).single.body)..remove('id'), {
      'categoryId': 'g1',
      'amount': '640.00',
      'description': 'Bolo de casamento',
      'dueDate': '${day(0).substring(0, 8)}28',
      'competenceDate': day(0),
      'contactId': 'p3',
      'installments': 3,
    });
  });

  testWidgets('lembra as obrigações, registra e desfaz', (tester) async {
    final november = 'companies/c1/mei-obligations/DAS/2026-11-01';
    final api = FakeApi({'PUT $november': json(null, 204)});
    await open(tester, api);
    // Passou de trinta dias: fica só na lista completa.
    await tester.scrollUntilVisible(find.text('DAS de dezembro de 2026'), 200);
    expect(find.text('DAS de novembro de 2026'), findsOneWidget);
    expect(find.text('DAS de outubro de 2026'), findsNothing);

    await tester.tap(find.text('Obrigações'));
    await tester.pumpAndSettle();
    expect(find.text('Vencidas e sem registro'), findsOneWidget);
    expect(find.textContaining('não emite a guia'), findsOneWidget);
    await expectAccessible(tester);
    await tester.tap(find.text('DAS de novembro de 2026'));
    await tester.pumpAndSettle();
    await expectAccessible(tester);
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Registro salvo.'), findsOneWidget);
    expect(jsonDecode(api.sent('PUT', november).single.body), {'doneOn': day(0)});

    api.routes['GET companies/c1/mei-obligations'] = obligations([
      obligation('DAS', '2026-11-01', day(-5), 'DONE'),
    ]);
    await tester.drag(find.text('Vencidas e sem registro'), const Offset(0, 400));
    await tester.pumpAndSettle();
    expect(find.text('Registradas'), findsOneWidget);
    await tester.tap(find.text('DAS de novembro de 2026'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Desfazer registro'));
    await tester.pumpAndSettle();
    expect(jsonDecode(api.sent('PUT', november).last.body), {'doneOn': null});
  });

  testWidgets('transfere entre contas diferentes, sem duplicar ao tentar de novo', (tester) async {
    const path = 'companies/c1/financial-transfers';
    final api = FakeApi({
      'POST $path': json({}, 201),
      'GET companies/c1/financial-accounts': [
        {'id': 'a1', 'name': 'Banco', 'kind': 'CHECKING', 'archived': false},
        {'id': 'a3', 'name': 'Caixa', 'kind': 'CASH', 'archived': false},
      ],
    });
    await open(tester, api);
    await tester.tap(find.text('Transferir entre contas'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Valor (R\$)'), '50');
    await choose(tester, 'Conta de origem', 'Banco');
    await choose(tester, 'Conta de destino', 'Banco');
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Escolha duas contas diferentes.'), findsOneWidget);
    expect(api.sent('POST', path), isEmpty);
    await expectAccessible(tester);

    await choose(tester, 'Conta de destino', 'Caixa');
    api.offline = true;
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    api.offline = false;
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Transferência salva.'), findsOneWidget);
    final [first, second] = api
        .sent('POST', path)
        .map((request) => jsonDecode(request.body) as Map<String, dynamic>)
        .toList();
    expect(second, first);
    expect(second..remove('id'), {
      'fromAccountId': 'a1',
      'toAccountId': 'a3',
      'amount': '50',
      'transferDate': day(0),
    });
  });

  testWidgets('com uma conta só, explica por que não dá para transferir', (tester) async {
    await open(tester, FakeApi());
    await tester.tap(find.text('Transferir entre contas'));
    await tester.pumpAndSettle();
    expect(find.text('Faltam contas'), findsOneWidget);
  });
}
