import 'dart:convert';

import 'package:eloide_mobile/app.dart';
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
    await tester.tap(find.widgetWithText(DropdownButtonFormField<String>, label));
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

    api.offline = true;
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Sem conexão'), findsOneWidget);
    api.offline = false;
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
    });
    // O resumo foi lido de novo.
    expect(api.sent('GET', 'companies/c1/financial-result'), hasLength(2));
  });

  testWidgets('a categoria acompanha o tipo do lançamento', (tester) async {
    await open(tester, FakeApi());
    await tester.tap(find.text('Lançar'));
    await tester.pumpAndSettle();
    await choose(tester, 'Categoria', 'Aluguel');
    await tester.tap(find.text('Receita'));
    await tester.pumpAndSettle();
    expect(find.text('Aluguel'), findsNothing);
    await choose(tester, 'Categoria', 'Vendas');
    expect(find.text('Vendas'), findsOneWidget);
    await tester.tap(find.text('A venda foi em outro dia'));
    await tester.pumpAndSettle();
    expect(find.text('Data da venda'), findsOneWidget);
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
    await tester.tap(find.text('Lançar'));
    await tester.pumpAndSettle();
    expect(find.text('Novo lançamento'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    final signedOut = FakeApi()..store.value = null;
    await open(tester, signedOut, textScale: 2);
    expect(find.widgetWithText(FilledButton, 'Entrar'), findsOneWidget);
  });
}
