import 'dart:convert';

import 'package:eloide_mobile/driver/driver_app.dart';
import 'package:eloide_mobile/driver/shift.dart';
import 'package:eloide_mobile/offline/sync_service.dart';
import 'package:eloide_mobile/theme.dart' show Brand;
import 'package:eloide_mobile/vehicles.dart' show Fuel, VehicleFuel;
import 'package:eloide_mobile/widgets/cards.dart' show Amount;
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:material_ui/material_ui.dart';

import 'fakes.dart';

const _shifts = 'companies/c1/driver-shifts';

Map<String, Object?> _shift({String id = 's1', required DateTime startedAt, bool closed = false}) =>
    {
      'id': id,
      'status': closed ? 'CLOSED' : 'OPEN',
      'vehicle': {'id': 'gol', 'name': 'Gol'},
      'startedAt': startedAt.toUtc().toIso8601String(),
      'endedAt': closed ? startedAt.add(const Duration(hours: 1)).toUtc().toIso8601String() : null,
      'startOdometer': 50000,
      'endOdometer': closed ? 50030 : null,
      'trips': [
        {
          'id': 'r1',
          'occurredAt': startedAt.add(const Duration(minutes: 5)).toUtc().toIso8601String(),
          'amount': '32.00',
          'kilometers': '12',
          'endOdometer': 50012,
          'cost': '11.66',
          'profit': '20.34',
        },
      ],
      'revenue': '32.00',
      'kilometers': closed ? '30' : '12',
      'emptyKilometers': closed ? '18' : null,
      'cost': closed ? '29.16' : '11.66',
      'profit': closed ? '2.84' : '20.34',
      'leftover': closed ? '11.84' : '23.94',
    };

FakeApi _api([Map<String, Object?> overrides = const {}]) {
  final api = FakeApi({
    ...garage,
    'GET $_shifts': <Object>[],
    'GET companies/c1/driver-goal': {
      'monthlyIncome': '4000.00',
      'daysPerMonth': 24,
      'monthlyBills': '480.00',
      'dailyMinimum': '20.00',
      'dailyTarget': '186.67',
    },
    ...overrides,
  });
  return api
    ..sync = SyncService(
      api: api.client,
      store: api.device,
      connected: api.connected.stream,
      driving: true,
    );
}

void main() {
  setUpAll(() => initializeDateFormatting('pt_BR'));

  Future<void> open(WidgetTester tester, FakeApi api, {double textScale = 1}) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = textScale;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await api.lock.restore();
    await api.client.restore();
    await tester.pumpWidget(driverApp(api.client, api.sync, api.lock));
    await tester.pumpAndSettle();
  }

  Future<void> expectAccessible(WidgetTester tester) async {
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    await expectLater(tester, meetsGuideline(textContrastGuideline));
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  /// A lista só monta o que está perto da tela.
  Future<void> reveal(WidgetTester tester, Finder finder, {bool up = false}) =>
      tester.scrollUntilVisible(finder, up ? -200 : 200, scrollable: find.byType(Scrollable).first);

  Finder button(String label) => find.ancestor(
    of: find.text(label),
    matching: find.byWidgetPredicate((widget) => widget is ButtonStyleButton),
  );

  testWidgets('faz um turno inteiro sem internet e envia tudo na ordem', (tester) async {
    final api = _api();
    await open(tester, api);
    expect(find.text('oMotora'), findsOneWidget);
    expect(find.textContaining('Faltam R\$\u00A020,00 para as contas do dia'), findsOneWidget);
    await expectAccessible(tester);
    // O que o app não mostra também não é pedido.
    expect(api.sent('GET', 'companies/c1/quotes'), isEmpty);
    expect(api.sent('GET', 'companies/c1/mei-obligations'), isEmpty);

    api.offline = true;
    await tap(tester, button('Abrir turno'));
    await tester.enterText(field('Km do painel agora'), '49.999');
    await tap(tester, button('Abrir turno').last);
    expect(find.text('O painel já marcava 50.000\u00A0km.'), findsOneWidget);
    await expectAccessible(tester);
    await tester.enterText(field('Km do painel agora'), '50.010');
    await tap(tester, button('Abrir turno').last);
    expect(find.text('Turno aberto'), findsOneWidget);

    await tap(tester, find.byType(FloatingActionButton));
    // Começa sempre de onde o painel parou.
    expect(find.text('Km no começo'), findsOneWidget);
    expect(find.text('50.010\u00A0km'), findsOneWidget);
    expect(find.byType(TextFormField), findsNWidgets(2));
    await tester.enterText(field('Km no fim'), '50.010');
    await tap(tester, button('Registrar corrida'));
    expect(find.text('Precisa ser maior que o km do começo.'), findsOneWidget);
    expect(find.textContaining('por exemplo 32,50'), findsOneWidget);
    await expectAccessible(tester);
    await tester.enterText(field('Quanto você recebe (R\$)'), '32');
    await tester.enterText(field('Km no fim'), '50.023');
    await tap(tester, button('Registrar corrida'));
    // 13 km × 0,972 = 12,636.
    expect(find.text('R\$\u00A019,36'), findsOneWidget);
    // Sem o seguro e o IPVA, 13 × 0,672 = 8,74: já estão nas contas.
    await reveal(tester, find.textContaining('As contas do dia estão pagas.'));
    await expectAccessible(tester);

    await reveal(tester, button('Fechar turno'), up: true);
    await tap(tester, button('Fechar turno'));
    await tester.enterText(field('Km do painel agora'), '50.030');
    expect(find.textContaining('Você fez R\$\u00A032,00'), findsOneWidget);
    await expectAccessible(tester);
    await tap(tester, button('Fechar turno').last);
    await reveal(tester, find.text('Nenhum turno aberto'), up: true);
    await reveal(tester, find.textContaining('Lucro de'));
    await tap(tester, find.textContaining('Lucro de'));
    expect(find.text('7\u00A0km'), findsOneWidget);
    // 32,00 − 20 × 0,972.
    expect(find.text('R\$\u00A012,56'), findsOneWidget);

    api.routes.addAll({
      'POST $_shifts': json({}, 201),
      for (final operation in api.sync.unsent) 'POST ${operation.path}': json({}, 201),
    });
    final paths = [for (final operation in api.sync.unsent) operation.path];
    expect(paths, hasLength(3));
    api
      ..offline = false
      ..connected.add(null);
    await tester.pumpAndSettle();
    final posts = api.requests.where(
      (request) => request.method == 'POST' && paths.any(request.url.path.endsWith),
    );
    final sent = posts.toList().reversed.take(3).toList().reversed.toList();
    expect(sent.map((request) => request.url.path.replaceFirst('/api/v1/', '')), paths);
    expect(jsonDecode(sent[1].body), containsPair('kilometers', '13'));
    expect(jsonDecode(sent[1].body), containsPair('endOdometer', 50023));
    expect(jsonDecode(sent[2].body)['income'], {
      'id': jsonDecode(sent[2].body)['id'],
      'categoryId': 'g1',
      'saleDate': day(0),
      'payment': {'when': 'NOW', 'accountId': 'a1'},
    });
    expect(api.sync.unsent, isEmpty);
  });

  testWidgets('escolhe o combustível do turno e o de cada corrida, e o custo é o de cada um', (
    tester,
  ) async {
    final fuels = [
      {
        ...fuel('GASOLINE', consumption: '10', price: '6', costPerKm: '0.6', saving: '0'),
        ...{'vehicleCostPerKm': '0.9', 'vehicleVariableCostPerKm': '0.7'},
      },
      {
        ...fuel(
          'GAS',
          consumption: '12',
          price: '4.8',
          costPerKm: '0.4',
          saving: '0.2',
          isCheapest: true,
        ),
        ...{'vehicleCostPerKm': '0.7', 'vehicleVariableCostPerKm': '0.5'},
      },
    ];
    final api = _api({
      'GET companies/c1/vehicles': [vehicle('gol', 'Gol', isMain: true, fuels: fuels)],
      // O último turno foi com gás.
      'GET $_shifts': [
        {
          ..._shift(startedAt: DateTime.now().subtract(const Duration(days: 1)), closed: true),
          'fuel': 'GAS',
        },
      ],
    });
    await open(tester, api);
    api.offline = true;
    await tap(tester, button('Abrir turno'));
    expect(find.text('O mais barato: R\$\u00A00,40 de combustível por km'), findsOneWidget);
    await expectAccessible(tester);
    await tester.enterText(field('Km do painel agora'), '50.010');
    await tap(tester, button('Abrir turno').last);
    expect(find.text('Gás (GNV)'), findsOneWidget);
    await tap(tester, find.byType(FloatingActionButton));
    await tester.enterText(field('Quanto você recebe (R\$)'), '32');
    await tester.enterText(field('Km no fim'), '50.020');
    await tap(tester, button('Registrar corrida'));
    // 10 km × 0,70.
    expect(find.text('R\$\u00A025,00'), findsOneWidget);

    // O gás acabou, e a gasolina custa mais do que esta corrida paga: 5,00 − 10 × 0,90.
    await tap(tester, find.byType(FloatingActionButton));
    await tester.enterText(field('Km no fim'), '50.030');
    await tester.enterText(field('Quanto você recebe (R\$)'), '5');
    await tap(tester, find.text('Gasolina'));
    await expectAccessible(tester);
    await tap(tester, button('Registrar corrida'));
    await reveal(tester, button('Ver as 2 corridas'));
    await tap(tester, button('Ver as 2 corridas'));
    expect(find.text('Gás (GNV), Gasolina'), findsOneWidget);
    // 37,00 − 7,00 − 9,00.
    expect(find.text('R\$\u00A021,00'), findsOneWidget);
    expect(find.textContaining('Lucro de R\$\u00A025,00. Gás (GNV)'), findsOneWidget);
    expect(find.textContaining('R\$\u00A03,20 por km', findRichText: true), findsOneWidget);
    expect(find.textContaining('R\$\u00A00,50 por km', findRichText: true), findsOneWidget);
    Color? colorOf(String text) => tester.widget<Text>(find.textContaining(text)).style?.color;
    expect(colorOf('Prejuízo de R\$\u00A04,00. Gasolina'), Brand.acao);
    expect(colorOf('Lucro de'), isNull);
    await expectAccessible(tester);

    // A próxima volta ao padrão do turno.
    await reveal(tester, button('Nova corrida'), up: true);
    await tap(tester, button('Nova corrida'));
    final radios = tester.widget<RadioGroup<VehicleFuel>>(find.byType(RadioGroup<VehicleFuel>));
    expect(radios.groupValue?.fuel, Fuel.gas);
    tester.state<NavigatorState>(find.byType(Navigator).last).pop();
    await tester.pumpAndSettle();

    await tap(tester, button('Fechar turno'));
    await tester.enterText(field('Km do painel agora'), '50.040');
    await tap(tester, button('Fechar turno').last);
    final shift = api.sync.workspace!.shifts.first;
    // Os 10 km sem passageiro são com o padrão: 21,00 − 7,00 e 37,00 − 5,00 − 7,00 − 5,00.
    expect((shift.fuel, shift.profit, shift.leftover), (Fuel.gas, '14.00', '20.00'));
    final sent = [for (final operation in api.sync.unsent) operation.body['fuel']];
    expect(sent, ['GAS', 'GAS', 'GASOLINE', null]);
  });

  testWidgets('avisa da troca e registra sem internet, também durante o turno', (tester) async {
    final api = _api({
      'GET $_shifts': [_shift(startedAt: DateTime.now().subtract(const Duration(hours: 1)))],
    });
    await open(tester, api);
    api.offline = true;
    await reveal(tester, button('Abastecimento ou troca'));
    expect(find.textContaining('Faltam 500\u00A0km'), findsOneWidget);
    await expectAccessible(tester);
    await tap(tester, find.text('Troca de óleo, Gol'));
    await tester.enterText(field('Km do painel'), '50.020');
    await tap(tester, find.text('Registrar o valor no Financeiro'));
    await tap(tester, button('Salvar'));
    expect(find.text('Troca de óleo, Gol'), findsNothing);

    await tap(tester, button('Abastecimento ou troca'));
    await tester.enterText(field('Km do painel'), '50.025');
    await tester.enterText(field('Quantos litros?'), '10');
    await tester.enterText(field('Valor pago (R\$)'), '60');
    await tap(tester, find.text('Registrar o valor no Financeiro'));
    await tap(tester, button('Salvar'));
    final logs = [for (final operation in api.sync.unsent) operation.body];
    expect(logs.map((log) => log['kind']), ['REPLACEMENT', 'REFUEL']);
    expect(logs.first['partId'], 'oleo');

    // O painel já passou do km da última corrida.
    await reveal(tester, button('Fechar turno'), up: true);
    await tap(tester, button('Fechar turno'));
    await tester.enterText(field('Km do painel agora'), '50.024');
    await tap(tester, button('Fechar turno').last);
    expect(find.text('O painel já marcava 50.025\u00A0km.'), findsOneWidget);
  });

  testWidgets('uma corrida recusada segura o fechamento', (tester) async {
    final start = DateTime.now().subtract(const Duration(minutes: 10));
    final api = _api({
      'GET $_shifts': [_shift(startedAt: start)],
    });
    await open(tester, api);
    api.offline = true;
    final workspace = api.sync.workspace!;
    final shift = workspace.shifts.single;
    await workspace.addTrip(
      shift,
      id: 'r2',
      occurredAt: DateTime.now(),
      amount: '10.00',
      endOdometer: 50015,
    );
    await workspace.closeShift(
      shift,
      id: 'f1',
      endedAt: DateTime.now(),
      odometer: 50020,
      income: (categoryId: 'g1', accountId: 'a1', dueDate: null),
    );
    api.routes['POST $_shifts/s1/trips'] = json({'message': 'Confira o km.'}, 400);
    api.routes['POST $_shifts/s1/closing'] = json({});
    api.offline = false;
    await api.sync.sync();
    expect(api.sent('POST', '$_shifts/s1/closing'), isEmpty);
    expect(api.sync.unsent, hasLength(2));
    await api.sync.discard(api.sync.unsent.first);
    expect(api.sent('POST', '$_shifts/s1/closing'), hasLength(1));
    await tester.pumpAndSettle();
  });

  testWidgets('avisa do turno esquecido e desfaz uma corrida', (tester) async {
    final api = _api({
      'GET $_shifts': [_shift(startedAt: DateTime.now().subtract(const Duration(days: 2)))],
      'POST $_shifts/s1/trips/r1/cancellation': json({}),
    });
    await open(tester, api);
    expect(find.text('Esqueceu de fechar o turno?'), findsOneWidget);
    await expectAccessible(tester);
    await tap(tester, button('Ver a corrida'));
    expect(find.text('Cancelar turno'), findsNothing);
    await expectAccessible(tester);
    await tap(tester, find.textContaining('Lucro de'));
    await tap(tester, find.text('Desfazer'));
    expect(find.textContaining('Corrida desfeita.'), findsOneWidget);
    expect(api.sent('POST', '$_shifts/s1/trips/r1/cancellation'), hasLength(1));
  });

  testWidgets('reabre um turno fechado', (tester) async {
    final start = DateTime.now().subtract(const Duration(hours: 2));
    final api = _api({
      'GET $_shifts': [_shift(startedAt: start, closed: true)],
    });
    await open(tester, api);
    api.offline = true;
    await reveal(tester, find.textContaining('Lucro de'));
    await tap(tester, find.textContaining('Lucro de'));
    await tap(tester, button('Reabrir para corrigir'));
    expect(find.textContaining('estornada no Financeiro'), findsOneWidget);
    await tap(tester, find.text('Reabrir'));
    expect(find.text('Turno aberto'), findsOneWidget);
    expect(find.text('Sem passageiro'), findsNothing);
  });

  testWidgets('define a meta sem internet, já com o 13º e as férias', (tester) async {
    final api = _api({
      'GET companies/c1/driver-goal': {
        'monthlyIncome': null,
        'daysPerMonth': null,
        'monthlyBills': '1000.00',
        'fixedBills': '1000.00',
        'dailyMinimum': null,
        'dailyTarget': null,
        'driving': {'kilometers': 100, 'cost': '60.00', 'revenue': '60.00'},
      },
    });
    await open(tester, api);
    api.offline = true;
    await tap(tester, button('Definir meta'));
    await tester.enterText(field('Quanto quer ganhar por mês (R\$)'), '4.000');
    await tester.enterText(field('Quantos dias trabalha por mês'), '0');
    await tap(tester, button('Salvar'));
    expect(find.text('Informe de 1 a 31 dias.'), findsOneWidget);
    await tester.enterText(field('Quantos dias trabalha por mês'), '24');
    await tap(tester, button('Salvar'));
    // R$ 243,69 e R$ 77,02 que precisam sobrar, mais R$ 60,00 de combustível e desgaste.
    await tester.scrollUntilVisible(find.text('R\$\u00A0137,02'), 200);
    expect(find.text('R\$\u00A0303,69'), findsOneWidget);
  });

  testWidgets('sem veículo, quem dirige cadastra o seu no app', (tester) async {
    await open(
      tester,
      _api({
        'GET companies/c1/vehicles': <Object>[],
        'GET companies': [
          {
            'id': 'c1',
            'legalName': 'Fictícia',
            'establishments': <Object>[],
            'activities': [
              {'code': '4923002', 'name': 'Motorista', 'features': <Object>[]},
            ],
            'features': [
              {'feature': 'VEHICLES', 'enabled': true, 'suggested': true},
            ],
          },
        ],
        'GET companies/c1/recurring-titles': <Object>[],
        'GET companies/c1/owner-pay': {'isMei': false, 'owner': null, 'payDay': null},
      }),
    );
    await tap(tester, button('Cadastrar'));
    expect(find.text('Qual é o seu veículo?'), findsOneWidget);
  });

  testWidgets('sem veículo, manda cadastrar; com letra grande, tudo cabe', (tester) async {
    await open(tester, _api({'GET companies/c1/vehicles': <Object>[]}));
    expect(find.text('Cadastre seu veículo no site'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    final start = DateTime.now().subtract(const Duration(minutes: 10));
    await open(
      tester,
      _api({
        'GET $_shifts': [_shift(startedAt: start)],
      }),
      textScale: 2,
    );
    expect(find.text('Turno aberto'), findsOneWidget);
  });

  testWidgets('mostra o faturado, a média por km e quanto faturar no dia', (tester) async {
    Future<void> show(Map<String, Object?> shift) async {
      await tester.pumpWidget(const SizedBox());
      await open(
        tester,
        _api({
          'GET $_shifts': [shift],
          'GET companies/c1/driver-goal': {
            ...{'monthlyIncome': '4000.00', 'daysPerMonth': 24, 'monthlyBills': '480.00'},
            ...{'dailyMinimum': '20.00', 'dailyTarget': '40.00'},
            'driving': {'kilometers': 100, 'cost': '60.00', 'revenue': '100.00'},
          },
        }),
      );
    }

    Finder amount(String label, String value) => find.descendant(
      of: find.widgetWithText(Amount, label),
      matching: find.text('R\$\u00A0$value'),
    );
    final start = DateTime.now().subtract(const Duration(minutes: 10));
    // R$ 32,00 em 12 km.
    await show(_shift(startedAt: start));
    await reveal(tester, find.text('Meta por km'));
    expect(amount('Já faturado', '32,00'), findsOneWidget);
    expect(amount('Meta: faturar no dia', '100,00'), findsOneWidget);
    expect(amount('Média por km já faturada', '2,67'), findsOneWidget);
    expect(amount('Meta por km', '1,00'), findsOneWidget);
    expect(find.textContaining('Faltam R\$\u00A048,00 para as contas do dia'), findsOneWidget);
    await expectAccessible(tester);
    // Faturou a meta, mas rodou tanto que a sobra não paga tudo.
    await show({..._shift(startedAt: start), 'revenue': '100.00', 'leftover': '25.00'});
    await reveal(tester, find.text('Meta por km'));
    expect(find.textContaining('Faltam R\$\u00A015,00 para pagar tudo'), findsOneWidget);
  });

  test('a meta do dia diz o que falta', () {
    String text(String leftover) =>
        goalProgress(made: leftover, minimum: '20.00', target: '50.00').text;
    expect(text('-5.00'), contains('Faltam R\$\u00A025,00 para as contas do dia'));
    expect(text('20.00'), 'As contas do dia estão pagas. Faltam R\$\u00A030,00 para a meta.');
    expect(text('50.00'), 'Meta do dia batida.');
    expect(goalProgress(made: '-5.00', minimum: '20.00', target: '50.00').done, 0);
    expect(goalProgress(made: '0.00', minimum: '0.00', target: '0.00').done, 1);
  });

  test('o dia de trabalho junta os turnos do mesmo dia, mesmo depois da meia-noite', () {
    // 22h em Brasília.
    final night = DateTime.utc(2026, 12, 11, 1);
    final shifts = Shift.list([
      _shift(id: 'b', startedAt: night),
      _shift(id: 'a', startedAt: night.subtract(const Duration(hours: 9)), closed: true),
      _shift(id: 'z', startedAt: night.subtract(const Duration(hours: 30)), closed: true),
    ]);
    final workday = workdayOf(shifts, DateTime(2026, 12, 11));
    expect(workday.map((shift) => shift.id), ['b', 'a']);
    expect(totalOf(workday, (shift) => shift.leftover), '35.78');
    expect(workdayOf(shifts.sublist(1), DateTime(2026, 12, 11)), isEmpty);
  });
}
