import 'dart:async';
import 'dart:convert';

import 'package:eloide_mobile/api/models.dart';
import 'package:eloide_mobile/app.dart';
import 'package:eloide_mobile/format.dart';
import 'package:eloide_mobile/widgets/movement_fields.dart';
import 'package:eloide_mobile/widgets/form.dart';
import 'package:flutter/services.dart';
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
    await api.lock.restore();
    await api.client.restore();
    await tester.pumpWidget(EloideApp(api: api.client, sync: api.sync, lock: api.lock));
    await tester.pumpAndSettle();
  }

  Future<void> expectAccessible(WidgetTester tester) async {
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    await expectLater(tester, meetsGuideline(textContrastGuideline));
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  Future<void> choose(WidgetTester tester, String label, String option) async {
    final dropdown = find
        .ancestor(
          of: find.text(label),
          matching: find.byWidgetPredicate((widget) => widget is DropdownButtonFormField),
        )
        .last;
    await tester.ensureVisible(dropdown);
    await tester.tap(dropdown);
    await tester.pumpAndSettle();
    await tester.tap(find.text(option).last);
    await tester.pumpAndSettle();
  }

  /// Escolhe de onde sai ou onde entra o dinheiro.
  Future<void> pick(WidgetTester tester, String origin) async {
    final option = find.widgetWithText(RadioListTile<Origin>, origin);
    await tester.ensureVisible(option);
    await tester.pumpAndSettle();
    await tester.tap(option);
    await tester.pumpAndSettle();
  }

  /// O aviso de que o registro ficou para depois.
  final keptOnDevice = find.textContaining('Guardado neste aparelho');

  Future<void> reconnect(WidgetTester tester, FakeApi api) async {
    api.offline = false;
    api.connected.add(null);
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
    // A fatura paga é uma saída só.
    expect(find.text('Fatura Azul'), findsOneWidget);
    expect(find.text('-R\$\u00A050,05'), findsOneWidget);
    expect(find.text('Etiquetas'), findsNothing);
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

  testWidgets('registra uma saída sem internet e envia quando ela volta', (tester) async {
    final api = FakeApi({'POST companies/c1/financial-entries': json({}, 201)});
    await open(tester, api);
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Informe a descrição.'), findsOneWidget);
    expect(find.textContaining('Informe o valor com vírgula'), findsOneWidget);
    expect(find.text('Escolha uma opção.'), findsOneWidget);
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
    expect(find.textContaining('Saída salva.'), findsOneWidget);
    expect(keptOnDevice, findsOneWidget);
    expect(find.textContaining('Um registro guardado no aparelho'), findsOneWidget);
    expect(find.textContaining('Sem internet. Dados de'), findsOneWidget);
    // Os números já contam com ele: 24.567,00 − 1.234,56 e 3.496,40 + 1.234,56.
    expect(find.text('R\$\u00A023.332,44'), findsOneWidget);
    expect(find.text('R\$\u00A04.730,96'), findsOneWidget);
    await expectAccessible(tester);
    expect(api.sent('POST', 'companies/c1/financial-entries'), isEmpty);

    await reconnect(tester, api);
    expect(find.textContaining('Sem internet'), findsNothing);
    expect(find.textContaining('guardado no aparelho'), findsNothing);
    final request = api.sent('POST', 'companies/c1/financial-entries').single;
    expect(jsonDecode(request.body)..remove('id'), {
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

  testWidgets('a categoria e a origem acompanham o tipo', (tester) async {
    await open(tester, FakeApi());
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    await choose(tester, 'Categoria', 'Aluguel');
    await tester.ensureVisible(find.text('Entrada'));
    await tester.tap(find.text('Entrada'));
    await tester.pumpAndSettle();
    expect(find.text('Aluguel'), findsNothing);
    await choose(tester, 'Categoria', 'Vendas');
    expect(find.text('Vendas'), findsOneWidget);
    expect(find.text('Cartão de crédito'), findsNothing);
    expect(find.text('Ainda não recebi'), findsOneWidget);
    // O único caixa está arquivado.
    await pick(tester, 'Caixa');
    expect(find.text('Novo caixa'), findsOneWidget);
    await tester.ensureVisible(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Cadastre no botão abaixo.'), findsOneWidget);
    await pick(tester, 'Banco');
    await tester.ensureVisible(find.text('A venda foi em outro dia'));
    await tester.tap(find.text('A venda foi em outro dia'));
    await tester.pumpAndSettle();
    expect(find.text('Data da venda'), findsOneWidget);
  });

  testWidgets('cadastra categoria, caixa e fornecedor sem sair do formulário nem ter internet', (
    tester,
  ) async {
    const company = 'companies/c1';
    final api = FakeApi({
      for (final path in [
        'financial-categories',
        'financial-accounts',
        'contacts',
        'financial-entries',
      ])
        'POST $company/$path': json({}, 201),
    });
    await open(tester, api);
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Valor (R\$)'), '12');
    await tester.enterText(field('Descrição'), 'Fita');
    api.offline = true;

    Future<void> create(String button, String name) async {
      await tester.ensureVisible(find.text(button));
      await tester.pumpAndSettle();
      await tester.tap(find.text(button));
      await tester.pumpAndSettle();
      await expectAccessible(tester);
      await tester.enterText(field('Nome'), name);
      await tester.ensureVisible(find.widgetWithText(FilledButton, 'Salvar'));
      await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
      await tester.pumpAndSettle();
      // O cadastro já fica escolhido.
      expect(find.text('Registrar entrada ou saída'), findsOneWidget);
      expect(find.text(name), findsOneWidget);
    }

    await create('Nova categoria de despesa', 'Material');
    await pick(tester, 'Caixa');
    await create('Novo caixa', 'Gaveta');
    await create('Novo cliente ou fornecedor', 'Loja Fictícia');
    expect(find.text('Material'), findsOneWidget);
    expect(find.text('Fita'), findsOneWidget);
    await tester.ensureVisible(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    expect(keptOnDevice, findsOneWidget);

    await reconnect(tester, api);
    expect(find.textContaining('guardado no aparelho'), findsNothing);
    final posts = api.requests.where((request) => request.method == 'POST').toList();
    Json body(String path) =>
        jsonDecode(posts.singleWhere((request) => request.url.path.endsWith('/$path')).body);
    // O que cita os cadastros vai por último.
    expect(posts.last.url.path, endsWith('/financial-entries'));
    expect(body('financial-categories')..remove('id'), {'name': 'Material', 'kind': 'EXPENSE'});
    expect(body('financial-accounts')..remove('id'), {
      'name': 'Gaveta',
      'kind': 'CASH',
      'openingBalance': '0',
      'openingDate': day(0),
    });
    final entry = body('financial-entries');
    expect(entry['categoryId'], jsonDecode(posts.first.body)['id']);
    expect([entry['accountId'], entry['contactId']], everyElement(isNotNull));
  });

  testWidgets('cria uma subcategoria sem internet, e ela já fica escolhida', (tester) async {
    final api = FakeApi({
      'POST companies/c1/financial-categories': json({}, 201),
      'GET companies/c1/financial-categories': [
        {'id': 'g5', 'name': 'Filtro', 'kind': 'EXPENSE', 'parentId': 'g4', 'archived': false},
        {'id': 'g3', 'name': 'Manutenção', 'kind': 'EXPENSE', 'parentId': null, 'archived': false},
        {'id': 'g4', 'name': 'Óleo', 'kind': 'EXPENSE', 'parentId': 'g3', 'archived': false},
        {'id': 'g1', 'name': 'Vendas', 'kind': 'INCOME', 'parentId': null, 'archived': false},
      ],
    });
    await open(tester, api);
    api.offline = true;
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    await choose(tester, 'Categoria', 'Manutenção › Óleo › Filtro');
    await tester.ensureVisible(find.text('Nova categoria de despesa'));
    await tester.tap(find.text('Nova categoria de despesa'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Nome'), 'Rodízio');
    await tester.tap(
      find.widgetWithText(DropdownButtonFormField<Option>, 'Categoria pai, se quiser'),
    );
    await tester.pumpAndSettle();
    // A categoria de receita não pode ser a pai de uma despesa.
    expect(find.text('Vendas'), findsNothing);
    await tester.tap(find.text('Manutenção').last);
    await tester.pumpAndSettle();
    await expectAccessible(tester);
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Manutenção › Rodízio'), findsOneWidget);
    await reconnect(tester, api);
    final body = jsonDecode(api.sent('POST', 'companies/c1/financial-categories').single.body);
    expect(body..remove('id'), {'name': 'Rodízio', 'kind': 'EXPENSE', 'parentId': 'g3'});
  });

  testWidgets('cadastra um cartão sem sair do formulário', (tester) async {
    final api = FakeApi({
      'GET companies/c1/credit-cards': <Object>[],
      'POST companies/c1/credit-cards': json({}, 201),
      'POST companies/c1/financial-titles': json({}, 201),
    });
    await open(tester, api);
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Valor (R\$)'), '12');
    await tester.enterText(field('Descrição'), 'Fita');
    await choose(tester, 'Categoria', 'Aluguel');
    await pick(tester, 'Cartão de crédito');
    await tester.ensureVisible(find.text('Novo cartão'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Novo cartão'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Nome'), 'Verde');
    await tester.enterText(field('Dia do fechamento'), '32');
    await tester.enterText(field('Dia do vencimento'), '9');
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Informe um dia de 1 a 31.'), findsOneWidget);
    await expectAccessible(tester);
    await tester.enterText(field('Dia do fechamento'), '1');
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Verde'), findsOneWidget);
    expect(find.text('Fatura que vence em'), findsOneWidget);
    await tester.ensureVisible(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    final card = jsonDecode(api.sent('POST', 'companies/c1/credit-cards').single.body);
    final purchase = jsonDecode(api.sent('POST', 'companies/c1/financial-titles').single.body);
    expect(purchase['cardId'], card['id']);
  });

  testWidgets('edita uma saída sem internet, e vale a última mudança', (tester) async {
    const path = 'companies/c1/financial-entries/n2';
    final api = FakeApi({
      'PATCH $path': <String, Object?>{},
      'GET companies/c1/financial-categories': [
        {'id': 'g2', 'name': 'Aluguel', 'kind': 'EXPENSE', 'archived': false},
        {'id': 'g3', 'name': 'Energia', 'kind': 'EXPENSE', 'archived': false},
      ],
    });
    await open(tester, api);
    api.offline = true;

    Future<void> edit(Future<void> Function() change) async {
      await tester.scrollUntilVisible(find.text('Conta de luz'), 200);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Conta de luz'));
      await tester.pumpAndSettle();
      expect(find.text('Editar saída'), findsOneWidget);
      await change();
      await expectAccessible(tester);
      await tester.ensureVisible(find.widgetWithText(FilledButton, 'Salvar'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Alteração salva.'), findsOneWidget);
    }

    await edit(() async {
      // O fornecedor arquivado depois do registro continua escolhido.
      expect(find.text('Antigo Fictício'), findsOneWidget);
      await choose(tester, 'Categoria', 'Energia');
    });
    expect(find.textContaining('Energia, Antigo Fictício'), findsOneWidget);
    await edit(() => choose(tester, 'Cliente ou fornecedor, se quiser', 'Não informar'));
    expect(find.textContaining('Antigo Fictício'), findsNothing);
    await reconnect(tester, api);
    expect(api.sent('PATCH', path).map((request) => jsonDecode(request.body)), [
      {'accountId': 'a1', 'categoryId': 'g3', 'contactId': 'p2'},
      {'accountId': 'a1', 'categoryId': 'g3', 'contactId': null},
    ]);
  });

  testWidgets('no pagamento da fatura, só dá para trocar a conta', (tester) async {
    const path = 'companies/c1/credit-cards/k1/invoice-payments/f1';
    final api = FakeApi({'PATCH $path': <String, Object?>{}});
    (api.routes['GET companies/c1/financial-accounts']! as List).add({
      'id': 'a3',
      'name': 'Caixa novo',
      'kind': 'CASH',
      'openingDate': day(0),
      'archived': false,
    });
    await open(tester, api);
    await tester.scrollUntilVisible(find.text('Fatura Azul'), 200);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Fatura Azul'));
    await tester.pumpAndSettle();
    expect(find.text('Categoria'), findsNothing);
    await choose(tester, 'Caixa ou banco', 'Caixa novo');
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    expect(jsonDecode(api.sent('PATCH', path).single.body), {'accountId': 'a3'});
  });

  testWidgets('edita a categoria e o fornecedor de um valor em aberto', (tester) async {
    final api = FakeApi({
      'PATCH companies/c1/financial-titles/t2': <String, Object?>{},
      'PATCH companies/c1/financial-titles/t4': <String, Object?>{},
    });
    await open(tester, api);
    await tester.tap(find.text('Em aberto').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Fornecedor de chocolate'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Editar categoria e cliente ou fornecedor'));
    await tester.pumpAndSettle();
    await choose(tester, 'Cliente ou fornecedor, se quiser', 'Ana Fictícia');
    await expectAccessible(tester);
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    // Volta à lista, com o aviso.
    expect(find.text('Alteração salva.'), findsOneWidget);
    expect(find.text('Vencimentos'), findsOneWidget);
    expect(jsonDecode(api.sent('PATCH', 'companies/c1/financial-titles/t2').single.body), {
      'categoryId': 'g2',
      'contactId': 'p1',
    });
    // Uma compra, dentro da fatura.
    await tester.ensureVisible(find.text('Fatura Azul'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Fatura Azul'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Gasolina'));
    await tester.pumpAndSettle();
    expect(find.text('Editar'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Salvar'));
    await tester.pumpAndSettle();
    expect(api.sent('PATCH', 'companies/c1/financial-titles/t4'), hasLength(1));
  });

  testWidgets('uma compra a prazo e parcelada vai para os valores em aberto', (tester) async {
    const path = 'companies/c1/financial-titles/installments';
    final api = FakeApi({'POST $path': json([], 201)});
    await open(tester, api);
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Valor (R\$)'), '300');
    await tester.enterText(field('Descrição'), 'Batedeira');
    await choose(tester, 'Categoria', 'Aluguel');
    await choose(tester, 'Cliente ou fornecedor, se quiser', 'Ana Fictícia');
    await pick(tester, 'Ainda não paguei');
    // O que já foi preenchido continua, e o que é só do pagamento sai.
    expect(find.text('Batedeira'), findsOneWidget);
    expect(find.text('Ana Fictícia'), findsOneWidget);
    expect(find.text('Data'), findsNothing);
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
      'cardId': null,
      'installments': 3,
    });
  });

  testWidgets('explica o que falta para usar o app', (tester) async {
    Future<void> expectTitle(Map<String, Object?> routes, String title) async {
      await tester.pumpWidget(const SizedBox());
      await open(tester, FakeApi(routes));
      expect(find.text(title), findsOneWidget);
      expect(find.text('Registrar'), findsNothing);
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
    await tester.scrollUntilVisible(find.text('Últimas entradas e saídas'), 200);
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
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    expect(find.text('Registrar entrada ou saída'), findsOneWidget);
    api.routes['GET me'] = json({}, 401);
    unawaited(api.sync.sync());
    await tester.pumpAndSettle();
    expect(find.widgetWithText(FilledButton, 'Entrar'), findsOneWidget);
    expect(find.text('Registrar entrada ou saída'), findsNothing);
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

  Future<void> tapText(WidgetTester tester, String text) async {
    // Na primeira vez, a tela ainda volta para o campo em que se digitou.
    for (var time = 0; time < 2; time++) {
      await tester.ensureVisible(find.text(text).last);
      await tester.pumpAndSettle();
    }
    await tester.tap(find.text(text).last);
    await tester.pumpAndSettle();
  }

  /// O alto de uma lista longa sai da tela.
  Future<void> scrollToTop(WidgetTester tester) async {
    await tester.drag(find.byType(ListView).last, const Offset(0, 3000));
    await tester.pumpAndSettle();
  }

  Future<void> back(WidgetTester tester) async {
    await tester.tap(find.byTooltip('Voltar').last);
    await tester.pumpAndSettle();
  }

  Json body(FakeApi api, String method, String path) =>
      jsonDecode(api.sent(method, 'companies/c1/$path').single.body);

  testWidgets('envia o orçamento ao cliente em texto', (tester) async {
    String? shared;
    const channel = MethodChannel('dev.fluttercommunity.plus/share');
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, (call) async {
      shared = call.arguments['text'];
      return 'ok';
    });
    addTearDown(
      () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, null),
    );
    final api = FakeApi();
    await open(tester, api);
    await tapText(tester, 'Vendas');
    expect(find.textContaining('Valeu até 20/01/2026'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'Orçamento 7');
    await expectAccessible(tester);
    await tapText(tester, 'Enviar ao cliente');
    expect(shared, '''
Orçamento 7 de Doces da Marina
Para: Ana Fictícia
Data: 10/01/2026

- Bolo: 1,5 x R\$ 40,00 = R\$ 60,00
Desconto: R\$ 5,00
Total: R\$ 55,00

Válido até 20/01/2026.

Entrega no sábado.''');
    // O documento do cliente não fica no aparelho.
    expect(api.device.content, isNot(contains('52998224725')));
  });

  testWidgets('sem internet, monta, muda e aprova um orçamento, e tudo sai na ordem', (
    tester,
  ) async {
    final api = FakeApi();
    await open(tester, api);
    api.offline = true;
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Orçamento');
    await tapText(tester, 'Salvar orçamento');
    expect(find.text('Escolha uma opção.'), findsOneWidget);
    expect(find.text('Informe o produto ou serviço.'), findsOneWidget);
    await tester.ensureVisible(find.text('Novo cliente'));
    await tapText(tester, 'Novo cliente');
    await tester.enterText(field('Nome'), 'Cliente Novo');
    await tapText(tester, 'Salvar');
    await tester.enterText(field('Produto ou serviço'), 'Bolo de chocolate');
    await tester.enterText(field('Quantidade'), '1,5');
    await tester.pumpAndSettle();
    await tester.enterText(field('Preço de cada (R\$)'), '45,90');
    await tapText(tester, 'Mais um item');
    await tester.enterText(field('Produto ou serviço').last, 'Errado');
    await tester.ensureVisible(find.byTooltip('Tirar item 2'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Tirar item 2'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(field('Desconto em reais, se quiser'));
    await tester.enterText(field('Desconto em reais, se quiser'), '68,85');
    await tapText(tester, 'Salvar orçamento');
    expect(find.text('O total precisa ser maior que zero.'), findsOneWidget);
    await tester.enterText(field('Desconto em reais, se quiser'), '8,85');
    await tester.pumpAndSettle();
    expect(find.text('Total: R\$\u00A060,00'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'Salvar orçamento');
    expect(keptOnDevice, findsOneWidget);
    expect(find.text('Orçamento novo'), findsOneWidget);
    expect(find.text('R\$\u00A060,00'), findsOneWidget);

    await tapText(tester, 'Orçamento novo');
    await tapText(tester, 'Editar orçamento');
    await tester.enterText(field('Quantidade'), '2');
    await tapText(tester, 'Tem prazo de validade');
    await tapText(tester, 'Salvar orçamento');
    expect(find.text('R\$\u00A082,95'), findsOneWidget);

    await tapText(tester, 'Orçamento novo');
    await tapText(tester, 'Cliente aprovou');
    await expectAccessible(tester);
    await tapText(tester, 'Registrar venda');
    expect(find.text('Orçamento novo'), findsNothing);
    // O valor já aparece nos números, com o app sem internet.
    await tapText(tester, 'Resumo');
    expect(find.text('R\$\u00A024.649,95'), findsOneWidget);

    for (final route in ['contacts', 'quotes']) {
      api.routes['POST companies/c1/$route'] = <String, Object?>{};
    }
    await reconnect(tester, api);
    final Json quote = body(api, 'POST', 'quotes');
    expect(quote['contactId'], body(api, 'POST', 'contacts')['id']);
    expect(quote['discount'], '8.85');
    expect(quote['items'], [
      {
        'productId': null,
        'description': 'Bolo de chocolate',
        'quantity': '1.5',
        'unitPrice': '45.90',
      },
    ]);
    // A API recusou a mudança: a venda, que é do valor novo, espera a decisão da pessoa.
    final path = 'quotes/${quote['id']}';
    expect(body(api, 'PUT', path)['items'][0]['quantity'], '2');
    expect(api.sent('POST', 'companies/c1/$path/approval'), isEmpty);
    expect(api.sync.refusedCount, 1);
    api.routes['PUT companies/c1/$path'] = <String, Object?>{};
    api.routes['POST companies/c1/$path/approval'] = <String, Object?>{};
    await api.sync.retry(api.sync.unsent.first);
    await tester.pumpAndSettle();
    final Json sale = body(api, 'POST', '$path/approval');
    expect(sale['categoryId'], 'g1');
    expect(sale['saleDate'], day(0));
    expect(sale['payment'], {'when': 'NOW', 'accountId': 'a1'});
    expect(api.sync.unsent, isEmpty);
  });

  testWidgets('sem internet, cadastra e muda um produto, e escolhe da lista no orçamento', (
    tester,
  ) async {
    final api = FakeApi();
    await open(tester, api);
    api.offline = true;
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Produtos e estoque');
    expect(find.text('A cada venda'), findsOneWidget);
    expect(find.text('Antigo'), findsNothing);
    await expectAccessible(tester);
    await tapText(tester, 'Adicionar');
    await tester.enterText(field('Preço em reais, se tiver'), '10.5');
    await tapText(tester, 'Salvar');
    expect(find.text('Informe o nome.'), findsOneWidget);
    expect(find.textContaining('Informe o valor com vírgula'), findsOneWidget);
    await expectAccessible(tester);
    await tester.enterText(field('Nome'), 'Entrega');
    await tester.enterText(field('Preço em reais, se tiver'), '15');
    await tapText(tester, 'Serviço');
    await tapText(tester, 'Salvar');
    expect(find.text('R\$\u00A015,00'), findsOneWidget);
    // O que ainda não foi enviado também pode mudar.
    await tapText(tester, 'Entrega');
    await tapText(tester, 'Editar cadastro');
    await tester.enterText(field('Preço em reais, se tiver'), '18');
    await tapText(tester, 'Salvar');
    await back(tester);
    expect(find.text('R\$\u00A018,00'), findsOneWidget);
    await tapText(tester, 'Decoração');
    await tapText(tester, 'Editar cadastro');
    await tapText(tester, 'Arquivar este cadastro');
    await expectAccessible(tester);
    await tapText(tester, 'Salvar');
    expect(find.textContaining('não está mais na sua lista'), findsOneWidget);
    await back(tester);
    expect(find.text('Decoração'), findsNothing);
    await tester.tap(find.byTooltip('Voltar').last);
    await tester.pumpAndSettle();

    await tapText(tester, 'Orçamento');
    await choose(tester, 'Cliente', 'Ana Fictícia');
    await choose(tester, 'Escolher da sua lista', 'Entrega');
    expect(find.text('Cadastrar na sua lista'), findsNothing);
    await tester.pumpAndSettle();
    expect(find.text('Total: R\$\u00A018,00'), findsOneWidget);
    await tapText(tester, 'Mais um item');
    await tester.enterText(field('Produto ou serviço').last, 'Vela');
    await tester.enterText(field('Preço de cada (R\$)').last, '2,50');
    await tapText(tester, 'Cadastrar na sua lista');
    // O que já foi digitado vai para o cadastro.
    expect(tester.widget<TextFormField>(field('Nome')).controller!.text, 'Vela');
    await tapText(tester, 'Salvar');
    expect(find.text('Cadastrar na sua lista'), findsNothing);
    await expectAccessible(tester);
    await tapText(tester, 'Salvar orçamento');

    for (final route in ['products', 'quotes']) {
      api.routes['POST companies/c1/$route'] = <String, Object?>{};
    }
    api.routes['PATCH companies/c1/products/d2'] = <String, Object?>{};
    await reconnect(tester, api);
    final [delivery, candle] = [
      for (final request in api.sent('POST', 'companies/c1/products')) jsonDecode(request.body),
    ];
    expect(delivery, allOf(containsPair('kind', 'SERVICE'), containsPair('forSale', true)));
    expect(candle, containsPair('price', '2.50'));
    expect(body(api, 'PATCH', 'products/${delivery['id']}')['price'], '18');
    expect(body(api, 'PATCH', 'products/d2')['archived'], isTrue);
    expect(body(api, 'POST', 'quotes')['items'], [
      {
        'productId': delivery['id'],
        'description': 'Entrega',
        'quantity': '1',
        'unitPrice': '18.00',
      },
      {'productId': candle['id'], 'description': 'Vela', 'quantity': '1', 'unitPrice': '2.50'},
    ]);
  });

  testWidgets('sem internet, produz, compra o que falta e recebe, e tudo sai na ordem', (
    tester,
  ) async {
    final api = FakeApi(bakery);
    await open(tester, api);
    api.offline = true;
    // 1. O aviso do início leva às compras.
    expect(find.text('Hora de repor 1 item'), findsOneWidget);
    await expectAccessible(tester);
    await tester.tap(find.byTooltip(RegExp('^Avisos: ')));
    await tester.pumpAndSettle();
    expect(find.text('Estoque acabando (1)'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'Comprar de Atacado Fictício');
    expect(find.text('Salvar pedido'), findsOneWidget);
    await back(tester);
    await back(tester);
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Produtos e estoque');
    expect(find.text('Está acabando: 2\u00A0kg'), findsOneWidget);
    await expectAccessible(tester);

    // 2. Com 2 kg de farinha e 1 L de leite dá para fazer 4 kg de bolo.
    await tapText(tester, 'Bolo');
    expect(find.text('400\u00A0g'), findsOneWidget);
    expect(find.text('200\u00A0ml'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'Registrar produção');
    expect(find.textContaining('dá para fazer 4\u00A0kg'), findsOneWidget);
    expect(find.text('Comprar o que falta'), findsNothing);
    await tester.enterText(field('Quanto você fez?'), '6');
    await tester.pumpAndSettle();
    expect(find.text('Comprar o que falta'), findsOneWidget);
    expect(find.text('1\u00A0kg'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'Registrar');
    expect(keptOnDevice, findsOneWidget);
    // Tinha 1 kg e fez 6 kg.
    expect(find.text('7\u00A0kg'), findsOneWidget);
    await back(tester);
    await scrollToTop(tester);
    expect(find.text('Falta: 1\u00A0kg'), findsOneWidget);

    // 3. O pedido vem pronto: cobre 1 kg e deixa 4 kg, o dobro do aviso.
    await tapText(tester, 'Ver compras');
    expect(find.text('Atacado Fictício'), findsOneWidget);
    expect(find.text('5\u00A0kg'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'Conferir o pedido');
    expect(tester.widget<TextFormField>(field('Quantidade')).controller!.text, '5');
    await tapText(tester, 'Mais um item');
    await tapText(tester, 'Salvar pedido');
    expect(find.text('Escolha uma opção.'), findsOneWidget);
    await expectAccessible(tester);
    await choose(tester, 'O que comprar', 'Leite');
    await tester.enterText(field('Quantidade').last, '500');
    await tester.ensureVisible(find.text('Medida').last);
    await tester.tap(find.text('L').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('ml').last);
    await tester.pumpAndSettle();
    await tapText(tester, 'Salvar pedido');
    expect(find.textContaining('Pedido salvo.'), findsOneWidget);
    expect(find.text('Conferir o pedido'), findsNothing);

    // 4. A compra chega sem o leite, paga no banco.
    await tapText(tester, 'Pedido novo, Atacado Fictício');
    expect(find.text('0,5\u00A0L'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'A compra chegou');
    await tester.enterText(field('Farinha'), '0');
    await tester.enterText(field('Leite'), '0');
    await tester.pumpAndSettle();
    await tapText(tester, 'Colocar no estoque');
    expect(find.text('Se nada chegou, volte e cancele o pedido.'), findsOneWidget);
    await expectAccessible(tester);
    await tester.enterText(field('Farinha'), '5');
    await tester.enterText(field('Valor da compra (R\$)'), '38,50');
    await choose(tester, 'Categoria', 'Aluguel');
    await tapText(tester, 'Colocar no estoque');
    expect(find.text('Nenhum pedido em aberto.'), findsOneWidget);
    await back(tester);
    expect(find.textContaining('Estoque: 4\u00A0kg'), findsOneWidget);
    expect(find.text('Avisos do estoque'), findsNothing);
    await back(tester);
    await tapText(tester, 'Resumo');
    expect(find.textContaining('Hora de repor'), findsNothing);
    // 24.567,00 − 38,50
    expect(find.text('R\$\u00A024.528,50'), findsOneWidget);

    api.routes['POST companies/c1/products/bolo/productions'] = <String, Object?>{};
    api.routes['POST companies/c1/purchase-orders'] = <String, Object?>{};
    final order = api.sync.unsent[1].id;
    api.routes['POST companies/c1/purchase-orders/$order/receipt'] = <String, Object?>{};
    await reconnect(tester, api);
    expect(api.sync.unsent, isEmpty);
    expect(body(api, 'POST', 'products/bolo/productions')['quantity'], '6');
    expect(body(api, 'POST', 'purchase-orders'), {
      'id': order,
      'contactId': 'p3',
      'notes': '',
      'items': [
        {'productId': 'farinha', 'quantity': '5', 'package': null, 'price': null},
        {'productId': 'leite', 'quantity': '0.5', 'package': null, 'price': null},
      ],
      'freight': null,
    });
    final receipt = body(api, 'POST', 'purchase-orders/$order/receipt');
    expect(receipt['items'], [
      {'productId': 'farinha', 'quantity': '5'},
      {'productId': 'leite', 'quantity': '0'},
    ]);
    expect(receipt['expense'], {
      'id': isNotEmpty,
      'categoryId': 'g2',
      'amount': '38.50',
      'purchaseDate': day(0),
      'payment': {'when': 'NOW', 'accountId': 'a1'},
    });
  });

  testWidgets('mostra a previsão do produto e sugere produzir', (tester) async {
    final [cake, ...others] = (bakery['GET companies/c1/products']! as List).cast<Json>();
    final api = FakeApi({
      ...bakery,
      'GET companies/c1/products': [
        {
          ...cake,
          'forecast': {
            'daily': '0.5',
            'historyDays': 12,
            'isInitial': true,
            'deliveryDays': 1,
            'coverDays': 5,
            'reorderAt': '1',
            'ideal': '3',
          },
        },
        ...others,
      ],
    });
    await open(tester, api);
    await tester.tap(find.byTooltip(RegExp('^Avisos: ')));
    await tester.pumpAndSettle();
    expect(find.text('Produção sugerida (1)'), findsOneWidget);
    await tapText(tester, 'Bolo');
    expect(find.text('Previsão'), findsOneWidget);
    expect(find.text('3\u00A0kg'), findsOneWidget);
    expect(find.text('2 dias'), findsOneWidget);
    expect(find.text('Deve sair 7,5\u00A0kg\nFaltam 6,5\u00A0kg'), findsOneWidget);
    expect(find.textContaining('Sugestão inicial: só há 12 dias'), findsOneWidget);
    await expectAccessible(tester);
  });

  testWidgets('sem internet, compra em caixa, e o estoque recebe em unidades', (tester) async {
    final api = FakeApi({
      ...bakery,
      'GET companies/c1/products': [
        {
          ...(bakery['GET companies/c1/products']! as List).cast<Json>().last,
          'id': 'lata',
          'name': 'Leite condensado',
          'unit': 'UNIT',
          'minStock': '3',
          'content': {'quantity': '0.3', 'unit': 'LITER'},
        },
      ],
    });
    await open(tester, api);
    api.offline = true;
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Produtos e estoque');
    await tapText(tester, 'Leite condensado');

    // 1. O Mercado 1 vende a caixa com 12, e no mínimo duas.
    await tapText(tester, 'Adicionar fornecedor');
    await tapText(tester, 'Salvar');
    expect(find.text('Escolha uma opção.'), findsOneWidget);
    expect(find.text('Informe a embalagem.'), findsOneWidget);
    expect(find.text('Informe quantas, em número inteiro, como 12.'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'Novo fornecedor');
    await tester.enterText(field('Nome'), 'Mercado 1');
    await tester.enterText(field('Pedido mínimo em reais, se tiver'), '150');
    await tester.enterText(field('Frete em reais, se tiver'), '20');
    await expectAccessible(tester);
    await tapText(tester, 'Salvar');
    await tester.enterText(field('Qual embalagem?'), 'caixa');
    await tester.enterText(field('Quantas unidades vêm dentro?'), '12');
    await tester.pumpAndSettle();
    expect(find.text('Cada caixa que chegar soma 12\u00A0un no estoque.'), findsOneWidget);
    await tester.enterText(field('Preço da embalagem, se souber'), '72');
    await tester.enterText(field('Quantidade mínima, se tiver'), '2');
    await choose(tester, 'Qualidade do produto dele', '5, Ótima');
    await tester.enterText(field('Dias para entregar, se souber'), '3');
    await expectAccessible(tester);
    await tapText(tester, 'Salvar');
    expect(find.text('Mercado 1, principal'), findsOneWidget);
    expect(find.textContaining('72,00, ou R\$\u00A06,00 por un'), findsOneWidget);
    expect(find.textContaining('Mínimo: 2 × caixa'), findsOneWidget);

    // 2. O Atacado vende a lata solta, mais cara.
    await tapText(tester, 'Adicionar fornecedor');
    await choose(tester, 'Fornecedor', 'Atacado Fictício');
    await tapText(tester, 'Por unidade');
    await tester.enterText(field('Preço por unidade, se souber'), '6,50');
    await tapText(tester, 'Salvar');
    expect(find.text('Mercado 1, principal, menor preço'), findsOneWidget);
    await expectAccessible(tester);

    // A mais cara também pode ser a melhor: a pessoa escolhe o que pesa mais.
    expect(find.textContaining('R\$\u00A00,50 a mais por un'), findsOneWidget);
    await choose(tester, 'O que pesa mais para você?', 'Melhor qualidade');
    expect(find.textContaining('Qualidade: ótima (5 de 5)'), findsOneWidget);

    // 3. Tem 1 e avisa com 3: faltam 5, mas o mínimo são 2 caixas.
    await back(tester);
    await tapText(tester, 'Ver compras');
    expect(find.text('2 × caixa (12\u00A0un cada)'), findsOneWidget);
    expect(find.textContaining('164,00'), findsOneWidget);
    expect(find.textContaining('Faltam R\$\u00A06,00.'), findsOneWidget);
    await choose(tester, 'De quem comprar cada item?', 'Menor preço');
    expect(find.text('2 × caixa (12\u00A0un cada)'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'Conferir o pedido');
    expect(find.text('Entrega prevista em 3 dias.'), findsOneWidget);
    // Com outro fornecedor, a mesma necessidade é refeita: ele vende solto.
    await choose(tester, 'Fornecedor, se quiser', 'Atacado Fictício');
    expect(tester.widget<TextFormField>(field('Quantidade')).controller!.text, '24');
    await choose(tester, 'Fornecedor, se quiser', 'Mercado 1');
    expect(tester.widget<TextFormField>(field('Quantidade')).controller!.text, '2');
    await tester.enterText(field('Quantidade'), '1,5');
    await tester.pumpAndSettle();
    await tapText(tester, 'Salvar pedido');
    expect(find.text('Peça caixa inteira, sem dividir.'), findsOneWidget);
    expect(find.textContaining('O mínimo deste fornecedor é 2 × caixa'), findsOneWidget);
    await tester.enterText(field('Quantidade'), '3');
    await tester.pumpAndSettle();
    expect(find.textContaining('Entra no estoque: 36\u00A0un.'), findsOneWidget);
    expect(find.textContaining('Total previsto: R\$\u00A0236,00'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'Salvar pedido');

    // 4. Chegam as 3 caixas, com o valor já preenchido.
    await tapText(tester, 'Pedido novo, Mercado 1');
    expect(find.text('3 × caixa (12\u00A0un cada)'), findsOneWidget);
    await tapText(tester, 'A compra chegou');
    expect(tester.widget<TextFormField>(field('Valor da compra (R\$)')).controller!.text, '236,00');
    await tapText(tester, 'Registrar o valor no Financeiro');
    await expectAccessible(tester);
    await tapText(tester, 'Colocar no estoque');
    await back(tester);
    expect(find.textContaining('Estoque: 37\u00A0un'), findsOneWidget);

    // 5. Uma caixa comprada sem pedido também entra em unidades. Depois, o Mercado 1 sai da lista.
    await tapText(tester, 'Leite condensado');
    await tapText(tester, 'Atualizar estoque');
    await tester.enterText(field('Quanto chegou?'), '1');
    await choose(tester, 'Medida', 'caixa (12\u00A0un)');
    expect(find.text('Entra no estoque: 12\u00A0un.'), findsOneWidget);
    await tapText(tester, 'Salvar');
    expect(find.text('49\u00A0un'), findsOneWidget);
    await tapText(tester, 'Mercado 1, principal, menor preço');
    await tester.tap(find.byTooltip('Tirar fornecedor'));
    await tester.pumpAndSettle();
    await tapText(tester, 'Tirar');
    expect(find.text('Atacado Fictício, principal'), findsOneWidget);

    final queue = api.sync.unsent;
    final market = queue.first.id;
    final order = queue.firstWhere((item) => item.path.endsWith('/purchase-orders')).id;
    for (final item in queue) {
      api.routes['${item.method} ${item.path}'] = <String, Object?>{};
    }
    await reconnect(tester, api);
    expect(api.sync.unsent, isEmpty);
    expect(body(api, 'PUT', 'products/lata/suppliers/$market'), {
      'package': {'name': 'caixa', 'quantity': '12'},
      'price': '72',
      'minQuantity': '2',
      'deliveryDays': 3,
      'quality': 5,
    });
    expect(body(api, 'POST', 'purchase-orders'), {
      'id': order,
      'contactId': market,
      'notes': '',
      'freight': '20.00',
      'items': [
        {
          'productId': 'lata',
          'quantity': '36',
          'package': {'name': 'caixa', 'quantity': '12'},
          'price': '72.00',
        },
      ],
    });
    expect(body(api, 'POST', 'purchase-orders/$order/receipt')['items'], [
      {'productId': 'lata', 'quantity': '36'},
    ]);
    expect(body(api, 'POST', 'products/lata/stock-movements')['quantity'], '12');
  });

  testWidgets('avisa o que falta para um orçamento, e a venda baixa os insumos', (tester) async {
    final api = FakeApi(bakery);
    await open(tester, api);
    api.offline = true;
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Orçamento 7');
    // Há 1 kg pronto. Os outros 6 kg levam 3 kg de farinha, e há 2.
    expect(find.text('Para atender, falta no estoque'), findsOneWidget);
    expect(find.text('1\u00A0kg'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'Comprar o que falta');
    expect(find.textContaining('para o orçamento 7.'), findsOneWidget);
    expect(find.text('5\u00A0kg'), findsOneWidget);
    await back(tester);
    await tapText(tester, 'Cliente aprovou');
    await tapText(tester, 'Registrar venda');
    await scrollToTop(tester);
    await tapText(tester, 'Produtos e estoque');
    expect(find.text('Falta: 1\u00A0kg'), findsOneWidget);
    expect(find.textContaining('Estoque: 0\u00A0kg'), findsOneWidget);
  });

  testWidgets('sem internet, salva um produto e já abre o cadastro para completar', (tester) async {
    final api = FakeApi();
    await open(tester, api);
    api.offline = true;
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Produtos e estoque');
    await tapText(tester, 'Adicionar');
    // Sem o nome, não grava nem sai do formulário.
    await tapText(tester, 'Salvar e completar');
    expect(find.text('Informe o nome.'), findsOneWidget);
    await expectAccessible(tester);
    await tester.enterText(field('Nome'), 'Torta de limão');
    await tapText(tester, 'Salvar e completar');
    expect(find.text('Torta de limão'), findsOneWidget);
    expect(find.text('Montar ficha técnica'), findsOneWidget);
    expect(find.text('Atualizar estoque'), findsOneWidget);
    expect(find.text('Adicionar fornecedor'), findsOneWidget);
    await expectAccessible(tester);
    // Voltar leva à lista, não ao formulário.
    await back(tester);
    expect(find.text('Produtos e estoque'), findsOneWidget);
    expect(find.text('Torta de limão'), findsOneWidget);

    api.routes['POST companies/c1/products'] = <String, Object?>{};
    await reconnect(tester, api);
    expect(body(api, 'POST', 'products')['name'], 'Torta de limão');
  });

  testWidgets('monta a ficha técnica com um insumo novo, conta o estoque e apaga', (tester) async {
    final api = FakeApi();
    await open(tester, api);
    api.offline = true;
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Produtos e estoque');
    await tapText(tester, 'Bolo de pote');
    expect(find.textContaining('Você ainda não informou quanto tem.'), findsOneWidget);
    await tapText(tester, 'Montar ficha técnica');
    await tester.enterText(field('Quanto esta ficha faz?'), '10');
    await tapText(tester, 'Cadastrar um novo');
    await tester.enterText(field('Nome'), 'Açúcar');
    await tester.tap(find.text('Unidade'));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('Quilo (kg)'),
      200,
      scrollable: find.byType(Scrollable).last,
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Quilo (kg)').last);
    await tester.pumpAndSettle();
    await expectAccessible(tester);
    await tapText(tester, 'Salvar');
    await tester.enterText(field('Quantidade'), '0,3');
    await expectAccessible(tester);
    await tapText(tester, 'Salvar');
    expect(find.text('Para fazer 10\u00A0un, você usa:'), findsOneWidget);
    expect(find.text('300\u00A0g'), findsOneWidget);

    await tapText(tester, 'Atualizar estoque');
    await tapText(tester, 'Salvar');
    expect(find.textContaining('ou 0 se não tem'), findsOneWidget);
    await expectAccessible(tester);
    await tester.enterText(field('Quanto tem agora?'), '12');
    await tapText(tester, 'Salvar');
    expect(find.text('12\u00A0un'), findsOneWidget);
    await tapText(tester, 'Atualizar estoque');
    await tapText(tester, 'Saiu ou perdi');
    await tester.enterText(field('Quanto saiu?'), '2');
    await tapText(tester, 'Salvar');
    expect(find.text('10\u00A0un'), findsOneWidget);

    await tapText(tester, 'Mudar ficha técnica');
    await tester.tap(find.byTooltip('Apagar ficha técnica'));
    await tester.pumpAndSettle();
    await tapText(tester, 'Apagar');
    expect(find.text('Montar ficha técnica'), findsOneWidget);

    api.routes.addAll({
      'POST companies/c1/products': <String, Object?>{},
      'PUT companies/c1/products/d1/recipe': <String, Object?>{},
      'DELETE companies/c1/products/d1/recipe': <String, Object?>{},
      'POST companies/c1/products/d1/stock-movements': <String, Object?>{},
    });
    await reconnect(tester, api);
    expect(api.sync.unsent, isEmpty);
    final sugar = body(api, 'POST', 'products');
    expect(sugar, allOf(containsPair('kind', 'PRODUCT'), containsPair('forSale', false)));
    expect(body(api, 'PUT', 'products/d1/recipe'), {
      'yield': '10',
      'items': [
        {'productId': sugar['id'], 'quantity': '0.3'},
      ],
    });
    expect(
      [
        for (final request in api.sent('POST', 'companies/c1/products/d1/stock-movements'))
          (jsonDecode(request.body)['kind'], jsonDecode(request.body)['quantity']),
      ],
      [('COUNT', '12'), ('LOSS', '2')],
    );
  });

  testWidgets('mostra só o que o ramo da empresa usa', (tester) async {
    Map<String, Object?> features({required bool enabled}) => {
      'GET companies': [
        {
          'id': 'c1',
          'legalName': 'Salão Fictício',
          'establishments': <Object>[],
          'features': [
            for (final feature in ['VEHICLES', 'STOCK']) {'feature': feature, 'enabled': enabled},
          ],
        },
      ],
    };
    final api = FakeApi({...garage, ...features(enabled: false)});
    await open(tester, api);
    expect(find.byTooltip('Avisos'), findsOneWidget);
    await tapText(tester, 'Vendas');
    expect(find.text('Produtos e estoque'), findsOneWidget);
    expect(find.text('Veículos'), findsNothing);
    expect(find.text('Compras'), findsNothing);

    // Ligado no site, aparece na próxima atualização.
    api.routes.addAll(features(enabled: true));
    await api.sync.sync();
    await tester.pumpAndSettle();
    expect(find.text('Veículos'), findsOneWidget);
    expect(find.text('Compras'), findsOneWidget);
    expect(find.byTooltip('Avisos: 1'), findsOneWidget);
  });

  testWidgets('sem internet, abastece, troca os pneus e vende uma viagem', (tester) async {
    final api = FakeApi(garage);
    await open(tester, api);
    api.offline = true;

    // 1. O aviso leva direto para a troca do óleo, e o principal já vem escolhido.
    await tester.tap(find.byTooltip('Avisos: 1'));
    await tester.pumpAndSettle();
    expect(find.text('Faltam 500\u00A0km.'), findsOneWidget);
    await tapText(tester, 'Troca de óleo, Gol');
    await expectAccessible(tester);
    await tester.enterText(field('Km do painel'), '50.100');
    await tapText(tester, 'Registrar o valor no Financeiro');
    await tapText(tester, 'Salvar');
    expect(find.text('Tudo em dia. Nenhum aviso agora.'), findsOneWidget);
    await back(tester);

    // 2. O abastecimento entra inteiro no Financeiro.
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Veículos');
    expect(find.textContaining('Principal, ABC-1234, 50.100\u00A0km'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'Registrar');
    await tester.enterText(field('Km do painel'), '52,3');
    await tapText(tester, 'Salvar');
    expect(find.text('Informe o km do painel, como 52.300.'), findsOneWidget);
    await tester.enterText(field('Km do painel'), '50400');
    await tester.enterText(field('Quantos litros?'), '40');
    await tester.enterText(field('Valor pago (R\$)'), '280');
    await choose(tester, 'Categoria', 'Aluguel');
    await expectAccessible(tester);
    await tapText(tester, 'Salvar');

    // 3. A troca dos pneus tira os quatro do estoque.
    await tapText(tester, 'Gol');
    // R$ 0,672 só quando roda e R$ 0,30 rodando ou não.
    expect(find.text('R\$\u00A00,972'), findsOneWidget);
    expect(find.text('R\$\u00A00,672'), findsOneWidget);
    expect(find.text('Total por ano'), findsOneWidget);
    expect(find.text('Licenciamento'), findsNothing);
    expect(
      find.text('R\$\u00A06.000,00 por ano, em 20.000\u00A0km. Km que você informou.'),
      findsOneWidget,
    );
    expect(find.text('50.400\u00A0km'), findsOneWidget);
    expect(find.textContaining('Faltam 8.600\u00A0km'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'Pneus');
    await tester.enterText(field('Km do painel'), '50400');
    await tapText(tester, 'Registrar o valor no Financeiro');
    await tapText(tester, 'Salvar');
    expect(find.textContaining('Faltam 50.000\u00A0km'), findsOneWidget);
    await back(tester);
    await back(tester);
    await scrollToTop(tester);
    await tapText(tester, 'Produtos e estoque');
    expect(find.textContaining('Estoque: 2\u00A0un'), findsOneWidget);

    // 4. A gasolina tem custo, mas não saldo.
    await tapText(tester, 'Gasolina');
    expect(find.textContaining('Você escolheu não controlar o estoque'), findsOneWidget);
    expect(find.text('Previsão'), findsNothing);
    expect(find.text('R\$\u00A01,00'), findsOneWidget);
    await expectAccessible(tester);
    await back(tester);
    await back(tester);

    // 5. A viagem usa o principal, soma os km dele e mostra o lucro depois do envio.
    await tapText(tester, 'Orçamento');
    await choose(tester, 'Cliente', 'Ana Fictícia');
    expect(find.text('Veículo da viagem'), findsNothing);
    await choose(tester, 'Escolher da sua lista', 'Viagem');
    await tester.enterText(field('Quantidade'), '100');
    await tester.pumpAndSettle();
    expect(find.text('Gol'), findsOneWidget);
    await expectAccessible(tester);
    await tapText(tester, 'Salvar orçamento');
    await tapText(tester, 'Orçamento novo');
    expect(find.text('O lucro aparece depois que o orçamento for enviado.'), findsOneWidget);
    await tapText(tester, 'Cliente aprovou');
    await choose(tester, 'Categoria', 'Vendas');
    await tapText(tester, 'Registrar venda');
    expect(api.sync.workspace!.vehicles.first.odometer, 50500);
    // 24.567,00 − 280,00 + 350,00
    expect(api.sync.workspace!.summary!.balance, '24637.00');

    for (final item in api.sync.unsent) {
      api.routes['${item.method} ${item.path}'] = <String, Object?>{};
    }
    await reconnect(tester, api);
    expect(api.sync.unsent, isEmpty);
    final logs = [
      for (final request in api.sent('POST', 'companies/c1/vehicles/gol/logs'))
        jsonDecode(request.body) as Json,
    ];
    expect(logs, [
      {
        'id': isNotEmpty,
        'kind': 'REPLACEMENT',
        'date': day(0),
        'odometer': 50100,
        'partId': 'oleo',
        'unitCost': '400.00',
      },
      {
        'id': isNotEmpty,
        'kind': 'REFUEL',
        'date': day(0),
        'odometer': 50400,
        'fuel': 'GASOLINE',
        'liters': '40',
        'amount': '280',
        'expense': {
          'id': logs[1]['id'],
          'categoryId': 'g2',
          'amount': '280',
          'purchaseDate': day(0),
          'payment': {'when': 'NOW', 'accountId': 'a1'},
        },
      },
      containsPair('partId', 'pneus'),
    ]);
    expect(body(api, 'POST', 'quotes')['vehicleId'], 'gol');
  });

  testWidgets('compara os combustíveis e abastece com o escolhido', (tester) async {
    final api = FakeApi({
      ...garage,
      'GET companies/c1/vehicles': [
        vehicle(
          'gol',
          'Gol',
          isMain: true,
          fuels: [
            fuel('GASOLINE', consumption: '10', price: '6', costPerKm: '0.6', saving: '0'),
            fuel('ETHANOL', consumption: '7', price: '4.55', costPerKm: '0.65', saving: '-0.05'),
            fuel(
              'GAS',
              consumption: '12',
              price: '4.8',
              costPerKm: '0.4',
              saving: '0.2',
              yearlySaving: '4000.00',
              isCheapest: true,
            ),
          ],
        ),
      ],
    });
    await open(tester, api);
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Veículos');
    await tapText(tester, 'Gol');
    expect(find.text('Gasolina, o mais usado'), findsOneWidget);
    expect(
      find.text(
        'Gás (GNV) é o mais barato por km hoje. Em um ano, economiza cerca de R\$\u00A04.000,00.',
      ),
      findsOneWidget,
    );
    expect(
      find.textContaining('Gasta mais R\$\u00A00,05 por km no lugar de gasolina.'),
      findsOneWidget,
    );
    await expectAccessible(tester);
    api.offline = true;
    await tapText(tester, 'Registrar abastecimento, troca ou km');
    await tapText(tester, 'Gás (GNV)');
    await tester.enterText(field('Km do painel'), '50200');
    await tester.enterText(field('Quantos metros cúbicos?'), '12');
    await tester.enterText(field('Valor pago (R\$)'), '57,60');
    await tapText(tester, 'Registrar o valor no Financeiro');
    await expectAccessible(tester);
    await tapText(tester, 'Salvar');
    final path = 'companies/c1/vehicles/gol/logs';
    api.routes['POST $path'] = <String, Object?>{};
    await reconnect(tester, api);
    expect(body(api, 'POST', 'vehicles/gol/logs'), containsPair('fuel', 'GAS'));
  });

  testWidgets('mostra o lucro da viagem, no total e por km', (tester) async {
    final quote = {
      'id': 'q1',
      'number': 7,
      'status': 'OPEN',
      'contact': {'id': 'p1', 'name': 'Ana Fictícia'},
      'issueDate': '2026-01-10',
      'validUntil': null,
      'discount': '0.00',
      'notes': null,
      'items': [
        {
          'productId': 'viagem',
          'description': 'Viagem',
          'quantity': '100',
          'unitPrice': '3.50',
          'total': '350.00',
        },
      ],
      'total': '350.00',
      'vehicle': {'id': 'van', 'name': 'Van'},
      'result': {
        'cost': '67.20',
        'profit': '282.80',
        'perKm': {'kilometers': '100', 'price': '3.5', 'cost': '0.672', 'profit': '2.828'},
        'withoutCost': <String>[],
      },
    };
    final api = FakeApi({
      ...garage,
      'GET companies/c1/quotes': [quote],
    });
    await open(tester, api, textScale: 2);
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Orçamento 7');
    expect(find.text('R\$\u00A0282,80'), findsOneWidget);
    expect(find.text('R\$\u00A02,828'), findsOneWidget);
    expect(find.textContaining('Veículo: Van.'), findsOneWidget);
    await expectAccessible(tester);
    // Ao editar, o veículo escolhido continua.
    await tapText(tester, 'Editar orçamento');
    await tester.ensureVisible(find.text('Van'));
    await expectAccessible(tester);
    await back(tester);
    await back(tester);
    await scrollToTop(tester);
    await tapText(tester, 'Veículos');
    await tapText(tester, 'Gol');
    await tapText(tester, 'Pneus');
    await expectAccessible(tester);
  });

  testWidgets('um serviço tem ficha técnica, e o insumo dele também pode ser vendido', (
    tester,
  ) async {
    final api = FakeApi();
    await open(tester, api);
    api.offline = true;
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Produtos e estoque');
    await tapText(tester, 'Decoração');
    expect(find.text('Atualizar estoque'), findsNothing);
    expect(find.text('Adicionar fornecedor'), findsNothing);
    await tapText(tester, 'Montar ficha técnica');
    expect(tester.widget<TextFormField>(field('Para quantos serviços?')).controller!.text, '1');
    await tapText(tester, 'Cadastrar um novo');
    await tester.enterText(field('Nome'), 'Balão');
    await expectAccessible(tester);
    await tapText(tester, 'Salvar');
    await tester.enterText(field('Quantidade'), '20');
    await tapText(tester, 'Salvar');
    expect(find.text('Para cada serviço, você usa:'), findsOneWidget);
    expect(find.text('Registrar produção'), findsNothing);
    await expectAccessible(tester);
    await tester.tap(find.byTooltip('Voltar').last);
    await tester.pumpAndSettle();

    expect(find.textContaining('Produto, Insumo'), findsOneWidget);
    await tapText(tester, 'Balão');
    expect(find.text('É insumo de: Decoração.'), findsOneWidget);
    // O aviso de que salvou sai da frente do botão.
    await tester.pumpAndSettle(const Duration(seconds: 5));
    await tapText(tester, 'Editar cadastro');
    expect(field('Preço em reais, se tiver'), findsNothing);
    await tapText(tester, 'Eu vendo este item');
    await tester.enterText(field('Preço em reais, se tiver'), '3');
    await expectAccessible(tester);
    await tapText(tester, 'Salvar');
    await tester.tap(find.byTooltip('Voltar').last);
    await tester.pumpAndSettle();
    expect(find.text('O que você só usa'), findsNothing);
    expect(find.textContaining('Produto, Insumo'), findsOneWidget);
    expect(find.text('R\$\u00A03,00'), findsOneWidget);
  });

  testWidgets('o estoque e as compras cabem com o texto no dobro do tamanho', (tester) async {
    final api = FakeApi({
      ...bakery,
      'GET companies/c1/purchase-orders': [
        {
          'id': 'o1',
          'number': 3,
          'status': 'OPEN',
          'supplier': {'id': 'p3', 'name': 'Atacado Fictício'},
          'notes': 'Entregar cedo.',
          'items': [
            {'productId': 'leite', 'name': 'Leite', 'unit': 'LITER', 'quantity': '12'},
          ],
          'createdAt': '2026-12-26T12:00:00.000Z',
        },
      ],
    });
    await open(tester, api, textScale: 2);
    await tester.tap(find.byTooltip(RegExp('^Avisos: ')));
    await tester.pumpAndSettle();
    await back(tester);
    await tapText(tester, 'Ver o que comprar');
    await tapText(tester, 'Conferir o pedido');
    await back(tester);
    await tapText(tester, 'Pedido 3, Atacado Fictício');
    await tapText(tester, 'A compra chegou');
    await tapText(tester, 'Ainda não paguei');
    await tapText(tester, 'Cartão de crédito');
    await back(tester);
    await back(tester);
    await back(tester);
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Produtos e estoque');
    await tapText(tester, 'Bolo');
    for (final form in [
      'Atualizar estoque',
      'Mudar ficha técnica',
      'Adicionar fornecedor',
      'Editar cadastro',
    ]) {
      await tapText(tester, form);
      await back(tester);
    }
    await tapText(tester, 'Registrar produção');
    await tester.enterText(field('Quanto você fez?'), '6');
    await tester.pumpAndSettle();
    await tapText(tester, 'Comprar o que falta');
    expect(find.textContaining('para fazer Bolo.'), findsOneWidget);
  });

  testWidgets('a venda parcelada vai para os valores em aberto, e a recusa tira da lista', (
    tester,
  ) async {
    final api = FakeApi({
      'POST companies/c1/quotes/q1/refusal': json({
        'message': 'Este orçamento já virou uma venda.',
      }, 409),
    });
    await open(tester, api);
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Orçamento 7');
    await tapText(tester, 'Cliente recusou');
    await tapText(tester, 'Recusou');
    expect(find.text('Este orçamento já virou uma venda.'), findsOneWidget);

    api.offline = true;
    await tapText(tester, 'Cliente aprovou');
    await tapText(tester, 'Ainda não');
    await tester.enterText(field('Número de parcelas'), '2');
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(DateField, 'Vencimento da primeira parcela'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('28').last);
    await tapText(tester, 'OK');
    await expectAccessible(tester);
    await tapText(tester, 'Registrar venda');
    expect(find.text('Orçamento 7'), findsNothing);
    await tapText(tester, 'Em aberto');
    await tester.scrollUntilVisible(find.text('Venda do orçamento 7 (1/2)'), 200);
    expect(find.text('Venda do orçamento 7 (2/2)'), findsOneWidget);
    expect(find.textContaining('R\$\u00A027,50'), findsNWidgets(2));
  });

  testWidgets('as telas cabem com o texto no dobro do tamanho', (tester) async {
    final api = FakeApi();
    await open(tester, api, textScale: 2);
    await tapText(tester, 'Vendas');
    await tapText(tester, 'Orçamento 7');
    await tapText(tester, 'Cliente aprovou');
    await tester.tap(find.byTooltip('Voltar').last);
    await tester.pumpAndSettle();
    await tapText(tester, 'Editar orçamento');
    await tester.tap(find.byTooltip('Voltar').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Voltar').last);
    await tester.pumpAndSettle();
    await tapText(tester, 'Resumo');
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
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    expect(find.text('Registrar entrada ou saída'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    final signedOut = FakeApi()..store.value = null;
    await open(tester, signedOut, textScale: 2);
    expect(find.widgetWithText(FilledButton, 'Entrar'), findsOneWidget);
  });

  testWidgets('registra um pagamento parcial e não paga duas vezes se a resposta se perde', (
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
    api.lost.add('POST $path');
    await confirm();
    expect(find.textContaining('Pagamento registrado.'), findsOneWidget);
    expect(keptOnDevice, findsOneWidget);
    // 415,90 − (102,00 − 2,50).
    await tester.pumpAndSettle();
    expect(find.text('R\$\u00A0316,40'), findsOneWidget);
    api.lost.clear();
    await reconnect(tester, api);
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
  });

  testWidgets('cadastra um valor a receber', (tester) async {
    final api = FakeApi({'POST companies/c1/financial-titles': json({}, 201)});
    await open(tester, api);
    await tester.tap(find.text('Em aberto').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Entrada'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Salvar'));
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Escolha a data.'), findsOneWidget);
    expect(api.sent('POST', 'companies/c1/financial-titles'), isEmpty);
    await expectAccessible(tester);

    await tester.enterText(field('Valor (R\$)'), '640,00');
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
    expect(find.text('Valor salvo em “Em aberto”.'), findsOneWidget);
    final body = jsonDecode(api.sent('POST', 'companies/c1/financial-titles').single.body);
    expect(body..remove('id'), {
      'categoryId': 'g1',
      'amount': '640.00',
      'description': 'Bolo de casamento',
      'dueDate': '${day(0).substring(0, 8)}28',
      'competenceDate': day(0),
      'contactId': null,
      'cardId': null,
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
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Entrada'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Valor (R\$)'), '640,00');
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
    final Map<String, dynamic> contact = jsonDecode(
      api.sent('POST', 'companies/c1/contacts').single.body,
    );
    final contactId = contact.remove('id');
    expect(contact, {
      'name': 'Bia Fictícia',
      'document': '529.982.247-25',
      'phone': '',
      'email': '',
      'minOrder': null,
      'freight': null,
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
    expect(find.text('Parcelas salvas em “Em aberto”.'), findsOneWidget);
    expect(jsonDecode(api.sent('POST', path).single.body)..remove('id'), {
      'categoryId': 'g1',
      'amount': '640.00',
      'description': 'Bolo de casamento',
      'dueDate': '${day(0).substring(0, 8)}28',
      'competenceDate': day(0),
      'contactId': contactId,
      'cardId': null,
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

  testWidgets('transfere entre contas diferentes, também sem internet', (tester) async {
    const path = 'companies/c1/financial-transfers';
    final api = FakeApi({
      'POST $path': json({}, 201),
      'GET companies/c1/financial-accounts': [
        {'id': 'a1', 'name': 'Banco', 'kind': 'CHECKING', 'openingDate': day(0), 'archived': false},
        {'id': 'a3', 'name': 'Caixa', 'kind': 'CASH', 'openingDate': day(0), 'archived': false},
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
    expect(keptOnDevice, findsOneWidget);
    await reconnect(tester, api);
    expect(jsonDecode(api.sent('POST', path).single.body)..remove('id'), {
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

  testWidgets('uma compra no cartão vai para a fatura certa', (tester) async {
    final api = FakeApi({'POST companies/c1/financial-titles': json({}, 201)});
    await open(tester, api);
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Valor (R\$)'), '100');
    await tester.enterText(field('Descrição'), 'Gasolina');
    await choose(tester, 'Categoria', 'Aluguel');
    await pick(tester, 'Cartão de crédito');
    await expectAccessible(tester);
    final card = CreditCard.fromJson({'id': 'k1', 'name': 'Azul', 'closingDay': 28, 'dueDay': 5});
    final [_, expected, next] = card.invoicesAround(todayInBrazil());
    expect(find.text(formatDate(expected)), findsOneWidget);
    await choose(tester, 'Fatura que vence em', formatDate(next));
    await tester.ensureVisible(find.text('Salvar'));
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('Compra salva na fatura.'), findsOneWidget);
    final body = jsonDecode(api.sent('POST', 'companies/c1/financial-titles').single.body);
    expect(body..remove('id'), {
      'categoryId': 'g2',
      'amount': '100',
      'description': 'Gasolina',
      'dueDate': next,
      'competenceDate': day(0),
      'contactId': null,
      'cardId': 'k1',
    });
  });

  testWidgets('uma conta fixa se repete, também sem internet', (tester) async {
    const path = 'companies/c1/recurring-titles';
    final api = FakeApi({'POST $path': json({}, 201)});
    await open(tester, api);
    api.offline = true;
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Valor (R\$)'), '99,90');
    await tester.enterText(field('Descrição'), 'Internet');
    await choose(tester, 'Categoria', 'Aluguel');
    await pick(tester, 'Ainda não paguei');
    await tester.ensureVisible(find.text('Repete todo mês'));
    await tester.tap(find.text('Repete todo mês'));
    await tester.pumpAndSettle();
    expect(field('Número de parcelas'), findsNothing);
    expect(find.text('Data da compra'), findsNothing);
    await expectAccessible(tester);
    await tester.ensureVisible(find.widgetWithText(DateField, 'Primeiro vencimento'));
    await tester.tap(find.widgetWithText(DateField, 'Primeiro vencimento'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('${todayInBrazil().day}').last);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Salvar'));
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Conta fixa salva. Cada mês aparece sozinho.'), findsOneWidget);
    await tester.tap(find.text('Em aberto').last);
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.text('Internet').first, 200);
    expect(find.text('Internet'), findsWidgets);

    await reconnect(tester, api);
    expect(jsonDecode(api.sent('POST', path).single.body)..remove('id'), {
      'categoryId': 'g2',
      'amount': '99.90',
      'description': 'Internet',
      'startDate': day(0),
      'contactId': null,
      'cardId': null,
    });
  });

  testWidgets('paga a fatura inteira e não paga duas vezes se a resposta se perde', (tester) async {
    const path = 'companies/c1/credit-cards/k1/invoice-payments';
    final api = FakeApi({'POST $path': json({}, 201)});
    await open(tester, api);
    await tester.tap(find.text('Em aberto').last);
    await tester.pumpAndSettle();
    expect(find.text('Gasolina'), findsNothing);
    await tester.ensureVisible(find.text('Fatura Azul'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Fatura Azul'));
    await tester.pumpAndSettle();
    expect(find.text('Gasolina'), findsOneWidget);
    expect(find.text('Pneu'), findsOneWidget);
    await expectAccessible(tester);
    Future<void> pay() async {
      await tester.ensureVisible(find.byType(FilledButton));
      await tester.tap(find.byType(FilledButton));
      await tester.pumpAndSettle();
    }

    expect(find.text('Pagar R\$\u00A0250,25'), findsOneWidget);
    api.lost.add('POST $path');
    await pay();
    expect(find.textContaining('Fatura paga.'), findsOneWidget);
    expect(keptOnDevice, findsOneWidget);
    expect(find.text('Fatura Azul'), findsNothing);
    api.lost.clear();
    await reconnect(tester, api);
    final [first, second] = api
        .sent('POST', path)
        .map((request) => jsonDecode(request.body) as Map<String, dynamic>)
        .toList();
    expect(second, first);
    expect(second..remove('id'), {
      'dueDate': day(41),
      'accountId': 'a1',
      'amount': '250.25',
      'paymentDate': day(0),
    });
  });

  testWidgets('abre sem internet, com os dados da última vez', (tester) async {
    final api = FakeApi();
    await open(tester, api);
    expect(find.textContaining('Dados de'), findsNothing);
    await tester.pumpWidget(const SizedBox());
    api
      ..restart()
      ..offline = true;
    await open(tester, api);
    expect(find.text('Olá, Marina Souza'), findsOneWidget);
    expect(find.text('R\$\u00A024.567,00'), findsOneWidget);
    expect(find.textContaining('Sem internet. Dados de'), findsOneWidget);
    await expectAccessible(tester);
    // Tenta sozinho, sem ninguém tocar em nada.
    api.offline = false;
    await tester.pump(const Duration(minutes: 1));
    await tester.pumpAndSettle();
    expect(find.textContaining('Sem internet'), findsNothing);
  });

  testWidgets('mostra o que não foi aceito, com o motivo, e deixa tentar de novo ou apagar', (
    tester,
  ) async {
    const path = 'POST companies/c1/financial-titles/t2/settlements';
    final api = FakeApi({
      path: json({'message': 'Não há mais valor em aberto.'}, 409),
    });
    await open(tester, api);
    api.offline = true;
    await tester.tap(find.text('Em aberto').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Fornecedor de chocolate'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Confirmar'));
    await tester.tap(find.text('Confirmar'));
    await tester.pumpAndSettle();
    expect(find.text('Fornecedor de chocolate'), findsNothing);

    // Enquanto isso, o valor foi pago no site.
    await reconnect(tester, api);
    await tester.tap(find.textContaining('Um registro não foi aceito'));
    await tester.pumpAndSettle();
    expect(find.text('Pagamento: Fornecedor de chocolate'), findsOneWidget);
    expect(find.text('Não há mais valor em aberto.'), findsOneWidget);
    await expectAccessible(tester);
    await tester.tap(find.text('Tentar de novo'));
    await tester.pumpAndSettle();
    expect(api.sent('POST', 'companies/c1/financial-titles/t2/settlements'), hasLength(2));
    await tester.tap(find.text('Apagar'));
    await tester.pumpAndSettle();
    expect(find.text('Apagar este registro?'), findsOneWidget);
    await tester.tap(find.text('Apagar').last);
    await tester.pumpAndSettle();
    expect(find.text('Tudo enviado'), findsOneWidget);
    await tester.tap(find.text('Voltar'));
    await tester.pumpAndSettle();
    expect(find.textContaining('não foi aceito'), findsNothing);
    // O que a API não aceitou não conta nos números.
    expect(find.text('Fornecedor de chocolate'), findsOneWidget);
  });

  testWidgets('uma recusa com internet aparece no formulário e não fica guardada', (tester) async {
    final api = FakeApi({
      'POST companies/c1/contacts': json({'message': 'CPF ou CNPJ inválido.'}, 400),
    });
    await open(tester, api);
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Novo cliente ou fornecedor'));
    await tester.tap(find.text('Novo cliente ou fornecedor'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Nome'), 'Bia Fictícia');
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    expect(find.text('CPF ou CNPJ inválido.'), findsOneWidget);
    expect(find.text('Novo cliente ou fornecedor'), findsOneWidget);
    expect(api.sync.unsent, isEmpty);
  });

  testWidgets('ao sair, avisa do que seria perdido', (tester) async {
    final api = FakeApi({
      'POST auth/sign-out': <String, Object?>{},
      'PUT companies/c1/mei-obligations/DAS/2026-11-01': json({}, 503),
    });
    await open(tester, api);
    await tester.tap(find.text('Obrigações'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('DAS de novembro de 2026'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Conta'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sair'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Um registro ainda não foi enviado'), findsOneWidget);
    await expectAccessible(tester);
    await tester.tap(find.text('Cancelar'));
    await tester.pumpAndSettle();
    expect(api.store.value, isNotNull);
    await tester.tap(find.text('Sair'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sair e apagar'));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(FilledButton, 'Entrar'), findsOneWidget);
    expect(api.device.content, isNot(contains('2026-11-01')));
    expect(api.device.content, isNot(contains('Marina')));
  });

  testWidgets('a lista do que não foi enviado cabe com o texto no dobro do tamanho', (
    tester,
  ) async {
    final api = FakeApi();
    await open(tester, api, textScale: 2);
    api.offline = true;
    await tester.tap(find.text('Registrar'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Valor (R\$)'), '1.234,56');
    await tester.enterText(field('Descrição'), 'Aluguel da loja');
    await choose(tester, 'Categoria', 'Aluguel');
    await tester.ensureVisible(find.text('Salvar'));
    await tester.tap(find.text('Salvar'));
    await tester.pumpAndSettle();
    // O aviso passageiro sai da frente.
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('esperando o envio'));
    await tester.pumpAndSettle();
    expect(find.text('Aluguel da loja'), findsOneWidget);
    // Nunca saiu do aparelho: ainda dá para apagar.
    expect(find.text('Apagar'), findsOneWidget);
    await expectAccessible(tester);
  });
}
