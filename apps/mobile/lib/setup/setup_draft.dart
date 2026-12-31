import '../api/models.dart';
import '../format.dart';
import '../stock.dart';
import 'setup.dart';
import 'setup_store.dart';

/// O cadastro de uma empresa nova, enquanto a pessoa preenche. Fica só no aparelho dela, cifrado:
/// nada vai para a API antes da última etapa. Cada item já tem o `id` com que será salvo, e por isso
/// tentar de novo não duplica. Os itens têm o formato do pedido à API.
class SetupDraft {
  SetupDraft([Json json = const {}])
    : company = json['company'],
      activities = Activity.list(json['activities']),
      pay = json['pay'],
      vehicle = json['vehicle'],
      parts = _list(json['parts']),
      costs = json['costs'],
      accounts = _list(json['accounts']),
      cards = _list(json['cards']),
      categories = _list(json['categories']),
      bills = _list(json['bills']),
      companyId = json['companyId'],
      saved = {...(json['saved'] as List? ?? const []).cast<String>()};

  static List<Json> _list(Object? json) => [...(json as List? ?? const []).cast<Json>()];

  Json? company;
  List<Activity> activities;

  /// Salário, dias, dia de receber, dono e os encargos (`charges`) que a API calculou.
  Json? pay;
  Json? vehicle;
  final List<Json> parts;
  Json? costs;
  final List<Json> accounts;
  final List<Json> cards;

  /// `use`: como a receita conta no limite do MEI.
  final List<Json> categories;
  final List<Json> bills;

  /// Só depois que começou a salvar e algo falhou no meio.
  String? companyId;

  /// O que já foi salvo, pelo `id`.
  final Set<String> saved;

  Json toJson() => {
    'company': company,
    'activities': [for (final activity in activities) activity.toJson()],
    'pay': pay,
    'vehicle': vehicle,
    'parts': parts,
    'costs': costs,
    'accounts': accounts,
    'cards': cards,
    'categories': categories,
    'bills': bills,
    'companyId': companyId,
    'saved': [...saved],
  };

  /// Tira um item. As contas do mês que usavam uma categoria retirada saem com ela.
  void remove(String id) {
    for (final items in [parts, accounts, cards, categories, bills]) {
      items.removeWhere((item) => item['id'] == id || item['categoryId'] == id);
    }
  }

  /// O rascunho no mesmo formato do que está salvo, para as mesmas telas mostrarem.
  SetupData get data {
    final vehicle = _vehicle();
    return SetupData.fromJson({
      'hasCompanyData': company != null,
      'company': {
        'legalName': company?['legalName'],
        'activities': [for (final activity in activities) activity.toJson()],
        'features': [
          for (final feature in const ['VEHICLES', 'DRIVER_SHIFTS', 'APPOINTMENTS', 'STOCK'])
            () {
              final used =
                  activities.isEmpty || activities.any((item) => item.features.contains(feature));
              return {'feature': feature, 'enabled': used, 'suggested': used};
            }(),
        ],
      },
      'hasFinancial': true,
      'hasFiscal': true,
      'vehicles': [?vehicle],
      'accounts': accounts,
      'cards': cards,
      'categories': categories,
      'recurring': bills,
      'goal': _goal(vehicle),
      // O cadastro é só de MEI.
      'pay': {'isMei': true, 'owner': pay?['owner'], 'payDay': pay?['payDay']},
    });
  }

  /// A mesma conta da API. Depois de salvar, vale a dela.
  Json? _vehicle() {
    final vehicle = this.vehicle;
    if (vehicle == null) return null;
    final fuels = [
      for (final fuel in (vehicle['fuels'] as List).cast<Json>())
        {
          ...fuel,
          'use': {
            'costPerKm': switch ((fuel['fuelPrice'], fuel['consumption'])) {
              (final String price, final String consumption) when !isZero(consumption) => fromParts(
                divideToEven(toParts(price) * _million, toParts(consumption)),
              ),
              _ => null,
            },
          },
        },
    ];
    final wear = [
      for (final part in parts)
        {
          ...part,
          'costPerKm': fromParts(
            divideToEven(
              toParts(part['unitCost']) * toParts(part['quantity']),
              _million * BigInt.from(part['lifespanKm'] as int),
            ),
          ),
        },
    ];
    final fuel = (fuels.first['use']! as Json)['costPerKm'] as String?;
    final variable = fuel == null
        ? null
        : wear.fold(fuel, (sum, part) => addQuantities(sum, part['costPerKm'] as String));
    final fixedCosts = _fixedCosts();
    return {
      ...vehicle,
      'fuels': fuels,
      'parts': wear,
      'fixedCosts': fixedCosts,
      'variableCostPerKm': variable,
      'costPerKm': variable == null
          ? null
          : addQuantities(variable, fixedCosts?['costPerKm'] as String? ?? '0'),
    };
  }

  static final _million = BigInt.from(1000000);
  static final _twelve = BigInt.from(12);

  static List<Json> _extrasOf(Json costs) => (costs['extras'] as List).cast<Json>();

  static List<(String, BigInt)> _fieldBills(Json costs) => [
    for (final (name, field) in const [
      ('Seguro', 'insurance'),
      ('IPVA', 'vehicleTax'),
      ('Licenciamento', 'licensing'),
      ('Outros', 'otherYearly'),
    ])
      if (costs[field] case final String amount when toCents(amount) > BigInt.zero)
        (name, toCents(amount)),
  ];

  /// O que se paga pelo veículo, por ano, em centavos, fora as contas fixas. A perda de valor não é
  /// um pagamento.
  static List<(String, BigInt)> _yearlyBills(Json costs) => [
    ..._fieldBills(costs),
    for (final extra in _extrasOf(costs))
      if (extra['bill'] == null) (extra['name'], yearlyCostOf(extra)),
  ];

  Json? _fixedCosts() {
    final costs = this.costs;
    if (costs == null) return null;
    final depreciation = switch (costs) {
      {
        'purchasePrice': final String paid,
        'resalePrice': final String resale,
        'yearsOfUse': final int years,
      }
          when years > 0 =>
        divideToEven(toCents(paid) - toCents(resale), BigInt.from(years)),
      _ => null,
    };
    final bills = [
      for (final (_, amount) in _fieldBills(costs)) amount,
      for (final extra in _extrasOf(costs)) yearlyCostOf(extra),
      // Enquanto há parcelas, são elas que pagam o preço do veículo.
      if (!_extrasOf(costs).any((extra) => extra['bill']?['installments'] != null)) ?depreciation,
    ].fold(BigInt.zero, (sum, amount) => sum + amount);
    final salary = switch (pay) {
      final pay? when costs['includesSalary'] == true =>
        (toCents(pay['monthlyIncome']) + toCents(pay['charges']['total'])) * _twelve,
      _ => BigInt.zero,
    };
    final yearlyKm = BigInt.from(yearlyKmOf(costs['dailyKm'] ?? 1, pay?['daysPerMonth']));
    // De centavos para milionésimos de real.
    final perYear = (bills + salary) * BigInt.from(10000);
    return {...costs, 'costPerKm': fromParts(divideToEven(perYear, yearlyKm))};
  }

  /// A mesma conta da API: tudo o que se paga em um mês, dividido pelos dias de trabalho.
  Json _goal(Json? vehicle) {
    final pay = this.pay;
    final charges = pay?['charges'] as Json?;
    final recurring = sumAmounts([
      for (final bill in bills) bill['amount'] as String,
      // As contas de todo mês do veículo também são contas fixas.
      if (costs case final costs? when vehicle != null)
        for (final extra in _extrasOf(costs))
          if (extra['bill'] != null) extra['amount'] as String,
    ]);
    final vehicleBills = [
      if (costs case final costs? when vehicle != null)
        for (final (name, amount) in _yearlyBills(costs))
          {'name': name, 'amount': fromCents(divideToEven(amount, _twelve))},
    ];
    final isDasInBills = bills.any(
      (bill) => RegExp(r'\bDAS\b', caseSensitive: false).hasMatch(bill['description'] as String),
    );
    final monthlyBills = sumAmounts([
      recurring,
      for (final bill in vehicleBills) bill['amount'] as String,
      if (charges != null) ...[
        charges['thirteenth'],
        charges['vacation'],
        if (charges['das'] case final String das when !isDasInBills) das,
      ],
    ]);
    String? perDay(String amount) => switch (pay?['daysPerMonth']) {
      final int days => fromCents(divideToEven(toCents(amount), BigInt.from(days))),
      _ => null,
    };
    final target = perDay(sumAmounts([monthlyBills, pay?['monthlyIncome'] ?? '0']));
    return {
      'monthlyIncome': switch (pay?['monthlyIncome']) {
        final String salary => sumAmounts([salary]),
        _ => null,
      },
      'daysPerMonth': pay?['daysPerMonth'],
      'monthlyBills': monthlyBills,
      'dailyMinimum': perDay(monthlyBills),
      'dailyTarget': target,
      'recurringBills': recurring,
      'vehicleBills': vehicleBills,
      'charges': charges == null ? null : {...charges, 'isDasInBills': isDasInBills},
      'driving': switch ((target, costs?['dailyKm'], vehicle?['variableCostPerKm'])) {
        (final String target, final int kilometers, final String variable) => () {
          final cost = fromCents(
            divideToEven(toParts(variable) * BigInt.from(kilometers), BigInt.from(10000)),
          );
          return {
            'kilometers': kilometers,
            'cost': cost,
            'revenue': sumAmounts([target, cost]),
          };
        }(),
        _ => null,
      },
    };
  }

  /// O que falta salvar, na ordem em que uma parte depende da outra.
  List<_Part> _pending() {
    final steps = {for (final step in data.steps) step.id};
    return <_Part>[
      if (pay case final pay? when steps.contains(StepId.salary))
        (
          step: StepId.salary,
          name: 'Você e o seu salário',
          id: null,
          send: (store) => store.setPay({...pay}..remove('charges')),
        ),
      if (vehicle case final vehicle? when steps.contains(StepId.vehicle)) ...[
        if (saved.contains(vehicle['id']))
          (
            step: StepId.vehicle,
            name: vehicle['name'],
            id: null,
            send: (store) => store.changeVehicle(vehicle['id'], {
              for (final field in ['name', 'plate', 'fuels']) field: vehicle[field],
            }),
          )
        else
          (
            step: StepId.vehicle,
            name: vehicle['name'],
            id: vehicle['id'],
            send: (store) => store.createVehicle(vehicle),
          ),
        for (final part in parts)
          (
            step: StepId.parts,
            name: part['name'],
            id: part['id'],
            send: (store) => store.addPart(vehicle['id'], part),
          ),
        if (costs case final costs?)
          (
            step: StepId.costs,
            name: 'Custos do ano',
            id: null,
            send: (store) => store.changeVehicle(vehicle['id'], {'fixedCosts': costs}),
          ),
      ],
      for (final account in accounts)
        (
          step: StepId.money,
          name: account['name'],
          id: account['id'],
          send: (store) => store.createAccount(account),
        ),
      for (final card in cards)
        (
          step: StepId.money,
          name: card['name'],
          id: card['id'],
          send: (store) => store.createCard(card),
        ),
      for (final category in categories)
        (
          step: StepId.categories,
          name: category['name'],
          id: category['id'],
          send: (store) async {
            await store.createCategory({...category}..remove('use'));
            if (category['use'] case final Json use) {
              await store.classifyCategory(category['id'], use);
            }
          },
        ),
      for (final bill in bills)
        (
          step: StepId.bills,
          name: bill['description'],
          id: bill['id'],
          send: (store) => store.createBill(bill),
        ),
    ].where((part) => !saved.contains(part.id)).toList();
  }

  /// Salva tudo, uma parte de cada vez, e para no primeiro erro, com um `SetupFailure`. `keep`
  /// guarda o que já foi salvo, para uma nova tentativa continuar daí.
  Future<void> save(
    SetupApi api, {
    required Future<void> Function() keep,
    required void Function(int done, int total) onProgress,
  }) async {
    final parts = _pending();
    final total = parts.length + 2;
    var done = 0;
    Future<void> run(StepId step, String? name, Future<void> Function() send) async {
      onProgress(done, total);
      try {
        await send();
      } on Object catch (error) {
        throw SetupFailure(step, name, error);
      }
      done++;
    }

    await run(StepId.company, null, () async {
      if (companyId != null) return;
      companyId = await api.registerCompany(company!);
      await keep();
    });
    final store = api.storeOf(companyId!);
    await run(StepId.activity, null, () => store.setActivities(activities));
    for (final (:step, :name, :id, :send) in parts) {
      await run(step, name, () async {
        await send(store);
        if (id != null) {
          saved.add(id);
          await keep();
        }
      });
    }
  }
}

typedef _Part = ({
  StepId step,
  String name,

  /// Com ele, não é enviado de novo depois de salvo. Sem ele, repetir só confirma o mesmo dado.
  String? id,
  Future<void> Function(SetupStore store) send,
});

/// Onde o salvamento parou.
class SetupFailure implements Exception {
  const SetupFailure(this.step, this.name, this.error);

  final StepId step;

  /// Como a pessoa reconhece o que falhou.
  final String? name;
  final Object error;
}
