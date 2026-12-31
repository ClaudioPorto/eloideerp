import 'dart:convert';

import 'package:eloide_mobile/api/models.dart' show Json, Kind;
import 'package:eloide_mobile/app.dart';
import 'package:eloide_mobile/driver/driver_app.dart';
import 'package:eloide_mobile/format.dart';
import 'package:eloide_mobile/offline/sync_service.dart';
import 'package:eloide_mobile/setup/setup.dart';
import 'package:eloide_mobile/setup/setup_draft.dart';
import 'package:eloide_mobile/setup/setup_store.dart';
import 'package:eloide_mobile/vehicles.dart' show formatKm;
import 'package:eloide_mobile/widgets/form.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:intl/date_symbol_data_local.dart';
import 'package:material_ui/material_ui.dart';

import 'fakes.dart';

const _charges = {'thirteenth': '272.73', 'vacation': '363.64', 'das': '86.05', 'total': '722.42'};
const _driver = {
  'code': '4923002',
  'name': 'Serviço de transporte de passageiros',
  'features': ['VEHICLES', 'DRIVER_SHIFTS', 'STOCK'],
};
const _baker = {
  'code': '1091102',
  'name': 'Padaria',
  'features': ['STOCK'],
};

/// Motorista fictício, com tudo preenchido, como o app guarda no aparelho.
Json _filled([Json change = const {}]) => {
  'company': {
    'cnpj': '12ABC34501DE35',
    'legalName': 'MOTORISTA FICTICIO 52998224725',
    'tradeName': '',
    'meiSince': '2024-03-15',
  },
  'activities': [_driver],
  'pay': {
    'monthlyIncome': '3000.00',
    'daysPerMonth': 22,
    'payDay': 5,
    'owner': {
      'name': 'Motorista Fictício',
      'document': '52998224725',
      'phone': '',
      'specialty': 'Motorista',
    },
    'charges': _charges,
  },
  'vehicle': {
    'id': 'gol',
    'name': 'Gol',
    'plate': null,
    'odometer': 50000,
    'fuels': [
      {'fuel': 'GASOLINE', 'consumption': '10', 'fuelPrice': '6', 'productId': null},
    ],
  },
  'parts': [
    {
      ...{'id': 'oleo', 'name': 'Óleo', 'quantity': '1', 'unitCost': '200.00'},
      ...{'lifespanKm': 10000, 'productId': null},
    },
  ],
  'costs': {
    ...{'insurance': '2400.00', 'vehicleTax': '1200.00', 'licensing': null, 'otherYearly': null},
    ...{'purchasePrice': null, 'resalePrice': null, 'yearsOfUse': null},
    ...{'dailyKm': 150, 'includesSalary': false, 'extras': <Object>[]},
  },
  'accounts': [
    {
      ...{'id': 'caixa', 'name': 'Dinheiro', 'kind': 'CASH', 'openingBalance': '100.00'},
      'openingDate': '2026-12-31',
    },
  ],
  'categories': [
    {
      ...{'id': 'corridas', 'name': 'Corridas', 'kind': 'INCOME', 'parentId': null},
      'use': {'fromYear': 2026, 'activity': 'SERVICE'},
    },
    {'id': 'contas', 'name': 'Contas do mês', 'kind': 'EXPENSE', 'parentId': null},
  ],
  'bills': [_bill('Internet', '185.95')],
  ...change,
};

Json _bill(String description, String amount) => {
  ...{'id': description, 'description': description, 'amount': amount, 'categoryId': 'contas'},
  ...{'startDate': '2027-01-10', 'contactId': null, 'cardId': null},
};

/// API de quem ainda não tem empresa. Depois de cadastrada, ela aparece.
FakeApi _newcomer({bool driving = false, Map<String, Object?> overrides = const {}}) {
  final noOne = {
    ...{'name': 'Motorista Fictício', 'email': 'pessoa@example.com'},
    ...{'memberships': <Object>[], 'activeTenantId': null},
  };
  late final FakeApi api;
  api = FakeApi({
    'GET me': noOne,
    'POST companies/lookup': {
      ...{'cnpj': '12ABC34501DE35', 'legalName': 'MOTORISTA FICTICIO 52998224725'},
      ...{'tradeName': null, 'isMei': true, 'meiSince': '2024-03-15'},
      'activities': [_driver],
    },
    'GET cnaes': [_baker],
    'GET salary-charges': _charges,
    'POST companies': (Object _) {
      api.routes['GET me'] = {
        ...noOne,
        'memberships': [
          {'tenantId': 't1', 'role': 'OWNER'},
        ],
        'activeTenantId': 't1',
      };
      return [
        {'id': 'c1'},
      ];
    },
    'PUT companies/c1/activities': <Object>[],
    'PUT companies/c1/owner-pay': <String, Object>{},
    for (final path in [
      ...['vehicles', 'financial-accounts', 'credit-cards', 'financial-categories'],
      'recurring-titles',
    ])
      'POST companies/c1/$path': <String, Object>{},
    'GET companies/c1/driver-shifts': <Object>[],
    'GET companies/c1/driver-goal': json(null),
    ...overrides,
  });
  if (driving) {
    api.sync = SyncService(
      api: api.client,
      store: api.device,
      connected: api.connected.stream,
      driving: true,
    );
  }
  return api;
}

Json _body(http.Request request) => jsonDecode(request.body) as Json;

void main() {
  setUpAll(() => initializeDateFormatting('pt_BR'));

  group('rascunho', () {
    List<StepId> steps(Json change) => [
      for (final step in SetupDraft(_filled(change)).data.steps) step.id,
    ];

    test('segue as etapas do ramo, com a empresa em primeiro', () {
      expect(steps({}), StepId.values);
      expect(steps({'activities': <Object>[]}), isNot(contains(StepId.vehicle)));
      expect(
        steps({
          'activities': [_baker],
        }),
        isNot(contains(StepId.vehicle)),
      );
    });

    test('volta do aparelho igual', () {
      final json = _filled();
      final again = SetupDraft(jsonDecode(jsonEncode(SetupDraft(json).toJson()))).toJson();
      expect(again, {...json, 'cards': isEmpty, 'companyId': null, 'saved': isEmpty});
    });

    test('calcula o custo do km como o site e a API', () {
      final vehicle = SetupDraft(_filled()).data.vehicle!;
      expect(vehicle.variablePerKm, '0.62');
      // 3.600,00 por ano em 150 km × 22 dias × 12 meses.
      expect(vehicle.costPerKm, '0.710909');
      final costs = {..._filled()['costs'] as Json, 'includesSalary': true};
      // Com o salário e os encargos: 48.269,04 por ano.
      expect(SetupDraft(_filled({'costs': costs})).data.vehicle!.costPerKm, '1.838915');
    });

    test('a meta paga as contas, os custos do veículo, o salário e os encargos', () {
      final goal = SetupDraft(_filled()).data.goal!;
      expect(goal.monthlyTotal, '4208.37');
      expect(goal.dailyTarget, '191.29');
      expect(goal.dailyMinimum, '54.93');
      expect(goal.driving, {'kilometers': 150, 'cost': '93.00', 'revenue': '284.29'});
      expect(goal.revenuePerKm, '1.90');
      expect(goal.lines, [
        ('Contas fixas', '185.95'),
        ('Seguro do veículo, por mês', '200.00'),
        ('IPVA do veículo, por mês', '100.00'),
        ('Seu salário', '3000.00'),
        ('13º salário, por mês', '272.73'),
        ('Férias e um terço, por mês', '363.64'),
        ('DAS do MEI', '86.05'),
      ]);
      // O DAS que já é uma conta do mês não entra duas vezes.
      final withDas = SetupDraft(
        _filled({
          'bills': [_bill('DAS do MEI', '86.05')],
        }),
      ).data.goal!;
      expect(withDas.monthlyTotal, '4022.42');
      expect(withDas.lines.map((line) => line.$1), isNot(contains('DAS do MEI')));
    });

    test('a parcela do veículo é conta fixa, e entra inteira no custo do km', () {
      Json costs(Json change) => {
        ..._filled()['costs'] as Json,
        'extras': [
          {
            ...{'name': 'Financiamento', 'amount': '900.00', 'period': 'MONTH'},
            'bill': {
              'nextDueDate': '2027-01-10',
              'installments': {'total': 48, 'paid': 12},
            },
          },
        ],
        ...change,
      };
      final data = SetupDraft(_filled({'bills': <Object>[], 'costs': costs({})})).data;
      expect(data.goal!.lines.map((line) => line.$1), isNot(contains(contains('Financiamento'))));
      expect(data.goal!.lines.first, ('Contas fixas', '900.00'));
      // 3.600,00 + 10.800,00 por ano, em 39.600 km, mais 0,62.
      expect(data.vehicle!.costPerKm, '0.983636');
      // Enquanto há parcelas, a perda de 4.000,00 por ano não soma. Sem elas, são 7.600,00 por ano.
      final losing = costs({
        ...{'purchasePrice': '60000.00', 'resalePrice': '40000.00', 'yearsOfUse': 5},
      });
      String? perKm(Json costs) => SetupDraft(_filled({'costs': costs})).data.vehicle!.costPerKm;
      expect(perKm(losing), '0.983636');
      expect(perKm({...losing, 'extras': <Object>[]}), '0.811919');
    });

    test('diz quando a conta acaba e quanto falta', () {
      final due = DateTime(2027, 1, 31);
      expect(
        planText(due, '900.00', total: 48, paid: 12),
        'A próxima é a parcela 13 de 48, e a última vence em 31/12/2029. '
        'Falta pagar R\$\u00A032.400,00.',
      );
      expect(planText(due, '900.00'), contains('sem data para acabar'));
      expect(planText(due, '900.00', total: 12, paid: 12), isNull);
      expect(planText(null, '900.00'), isNull);
    });

    test('tirar uma categoria tira as contas dela', () {
      final draft = SetupDraft(_filled())..remove('contas');
      expect(draft.categories, hasLength(1));
      expect(draft.bills, isEmpty);
    });

    test('para no erro, diz a etapa e depois continua sem repetir', () async {
      final api = _newcomer()
        ..routes['POST companies/c1/vehicles/gol/parts'] = json({'message': 'recusado'}, 400);
      final setup = SetupApi(api.client);
      await api.client.restore();
      var kept = <String, Object?>{};
      SetupDraft draft() => SetupDraft(kept.isEmpty ? _filled() : kept);
      Future<void> save(SetupDraft draft, [List<String>? progress]) => draft.save(
        setup,
        keep: () async => kept = jsonDecode(jsonEncode(draft.toJson())),
        onProgress: (done, total) => progress?.add('$done/$total'),
      );
      await expectLater(
        save(draft()),
        throwsA(
          isA<SetupFailure>()
              .having((failure) => failure.step, 'step', StepId.parts)
              .having((failure) => failure.name, 'name', 'Óleo'),
        ),
      );
      expect(kept['companyId'], 'c1');
      expect(kept['saved'], ['gol']);

      api.routes['POST companies/c1/vehicles/gol/parts'] = <String, Object>{};
      api.routes['PATCH companies/c1/vehicles/gol'] = <String, Object>{};
      for (final id in ['corridas']) {
        api.routes['PUT companies/c1/gross-revenue/categories/$id'] = <String, Object>{};
      }
      api.requests.clear();
      final progress = <String>[];
      await save(draft(), progress);
      final sent = [
        for (final request in api.requests)
          '${request.method} ${request.url.path.replaceFirst('/api/v1/companies/c1/', '')}',
      ];
      expect(sent, [
        ...['PUT activities', 'PUT owner-pay', 'PATCH vehicles/gol', 'POST vehicles/gol/parts'],
        ...['PATCH vehicles/gol', 'POST financial-accounts', 'POST financial-categories'],
        ...['PUT gross-revenue/categories/corridas', 'POST financial-categories'],
        'POST recurring-titles',
      ]);
      expect(progress.last, '9/10');
      // O que só o app usa não vai para a API.
      expect(_body(api.sent('PUT', 'companies/c1/owner-pay').first), isNot(contains('charges')));
      expect(
        _body(api.sent('POST', 'companies/c1/financial-categories').first),
        isNot(contains('use')),
      );
    });
  });

  test('as regras de nomes, datas e sugestões são as do site', () {
    expect(ownerFromLegalName('52.998.224 MARIA DA SILVA'), (name: 'Maria da Silva', document: ''));
    expect(ownerFromLegalName('JOÃO DOS TESTES 52998224725'), (
      name: 'João dos Testes',
      document: '52998224725',
    ));
    expect(nextDueDate(DateTime(2026, 12, 31), 5), DateTime(2027, 1, 5));
    expect(nextDueDate(DateTime(2027, 2, 10), 31), DateTime(2027, 2, 28));
    expect(listNames(['a', 'b', 'c']), 'a, b e c');
    final data = SetupDraft(_filled({'categories': <Object>[], 'bills': <Object>[]})).data;
    expect(suggestedCategories(data).first, (
      name: 'Corridas',
      kind: Kind.income,
      activity: 'SERVICE',
    ));
    expect(suggestedBills(data).map((bill) => bill.name), [
      ...['Celular e internet', 'Aluguel', 'Aluguel do veículo'],
    ]);
  });

  Future<void> open(
    WidgetTester tester,
    FakeApi api, {
    bool driving = false,
    double textScale = 1,
  }) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = textScale;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await api.lock.restore();
    await api.client.restore();
    await tester.pumpWidget(
      driving
          ? driverApp(api.client, api.sync, api.lock)
          : EloideApp(api: api.client, sync: api.sync, lock: api.lock),
    );
    await tester.pumpAndSettle();
  }

  Finder button(String label) => find.ancestor(
    of: find.text(label),
    matching: find.byWidgetPredicate((widget) => widget is ButtonStyleButton),
  );

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  Finder field(String label) => find.widgetWithText(TextField, label);

  Future<void> type(WidgetTester tester, String label, String text, [int index = 0]) async {
    await tester.ensureVisible(field(label).at(index));
    await tester.enterText(field(label).at(index), text);
    await tester.pumpAndSettle();
  }

  Future<void> expectAccessible(WidgetTester tester) async {
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    await expectLater(tester, meetsGuideline(textContrastGuideline));
  }

  void expectStep(String title, String position) {
    expect(find.text(title), findsOneWidget);
    expect(find.text(position), findsOneWidget);
  }

  /// Aceita o que o guia salvar por `id`, que o app cria na hora.
  void acceptChanges(FakeApi api) {
    final vehicle = api.sync.setup!['vehicle'] as Json;
    final path = 'companies/c1/vehicles/${vehicle['id']}';
    api.routes['POST $path/parts'] = <String, Object>{};
    api.routes['PATCH $path'] = <String, Object>{};
    for (final category in (api.sync.setup!['categories'] as List).cast<Json>()) {
      api.routes['PUT companies/c1/gross-revenue/categories/${category['id']}'] =
          <String, Object>{};
    }
  }

  for (final driving in [false, true]) {
    testWidgets('${driving ? 'oMotora' : 'EloideERP'}: preenche tudo, confere e só então salva', (
      tester,
    ) async {
      final api = _newcomer(driving: driving);
      await open(tester, api, driving: driving);
      expect(find.text('Cadastre sua empresa'), findsOneWidget);
      await expectAccessible(tester);
      await tap(tester, button('Começar'));
      expectStep('Cadastre sua empresa', 'Etapa 1');
      await type(tester, 'CNPJ', '12.ABC.345/01DE-35');
      await tap(tester, button('Continuar'));
      expect(find.text('CNPJ 12.ABC.345/01DE-35'), findsOneWidget);
      expect(find.text('Achamos a empresa. Confira e corrija o que precisar.'), findsOneWidget);
      await expectAccessible(tester);
      await tap(tester, button('Continuar'));

      expectStep('O que a sua empresa faz?', 'Etapa 2 de 10');
      expect(find.text('CNAE 4923-0/02, principal'), findsOneWidget);
      await tap(tester, button('Continuar'));

      expectStep('Quanto você quer ganhar?', 'Etapa 3 de 10');
      expect(find.text('Motorista Ficticio'), findsOneWidget);
      expect(find.text('529.982.247-25'), findsOneWidget);
      await tap(tester, button('Continuar'));
      expect(find.textContaining('Informe o seu salário em reais'), findsOneWidget);
      await type(tester, 'Seu salário por mês (R\$)', '3.000,00');
      await type(tester, 'Quantos dias trabalha por mês', '22');
      expect(find.text('R\$\u00A0363,64'), findsOneWidget);
      await tap(tester, button('Continuar'));

      expectStep('Qual é o seu veículo?', 'Etapa 4 de 10');
      await type(tester, 'Nome do veículo', 'Gol');
      await type(tester, 'Km do painel hoje', '50.000');
      await tap(tester, find.widgetWithText(CheckboxListTile, 'Etanol'));
      expect(find.text('Qual você mais usa?'), findsOneWidget);
      await tap(tester, button('Continuar'));

      expectStep('Quanto ele gasta de combustível?', 'Etapa 5 de 10');
      await type(tester, 'Quantos km faz por litro', '10');
      await type(tester, 'Preço do litro em reais', '6');
      await tap(tester, button('Continuar'));

      expectStep('O que se gasta com os km?', 'Etapa 6 de 10');
      expect(find.text('R\$\u00A00,60'), findsNWidgets(2));
      await tap(tester, button('Continuar'));
      expect(find.textContaining('Preencha o preço de pelo menos um item'), findsOneWidget);
      await type(tester, 'Quanto custa (R\$)', '200');
      await tap(tester, button('Continuar'));

      expectStep('Quanto ele custa por ano?', 'Etapa 7 de 10');
      await type(tester, 'Seguro, por ano (R\$)', '2.400');
      await type(tester, 'IPVA, por ano (R\$)', '1.200');
      await type(tester, 'Quantos km roda por dia de trabalho', '150');
      expect(find.text('Em 22 dias por mês, são ${formatKm(39600)} por ano.'), findsOneWidget);
      await tap(tester, button('Continuar'));

      expectStep('Onde fica o dinheiro da empresa?', 'Etapa 8 de 10');
      await type(tester, 'Quanto tem (R\$)', '100');
      await tap(tester, button('Continuar'));

      expectStep('De onde vem e para onde vai o dinheiro?', 'Etapa 9 de 10');
      await expectAccessible(tester);
      await tap(tester, find.widgetWithText(CheckboxListTile, 'Outras despesas'));
      await tap(tester, button('Continuar'));

      expectStep('O que você paga todo mês?', 'Etapa 10 de 10');
      await type(tester, 'Valor por mês (R\$)', '185,95');
      await tap(tester, button('Continuar'));
      expect(find.textContaining('informe o dia do vencimento, de 1 a 31'), findsOneWidget);
      await type(tester, 'Vence no dia', '10');
      await tap(tester, button('Continuar'));

      // Nada foi salvo até aqui, e fechar o app não perde o que foi preenchido.
      expect(find.text('Confira e salve'), findsOneWidget);
      expect(api.requests.where((request) => request.method != 'GET'), hasLength(1));
      api.restart();
      if (driving) {
        api.sync = SyncService(
          api: api.client,
          store: api.device,
          connected: api.connected.stream,
          driving: true,
        );
      }
      await tester.pumpWidget(const SizedBox());
      await open(tester, api, driving: driving);
      expect(find.text('Continue o cadastro da empresa'), findsOneWidget);
      await tap(tester, button('Continuar'));
      expect(find.text('Confira e salve'), findsOneWidget);
      expect(find.text('R\$\u00A04.208,37'), findsOneWidget);
      expect(find.text('R\$\u00A0191,29'), findsOneWidget);
      expect(find.text('R\$\u00A0284,29'), findsOneWidget);
      await expectAccessible(tester);

      acceptChanges(api);
      await tap(tester, button('Salvar e começar a usar'));
      expect(find.text('Empresa cadastrada. Já dá para usar o app.'), findsOneWidget);
      expect(find.text('Confira e salve'), findsNothing);
      expect(api.sync.setup, isNull);
      expect(api.device.content, isNot(contains('52998224725')));
      final categories = api.sent('POST', 'companies/c1/financial-categories').map(_body);
      expect(categories.map((item) => item['name']), [
        ...['Corridas', 'Combustível', 'Manutenção do veículo', 'Seguro e impostos do veículo'],
        ...['Impostos e taxas', 'Contas do mês'],
      ]);
      expect(_body(api.sent('POST', 'companies/c1/recurring-titles').single), {
        'id': isA<String>(),
        'description': 'Celular e internet',
        'amount': '185.95',
        'startDate': toApiDate(nextDueDate(todayInBrazil(), 10)),
        'categoryId': categories.last['id'],
        'contactId': null,
        'cardId': null,
      });
    });
  }

  testWidgets('sem a consulta de CNPJ, a pessoa preenche e escolhe a atividade', (tester) async {
    final api = _newcomer(
      overrides: {
        'POST companies/lookup': json({'message': 'CNPJ não encontrado na consulta.'}, 404),
      },
    );
    await open(tester, api);
    await tap(tester, button('Começar'));
    await type(tester, 'CNPJ', '12ABC34501DE35');
    await tap(tester, button('Continuar'));
    expect(find.text('CNPJ não encontrado na consulta.'), findsOneWidget);
    await type(tester, 'Nome empresarial', 'Padaria Fictícia');
    await tap(tester, button('Continuar'));
    expect(find.textContaining('Informe desde quando é MEI'), findsOneWidget);
    await tap(tester, find.widgetWithText(DateField, 'MEI desde'));
    await tester.tap(find.text('1').first);
    await tap(tester, find.text('OK'));
    await tap(tester, button('Continuar'));
    expect(find.textContaining('Nenhuma atividade ainda'), findsOneWidget);
    await type(tester, 'Incluir uma atividade', 'padaria');
    await tap(tester, button('Procurar'));
    await tap(tester, find.text('Padaria'));
    // Uma padaria não tem as etapas do veículo.
    expect(find.text('Etapa 2 de 6'), findsOneWidget);
    await tap(tester, button('Continuar'));
    await tap(tester, button('Não sei agora'));
    expectStep('Onde fica o dinheiro da empresa?', 'Etapa 4 de 6');
    // O voltar do celular vai para a etapa anterior, sem sair do cadastro.
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expectStep('Quanto você quer ganhar?', 'Etapa 3 de 6');
    await tap(tester, find.byTooltip('Começar de novo'));
    await tap(tester, button('Apagar o que preenchi'));
    expect(find.text('Etapa 1'), findsOneWidget);
    expect(api.sync.setup, isNull);
  });

  testWidgets('o financiamento pede as parcelas e volta preenchido', (tester) async {
    final api = _newcomer();
    await open(tester, api);
    await api.sync.keepSetup(_filled());
    await tester.pumpAndSettle();
    await tap(tester, button('Continuar'));
    await tap(tester, find.widgetWithText(ListTile, 'Custos do ano'));
    await tap(tester, button('Adicionar conta'));
    await type(tester, 'Valor da parcela (R\$)', '900');
    await tap(tester, button('Continuar'));
    expect(find.text('Informe o próximo vencimento de “Financiamento”.'), findsOneWidget);
    final date = find.widgetWithText(DateField, 'Vencimento da próxima parcela');
    await type(tester, 'Total de parcelas', '48');
    await type(tester, 'Parcelas já pagas', '48');
    await tap(tester, date);
    await tester.tap(find.text('15').last);
    await tap(tester, find.text('OK'));
    await tap(tester, button('Continuar'));
    expect(find.textContaining('precisam ser menos que o total'), findsOneWidget);
    await type(tester, 'Parcelas já pagas', '12');
    expect(find.textContaining('A próxima é a parcela 13 de 48'), findsOneWidget);
    await tap(tester, button('Continuar'));
    final extra = ((api.sync.setup!['costs'] as Json)['extras'] as List).single as Json;
    final today = todayInBrazil();
    expect(extra, {
      ...{'name': 'Financiamento', 'amount': '900', 'period': 'MONTH'},
      'bill': {
        'nextDueDate': toApiDate(DateTime(today.year, today.month, 15)),
        'installments': {'total': 48, 'paid': 12},
      },
    });
    await tap(tester, button('Voltar para Custos do ano'));
    expect(find.textContaining('A próxima é a parcela 13 de 48'), findsOneWidget);
  });

  testWidgets('se algo falha ao salvar, mostra onde corrigir e continua daí', (tester) async {
    final api = _newcomer();
    await open(tester, api);
    await api.sync.keepSetup(_filled());
    await tester.pumpAndSettle();
    await tap(tester, button('Continuar'));
    acceptChanges(api);
    api.routes['POST companies/c1/financial-accounts'] = json({'message': 'Saldo inválido.'}, 400);
    await tap(tester, button('Salvar e começar a usar'));
    expect(find.text('Dinheiro: Saldo inválido.'), findsOneWidget);
    expect(button('Corrigir em Onde fica o dinheiro'), findsOneWidget);
    await tap(tester, find.byTooltip('Continuar depois'));
    expect(find.text('Falta salvar uma parte do cadastro'), findsOneWidget);
    await tap(tester, button('Continuar'));
    api.routes['POST companies/c1/financial-accounts'] = <String, Object>{};
    await tap(tester, button('Salvar e começar a usar'));
    expect(api.sync.setup, isNull);
    expect(api.sent('POST', 'companies'), hasLength(1));
    expect(api.sent('POST', 'companies/c1/vehicles'), hasLength(1));
  });

  testWidgets('quem já tem empresa completa o que falta, e cada etapa é salva na hora', (
    tester,
  ) async {
    final company = {
      'id': 'c1',
      'legalName': 'Fictícia',
      'activities': [_baker],
      'features': [
        {'feature': 'VEHICLES', 'enabled': false, 'suggested': false},
      ],
      'establishments': <Object>[],
    };
    final api = FakeApi({
      'GET companies': [company],
      'GET companies/c1/recurring-titles': <Object>[],
      'GET companies/c1/driver-goal': json(null),
      'GET companies/c1/owner-pay': {
        'isMei': true,
        'owner': {'name': 'Marina', 'document': '52998224725', 'phone': null, 'specialty': 'Doces'},
        'payDay': 5,
        'salaryTitle': null,
      },
      'GET companies/c1/financial-accounts': <Object>[],
    });
    api.routes['POST companies/c1/financial-accounts'] = (Object _) {
      final account = _body(api.requests.last);
      api.routes['GET companies/c1/financial-accounts'] = [
        {...account, 'archived': false},
      ];
      return account;
    };
    await open(tester, api, textScale: 2);
    await tap(tester, find.text('Complete o cadastro: o caixa ou o banco.'));
    expectStep('Onde fica o dinheiro da empresa?', 'Etapa 3 de 5');
    await type(tester, 'Quanto tem (R\$)', '50');
    await tap(tester, button('Salvar e continuar'));
    expect(api.sent('POST', 'companies/c1/financial-accounts'), hasLength(1));
    expectStep('De onde vem e para onde vai o dinheiro?', 'Etapa 4 de 5');
    await tap(tester, find.byTooltip('Continuar depois'));
    expect(find.textContaining('Complete o cadastro'), findsNothing);
  });

  testWidgets('cria a conta pelo app', (tester) async {
    final api = _newcomer(
      overrides: {
        'POST auth/sign-up/email': json({'code': 'PASSWORD_TOO_SHORT'}, 400),
      },
    );
    api.store.value = null;
    await open(tester, api, driving: true);
    await tap(tester, button('Criar conta'));
    await expectAccessible(tester);
    await type(tester, 'Nome', 'Motorista Fictício');
    await type(tester, 'E-mail', ' pessoa@example.com');
    await type(tester, 'Senha', 'curta');
    await tap(tester, button('Criar conta'));
    expect(find.text('A senha precisa ter pelo menos 10 caracteres.'), findsOneWidget);
    api.routes['POST auth/sign-up/email'] = <String, Object>{};
    await type(tester, 'Senha', 'senha-de-teste');
    await tap(tester, button('Criar conta'));
    expect(_body(api.requests.last), {
      ...{'name': 'Motorista Fictício', 'email': 'pessoa@example.com'},
      'password': 'senha-de-teste',
    });
    expect(find.text('Confirme seu e-mail'), findsOneWidget);
    await tap(tester, button('Entrar'));
    expect(find.text('pessoa@example.com'), findsOneWidget);
  });
}
