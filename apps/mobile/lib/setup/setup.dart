import '../api/models.dart';
import '../format.dart';
import '../stock.dart' show divideToEven;
import '../vehicles.dart';

/// As etapas do cadastro, na ordem. As regras são as de `apps/web/src/lib/setup.ts`.
enum StepId {
  company('Sua empresa', 'os dados da empresa'),
  activity('O que a sua empresa faz', 'o que a empresa faz'),
  salary('Você e o seu salário', 'o seu cadastro e o seu salário'),
  vehicle('Seu veículo', 'o veículo'),
  fuels('Combustíveis', 'o consumo e o preço do combustível'),
  parts('Custos por km', 'pneus, óleo e outras trocas'),
  costs('Custos do ano', 'seguro, IPVA e outros custos do ano'),
  money('Onde fica o dinheiro', 'o caixa ou o banco'),
  categories('Categorias', 'as categorias de receitas e despesas'),
  bills('Contas do mês', 'as contas do mês');

  const StepId(this.title, this.missing);

  final String title;

  /// Como aparece na lista do que falta.
  final String missing;
}

/// `required`: sem ela, o sistema não funciona. `important`: dá para pular, mas algum número sai
/// incompleto. `optional`: pode não existir.
enum Need { required, important, optional }

typedef SetupStep = ({StepId id, bool done, Need need});

/// Atividade da empresa (CNAE), com os recursos que ela usa.
class Activity {
  const Activity({required this.code, required this.name, this.features = const []});

  Activity.fromJson(Json json)
    : code = json['code'],
      name = json['name'],
      features = [...(json['features'] as List? ?? const []).cast<String>()];

  static List<Activity> list(Object? json) => [
    for (final item in (json as List? ?? const []).cast<Json>()) Activity.fromJson(item),
  ];

  final String code;
  final String name;
  final List<String> features;

  Json toJson() => {'code': code, 'name': name, 'features': features};

  /// "4923002" vira "4923-0/02".
  String get readableCode =>
      code.replaceFirstMapped(RegExp(r'^(\d{4})(\d)(\d{2})$'), (m) => '${m[1]}-${m[2]}/${m[3]}');
}

/// Caixa, banco, cartão, categoria ou conta que já está no cadastro.
class SetupItem extends Option {
  const SetupItem({required super.id, required super.name, super.kind, this.detail = ''});

  final String detail;
}

const accountKinds = {
  'CASH': 'Caixa (dinheiro)',
  'CHECKING': 'Banco (conta-corrente)',
  'SAVINGS': 'Banco (poupança)',
  'OTHER': 'Outra, como carteira digital',
};

/// O veículo do guia. Os números vêm da API ou, no rascunho, da mesma conta feita no aparelho.
class SetupVehicle {
  SetupVehicle.fromJson(Json json)
    : id = json['id'],
      name = json['name'],
      plate = json['plate'],
      odometer = json['odometer'],
      fuels = [
        // A cópia de um app mais antigo pode vir sem a lista.
        for (final fuel in (json['fuels'] as List? ?? const []).cast<Json>())
          (
            fuel: Fuel.parse(fuel['fuel']),
            consumption: fuel['consumption'],
            price: fuel['fuelPrice'],
            product: Option.maybe(fuel['product']),
          ),
      ],
      fuelPerKm = (json['fuels'] as List?)?.firstOrNull?['use']?['costPerKm'],
      parts = [
        for (final part in (json['parts'] as List).cast<Json>())
          SetupItem(
            id: part['id'],
            name: part['name'],
            detail:
                '${formatUnitCost(part['costPerKm'])} por km, a cada ${formatKm(part['lifespanKm'])}',
          ),
      ],
      costs = json['fixedCosts'],
      variablePerKm = json['variableCostPerKm'],
      costPerKm = json['costPerKm'];

  final String id;
  final String name;
  final String? plate;
  final int odometer;

  /// O mais usado em primeiro.
  final List<({Fuel fuel, String? consumption, String? price, Option? product})> fuels;
  final String? fuelPerKm;
  final List<SetupItem> parts;

  /// Seguro, IPVA e o resto do ano, no formato da API.
  final Json? costs;
  final String? variablePerKm;
  final String? costPerKm;
}

/// Meta do dia, com cada conta que entra nela.
class SetupGoal {
  SetupGoal.fromJson(this._json);

  final Json _json;

  String? get salary => _json['monthlyIncome'];
  int? get daysPerMonth => _json['daysPerMonth'];
  Json? get charges => _json['charges'];
  String? get dailyMinimum => _json['dailyMinimum'];
  String? get dailyTarget => _json['dailyTarget'];
  Json? get driving => _json['driving'];
  String get monthlyTotal => sumAmounts([_json['monthlyBills'], salary ?? '0']);

  /// De onde vem cada real, na ordem da conta.
  List<(String, String)> get lines {
    final bills = (_json['vehicleBills'] as List? ?? const []).cast<Json>();
    final isDasInBills = charges?['isDasInBills'] == true;
    return [
      ('Contas fixas', _json['recurringBills'] ?? '0.00'),
      for (final bill in bills) ('${bill['name']} do veículo, por mês', bill['amount']),
      if (salary case final salary?) ('Seu salário', salary),
      if (charges case final charges?)
        for (final line in chargeLines(charges))
          if (!isDasInBills || !line.$1.startsWith('DAS')) line,
    ];
  }
}

/// Cada encargo do salário com o seu valor. O que não se aplica fica de fora.
List<(String, String)> chargeLines(Json charges) => [
  ('13º salário, por mês', charges['thirteenth']),
  ('Férias e um terço, por mês', charges['vacation']),
  if (charges['das'] case final String das) ('DAS do MEI', das),
];

/// Quantos dias por mês, enquanto a empresa não informa os dela. A API usa o mesmo número.
const usualDays = 22;

int yearlyKmOf(int dailyKm, int? daysPerMonth) => dailyKm * (daysPerMonth ?? usualDays) * 12;

/// O que uma conta extra do veículo pesa no custo do ano, em centavos, como na API. Com a perda de
/// valor informada, o preço do veículo já está nela: do financiamento, entram só os juros.
BigInt yearlyCostOf(Json extra, {required bool hasDepreciation}) {
  final twelve = BigInt.from(12);
  final perYear = toCents(extra['amount']) * (extra['period'] == 'MONTH' ? twelve : BigInt.one);
  final financed = extra['financedAmount'] as String?;
  final total = extra['bill']?['installments']?['total'] as int?;
  if (!hasDepreciation || financed == null || total == null) return perYear;
  final count = BigInt.from(total);
  final interest = perYear * count - toCents(financed) * twelve;
  return interest > BigInt.zero ? divideToEven(interest, count) : BigInt.zero;
}

/// A conta de todo mês em uma frase, para a pessoa conferir. `total` nulo repete sem limite.
String? planText(DateTime? nextDueDate, String? amount, {int? total, int? paid}) {
  if (nextDueDate == null) return null;
  if (total == null) {
    return 'Repete todo mês a partir de ${formatDay(nextDueDate)}, sem data para acabar.';
  }
  if (paid == null || paid >= total) return null;
  final left = total - paid;
  final last = dayInMonth(nextDueDate, nextDueDate.day, left - 1);
  final value = amount == null
      ? ''
      : ' Falta pagar ${formatReais(fromCents(toCents(amount) * BigInt.from(left)))}.';
  return 'A próxima é a parcela ${paid + 1} de $total, e a última vence em ${formatDay(last)}.$value';
}

/// O que já foi cadastrado ou, em uma empresa nova, preenchido. Lê o mesmo formato da API.
class SetupData {
  SetupData.fromJson(Json json)
    : hasCompanyData = json['hasCompanyData'],
      legalName = json['company']['legalName'] ?? '',
      activities = Activity.list(json['company']['activities']),
      _features = [...(json['company']['features'] as List? ?? const []).cast<Json>()],
      hasFinancial = json['hasFinancial'] == true,
      hasFiscal = json['hasFiscal'] == true,
      vehicle = switch (_mainVehicle(json['vehicles'])) {
        final vehicle? => SetupVehicle.fromJson(vehicle),
        null => null,
      },
      accounts = [
        for (final item in _active(json['accounts']))
          SetupItem(
            id: item['id'],
            name: item['name'],
            detail: [
              accountKinds[item['kind']] ?? '',
              // Na cópia do aparelho, a lista pode vir sem o saldo inicial.
              if (item['openingBalance'] case final String balance)
                '${formatReais(sumAmounts([balance]))} em ${formatDate(item['openingDate'])}',
            ].join(', '),
          ),
      ],
      hasCash = _active(json['accounts']).any((item) => item['kind'] == 'CASH'),
      hasBank = _active(json['accounts']).any((item) => item['kind'] != 'CASH'),
      cards = [
        for (final item in _active(json['cards']))
          SetupItem(
            id: item['id'],
            name: item['name'],
            detail: 'cartão de crédito, vence no dia ${item['dueDay']}',
          ),
      ],
      categories = [
        for (final item in _active(json['categories']))
          SetupItem(
            id: item['id'],
            name: item['name'],
            kind: Kind.parse(item['kind']),
            detail: Kind.parse(item['kind']).label.toLowerCase(),
          ),
      ],
      unclassified = [
        for (final item in _active(json['revenueCategories']))
          if (item['activity'] == null) SetupItem(id: item['id'], name: item['name']),
      ],
      bills = [
        for (final item in (json['recurring'] as List? ?? const []).cast<Json>())
          SetupItem(
            id: item['id'],
            name: item['description'],
            detail:
                '${formatReais(sumAmounts([item['amount']]))}, todo dia '
                '${int.parse((item['startDate'] as String).substring(8))}',
          ),
      ],
      goal = switch (json['goal']) {
        final Json goal => SetupGoal.fromJson(goal),
        _ => null,
      },
      isMei = json['pay']?['isMei'] == true,
      owner = json['pay']?['owner'],
      payDay = json['pay']?['payDay'];

  /// Só no cadastro de uma empresa nova: se a pessoa já informou os dados dela.
  final bool? hasCompanyData;
  final String legalName;

  /// A principal em primeiro.
  final List<Activity> activities;
  final List<Json> _features;

  /// Contratado. Sem o financeiro, o guia só pergunta o que a empresa faz.
  final bool hasFinancial;
  final bool hasFiscal;
  final SetupVehicle? vehicle;
  final List<SetupItem> accounts;
  final bool hasCash;
  final bool hasBank;
  final List<SetupItem> cards;
  final List<SetupItem> categories;

  /// Receitas que ainda não dizem como contam no limite do MEI.
  final List<SetupItem> unclassified;
  final List<SetupItem> bills;
  final SetupGoal? goal;
  final bool isMei;

  /// O dono do MEI, já cadastrado como colaborador.
  final Json? owner;
  final int? payDay;

  bool _uses(String feature, String flag) =>
      _features.any((item) => item['feature'] == feature && item[flag] == true);

  /// Só pergunta do veículo a quem o ramo usa: sem o ramo, tudo está ligado.
  bool get usesVehicle =>
      activities.isNotEmpty && _uses('VEHICLES', 'enabled') && _uses('VEHICLES', 'suggested');

  bool get usesShifts => usesVehicle && _uses('DRIVER_SHIFTS', 'enabled');

  /// As etapas desta empresa. As que dependem do ramo só aparecem depois dele.
  late final List<SetupStep> steps = _steps();

  List<SetupStep> _steps() {
    SetupStep step(StepId id, bool done, [Need need = Need.required]) =>
        (id: id, done: done, need: need);
    bool hasKind(Kind kind) => categories.any((item) => item.kind == kind);
    return [
      if (hasCompanyData case final done?) step(StepId.company, done),
      step(StepId.activity, activities.isNotEmpty),
      if (hasFinancial) ...[
        if (isMei)
          step(StepId.salary, owner != null, Need.important)
        else if (usesVehicle)
          step(StepId.salary, goal?.salary != null, Need.important),
        if (usesVehicle) ...[
          step(StepId.vehicle, vehicle != null),
          step(StepId.fuels, vehicle?.variablePerKm != null),
          step(StepId.parts, vehicle?.parts.isNotEmpty ?? false, Need.important),
          step(StepId.costs, vehicle?.costs != null, Need.important),
        ],
        step(StepId.money, accounts.isNotEmpty),
        step(
          StepId.categories,
          unclassified.isEmpty && hasKind(Kind.income) && hasKind(Kind.expense),
        ),
        step(StepId.bills, bills.isNotEmpty, Need.optional),
      ],
    ];
  }

  /// O que ainda falta, sem contar o que pode não existir.
  List<SetupStep> get missing => [
    for (final step in steps)
      if (!step.done && step.need != Need.optional) step,
  ];

  /// O que falta para o sistema funcionar.
  List<SetupStep> get blocking => [
    for (final step in missing)
      if (step.need == Need.required) step,
  ];

  /// Antes do ramo, ainda não se sabe quais são as próximas etapas.
  bool get knowsAllSteps => activities.isNotEmpty;

  /// A etapa que a pessoa pode ver agora. Sem o ramo, não se sabe o que perguntar; sem o veículo,
  /// não há onde guardar os custos dele. `null` é a tela final.
  StepId? reachable(StepId? wanted) {
    final index = wanted == null ? steps.length : steps.indexWhere((step) => step.id == wanted);
    if (index == -1) return missing.firstOrNull?.id;
    final needsVehicle = const {StepId.fuels, StepId.parts, StepId.costs}.contains(wanted);
    for (final (:id, :done, need: _) in steps.take(index)) {
      if (done) continue;
      if (id == StepId.company || id == StepId.activity || (needsVehicle && id == StepId.vehicle)) {
        return id;
      }
    }
    return wanted;
  }
}

List<Json> _active(Object? json) => [
  for (final item in (json as List? ?? const []).cast<Json>())
    if (item['archived'] != true) item,
];

/// O guia trata de um veículo só. Os outros são cadastrados no site.
Json? _mainVehicle(Object? json) {
  final active = _active(json);
  return active.where((item) => item['isMain'] == true).firstOrNull ?? active.firstOrNull;
}

/// "o veículo, o caixa e as categorias".
String listNames(List<String> names) =>
    names.length < 2 ? names.join() : '${names.take(names.length - 1).join(', ')} e ${names.last}';

const _accents = {
  'á': 'a', 'à': 'a', 'â': 'a', 'ã': 'a', 'é': 'e', 'ê': 'e', 'í': 'i', //
  'ó': 'o', 'ô': 'o', 'õ': 'o', 'ú': 'u', 'ü': 'u', 'ç': 'c',
};

String _plain(String name) =>
    name.trim().toLowerCase().split('').map((letter) => _accents[letter] ?? letter).join();

/// Sem diferença de maiúsculas nem de acentos.
bool sameName(String a, String b) => _plain(a) == _plain(b);

typedef PartSuggestion = ({String name, int quantity, int lifespanKm});

const _oil = (name: 'Troca de óleo e filtro', quantity: 1, lifespanKm: 10000);
const _belt = (name: 'Correia dentada', quantity: 1, lifespanKm: 60000);
const _wheels = [
  (name: 'Pneus', quantity: 4, lifespanKm: 50000),
  (name: 'Alinhamento e balanceamento', quantity: 1, lifespanKm: 10000),
  (name: 'Pastilhas de freio (jogo)', quantity: 1, lifespanKm: 30000),
];

/// Trocas comuns que ainda não estão no veículo. As durações são só um ponto de partida. Um carro
/// só elétrico não troca óleo nem correia.
List<PartSuggestion> suggestedParts(SetupVehicle vehicle) => [
  for (final part
      in vehicle.fuels.every((item) => item.fuel == Fuel.electric)
          ? _wheels
          : [_oil, ..._wheels, _belt])
    if (!vehicle.parts.any((item) => sameName(item.name, part.name))) part,
];

/// Como a receita conta no limite do MEI.
const revenueActivities = {
  'COMMERCE': 'Comércio',
  'INDUSTRY': 'Indústria',
  'SERVICE': 'Serviços',
  'NOT_GROSS_REVENUE': 'Não é receita bruta',
};

/// `activity` nula quando depende do que a empresa vende: a pessoa escolhe.
typedef CategorySuggestion = ({String name, Kind kind, String? activity});

const _billsCategory = 'Contas do mês';

/// O que a empresa vende, pelo código da atividade principal. A pessoa confere antes de salvar.
({String name, String? activity}) _suggestedIncome(SetupData data) {
  final code = data.activities.firstOrNull?.code ?? '';
  bool starts(List<String> prefixes) => prefixes.any(code.startsWith);
  // Entre cidades, o transporte conta junto com o comércio na declaração do MEI: a pessoa escolhe.
  if (data.usesShifts) {
    return (name: 'Corridas', activity: starts(['4922', '4929']) ? null : 'SERVICE');
  }
  if (starts(['49'])) return (name: 'Fretes', activity: null);
  if (starts(['4520', '4543'])) return (name: 'Serviços', activity: 'SERVICE');
  if (starts(['45', '46', '47'])) return (name: 'Vendas', activity: 'COMMERCE');
  if (starts(['1', '2', '30', '31', '32'])) return (name: 'Vendas', activity: 'INDUSTRY');
  if (starts(['0', '56'])) return (name: 'Vendas', activity: null);
  return (name: 'Serviços', activity: 'SERVICE');
}

/// Categorias para começar, sem as que já existem.
List<CategorySuggestion> suggestedCategories(SetupData data) {
  final (:name, :activity) = _suggestedIncome(data);
  final spending = data.usesVehicle
      ? ['Combustível', 'Manutenção do veículo', 'Seguro e impostos do veículo']
      : [name == 'Vendas' ? 'Compra de mercadorias' : 'Material de trabalho'];
  return [
    (name: name, kind: Kind.income, activity: activity),
    for (final name in [...spending, 'Impostos e taxas', _billsCategory, 'Outras despesas'])
      (name: name, kind: Kind.expense, activity: null),
  ].where((item) {
    return !data.categories.any(
      (other) => other.kind == item.kind && sameName(other.name, item.name),
    );
  }).toList();
}

typedef BillSuggestion = ({String name, String category});

/// Contas comuns que ainda não foram cadastradas. O que já está nos custos do ano do veículo ou nos
/// encargos do salário não aparece de novo: entraria duas vezes na meta.
List<BillSuggestion> suggestedBills(SetupData data) {
  final costs = data.vehicle?.costs;
  return [
    if (data.goal?.charges?['das'] == null) (name: 'DAS do MEI', category: 'Impostos e taxas'),
    (name: 'Celular e internet', category: _billsCategory),
    (name: 'Aluguel', category: _billsCategory),
    if (data.usesVehicle) ...[
      if ((costs?['extras'] as List? ?? const []).isEmpty)
        (name: 'Aluguel do veículo', category: _billsCategory),
      if (costs?['insurance'] == null)
        (name: 'Seguro do veículo', category: 'Seguro e impostos do veículo'),
    ] else
      (name: 'Água e luz', category: _billsCategory),
  ].where((bill) => !data.bills.any((item) => sameName(item.name, bill.name))).toList();
}

/// A categoria de despesa com este nome ou, sem ela, a primeira.
Option? expenseCategoryFor(String name, List<Option> categories) {
  final expenses = categories.where((item) => item.kind == Kind.expense);
  return expenses.where((item) => sameName(item.name, name)).firstOrNull ?? expenses.firstOrNull;
}

/// Próximo vencimento, de hoje em diante, de uma conta que vence no dia `day`.
DateTime nextDueDate(DateTime today, int day) {
  final thisMonth = dayInMonth(today, day);
  return thisMonth.isBefore(today) ? dayInMonth(today, day, 1) : thisMonth;
}

const _smallWords = {'da', 'das', 'de', 'do', 'dos', 'e'};

/// O nome empresarial do MEI é o nome da pessoa com o CPF no fim ou, nos mais novos, com o começo
/// do CNPJ na frente. "MARIA DA SILVA" vira "Maria da Silva".
({String name, String document}) ownerFromLegalName(String legalName) {
  final document = RegExp(r'(?:^|\s)(\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$')
      .firstMatch(legalName.trim())?[1]
      ?.replaceAll(RegExp(r'\D'), '');
  final name = legalName.replaceAll(RegExp(r'(^|\s)[\d./-]+(?=\s|$)'), ' ').trim();
  final readable = name != name.toUpperCase()
      ? name
      : [
          for (final word in name.toLowerCase().split(' '))
            _smallWords.contains(word) || word.isEmpty
                ? word
                : '${word[0].toUpperCase()}${word.substring(1)}',
        ].join(' ');
  return (name: readable, document: document ?? '');
}

/// O que já vem escrito no cadastro do dono. A pessoa confere antes de salvar.
({String name, String document, String phone, String specialty}) ownerDefaults(SetupData data) {
  if (data.owner case final owner?) {
    return (
      name: owner['name'],
      document: owner['document'] ?? '',
      phone: owner['phone'] ?? '',
      specialty: owner['specialty'] ?? '',
    );
  }
  final (:name, :document) = ownerFromLegalName(data.legalName);
  final activity = data.activities.firstOrNull?.name ?? '';
  return (
    name: name,
    document: document,
    phone: '',
    specialty: data.usesShifts ? 'Motorista' : (activity.length > 60 ? '' : activity),
  );
}

/// "12ABC34501DE35" vira "12.ABC.345/01DE-35". Ele pode ter letras.
String formatCnpj(String cnpj) => cnpj.replaceFirstMapped(
  RegExp(r'^(.{2})(.{3})(.{3})(.{4})(.{2})$'),
  (m) => '${m[1]}.${m[2]}.${m[3]}/${m[4]}-${m[5]}',
);

String formatCpf(String cpf) => cpf.replaceFirstMapped(
  RegExp(r'^(.{3})(.{3})(.{3})(.{2})$'),
  (m) => '${m[1]}.${m[2]}.${m[3]}-${m[4]}',
);
