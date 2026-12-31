import 'api/models.dart';
import 'format.dart';
import 'stock.dart';

/// Combustível. `code` é o valor usado pela API; o resto, como se compra e se mede.
enum Fuel {
  flex('FLEX', 'Flex (gasolina e etanol)', 'litros', 'L'),
  gasoline('GASOLINE', 'Gasolina', 'litros', 'L'),
  ethanol('ETHANOL', 'Etanol', 'litros', 'L'),
  diesel('DIESEL', 'Diesel', 'litros', 'L'),
  gas('GAS', 'Gás (GNV)', 'metros cúbicos', 'm³'),
  electric('ELECTRIC', 'Eletricidade', 'kWh', 'kWh');

  const Fuel(this.code, this.title, this.plural, this.label);

  final String code;
  final String title;
  final String plural;
  final String label;

  static Fuel parse(Object? code) =>
      values.firstWhere((fuel) => fuel.code == code, orElse: () => flex);
}

/// Um combustível do veículo, com o que vale na conta dele. Quem calcula é a API.
class VehicleFuel {
  VehicleFuel.fromJson(Json json)
    : fuel = Fuel.parse(json['fuel']),
      consumption = json['use']['consumption'],
      price = json['use']['price'],
      isPriceFromProduct = json['use']['priceSource'] == 'PRODUCT',
      costPerKm = json['use']['costPerKm'],
      savingPerKm = json['savingPerKm'],
      yearlySaving = json['yearlySaving'],
      isCheapest = json['isCheapest'] == true;

  final Fuel fuel;

  /// Quantos km faz por litro.
  final String? consumption;

  /// Preço do litro.
  final String? price;

  /// Se o preço é o do cadastro de produtos.
  final bool isPriceFromProduct;
  final String? costPerKm;

  /// No lugar do mais usado. Negativo se custa mais. `null` se falta algum custo.
  final String? savingPerKm;

  /// Nos km de um ano. `null` se não se sabe quantos são.
  final String? yearlySaving;
  final bool isCheapest;

  /// "O mais barato: R$ 0,40 de combustível por km". `null` se falta o custo.
  String? get costHint => switch (costPerKm) {
    final cost? =>
      '${isCheapest ? 'O mais barato: ' : ''}${formatUnitCost(cost)} de combustível por km',
    null => null,
  };

  /// Quanto se economiza ou se gasta a mais por km, no lugar de `main`.
  String? savingText(Fuel main) {
    final saving = savingPerKm;
    if (saving == null) return null;
    final instead = 'no lugar de ${main.title.toLowerCase().replaceFirst('gnv', 'GNV')}';
    final parts = toParts(saving);
    if (parts == BigInt.zero) return 'Custa o mesmo por km $instead';
    final amount = formatUnitCost(saving.replaceFirst('-', ''));
    return '${parts.isNegative ? 'Gasta mais' : 'Economiza'} $amount por km $instead';
  }
}

/// O que se gasta com os quilômetros: pneu, óleo, correia. Quem calcula é a API.
class VehiclePart extends Option {
  VehiclePart.fromJson(super.json)
    : product = Option.maybe(json['product']),
      // A cópia de um app mais antigo só tinha o que sai do estoque.
      takesStock = json['product'] != null && json['product']['tracksStock'] != false,
      isCostFromProduct = json['isCostFromProduct'] == true,
      quantity = json['quantity'],
      unitCost = json['unitCost'],
      costPerKm = json['costPerKm'],
      lifespanKm = json['lifespanKm'],
      installedAtKm = json['installedAtKm'],
      remainingKm = json['remainingKm'],
      daysLeft = json['daysLeft'],
      isDue = json['status'] != 'OK',
      super.fromJson();

  /// Item do cadastro que diz o custo.
  final Option? product;

  /// Se a troca tira `product` do estoque.
  final bool takesStock;

  /// Se `unitCost` é o do cadastro.
  final bool isCostFromProduct;

  /// Quantos o veículo usa ao mesmo tempo.
  final String quantity;

  /// De cada um.
  final String unitCost;
  final String costPerKm;
  final int lifespanKm;
  final int installedAtKm;

  /// Negativo se já passou da hora.
  final int remainingKm;

  /// No ritmo atual. `null` se não se sabe.
  final int? daysLeft;

  /// Se a troca está perto ou atrasada.
  final bool isDue;

  /// Quanto falta para a troca, ou quanto já passou.
  String get wear {
    if (remainingKm == 0) return 'Chegou a hora de trocar';
    if (remainingKm < 0) return 'Passou ${formatKm(-remainingKm)} da hora de trocar';
    final days = switch (daysLeft) {
      1 => ', cerca de 1 dia',
      final days? when days <= 90 => ', cerca de $days dias',
      _ => '',
    };
    return 'Faltam ${formatKm(remainingKm)}$days';
  }
}

/// Seguro, IPVA, desvalorização e o que mais se gasta por ano, rodando ou não.
class FixedCosts {
  FixedCosts.fromJson(Json json)
    : items = [
        for (final (name, field) in const [
          ('Seguro', 'insurance'),
          ('IPVA', 'vehicleTax'),
          ('Licenciamento', 'licensing'),
          ('Outros', 'otherYearly'),
          ('Desvalorização', 'yearlyDepreciation'),
        ])
          if (json[field] case final String amount
              // Enquanto há parcelas a pagar, ela não entra no total.
              when field != 'yearlyDepreciation' || json['countsDepreciation'] != false)
            (name: name, amount: amount),
        for (final extra in (json['extras'] as List? ?? const []).cast<Json>())
          (name: extra['name'] as String, amount: extra['perYear'] as String),
      ],
      perYear = json['perYear'],
      kilometers = json['kilometers'],
      isMeasured = json['isMeasured'] == true,
      costPerKm = json['costPerKm'];

  /// Só os informados, por ano.
  final List<({String name, String amount})> items;
  final String perYear;

  /// Km por ano em uso na conta.
  final int kilometers;

  /// Se os km vieram dos registros, e não do que a pessoa informou.
  final bool isMeasured;
  final String costPerKm;
}

/// Os custos por km vêm da API, com até seis casas.
class Vehicle extends Option {
  Vehicle.fromJson(super.json)
    : plate = json['plate'],
      fuels = [
        for (final fuel
            in (json['fuels'] as List? ??
                    // A cópia de um app mais antigo só tem um.
                    [
                      {'fuel': json['fuel'], 'use': json['fuelUse']},
                    ])
                .cast<Json>())
          VehicleFuel.fromJson(fuel),
      ],
      isMain = json['isMain'] == true,
      odometer = json['odometer'],
      lastDate = json['lastReading']['date'],
      lastOdometer = json['lastReading']['odometer'],
      variablePerKm = json['variableCostPerKm'],
      costPerKm = json['costPerKm'],
      fixedCosts = switch (json['fixedCosts']) {
        final Json costs => FixedCosts.fromJson(costs),
        _ => null,
      },
      parts = [for (final part in (json['parts'] as List).cast<Json>()) VehiclePart.fromJson(part)],
      unsent = json['unsent'] == true,
      super.fromJson();

  /// Os ativos, com o principal em primeiro.
  static List<Vehicle> list(Object? json) => [
    for (final item in (json! as List).cast<Json>())
      if (item['archived'] != true) Vehicle.fromJson(item),
  ];

  /// Sem traço.
  final String? plate;

  /// O mais usado em primeiro: é ele que vale no custo por km.
  final List<VehicleFuel> fuels;

  /// Já vem escolhido nas viagens.
  final bool isMain;

  /// Último km anotado mais as viagens vendidas depois dele.
  final int odometer;
  final String lastDate;
  final int lastOdometer;

  /// Combustível e desgaste. `null` se falta o combustível.
  final String? variablePerKm;

  /// Variável mais fixo. `null` se falta o combustível.
  final String? costPerKm;

  /// `null` se não foram informados, no site.
  final FixedCosts? fixedCosts;
  final List<VehiclePart> parts;

  /// Se algum registro ainda está só no aparelho.
  final bool unsent;
}

/// "52300" vira "52.300 km".
String formatKm(int kilometers) => formatStock('$kilometers', Unit.kilometer);

/// Lê um km digitado, como "52.300" ou "52300". `null` quando não entende.
int? parseKm(String typed) {
  final text = typed.trim();
  return RegExp(r'^(\d{1,7}|\d{1,3}(\.\d{3})+)$').hasMatch(text)
      ? int.parse(text.replaceAll('.', ''))
      : null;
}

/// "ABC1234" vira "ABC-1234". A placa nova, com letra no meio, não tem traço.
String formatPlate(String plate) => RegExp(r'^[A-Z]{3}\d{4}$').hasMatch(plate)
    ? '${plate.substring(0, 3)}-${plate.substring(3)}'
    : plate;

/// Custo de cada km ou unidade, com até quatro casas: "0.008" vira "R$ 0,008".
String formatUnitCost(String cost) {
  final parts = toParts(cost);
  final small = divideToEven(parts.abs(), BigInt.from(100));
  final reais = formatReais('${small ~/ BigInt.from(10000)}.00').split(',').first;
  final decimals = '${small % BigInt.from(10000)}'
      .padLeft(4, '0')
      .replaceFirst(RegExp(r'0{1,2}$'), '');
  return '${parts.isNegative ? '-' : ''}$reais,$decimals';
}

/// Trocas que estão perto ou atrasadas, a mais atrasada primeiro.
List<({Vehicle vehicle, VehiclePart part})> dueParts(Iterable<Vehicle> vehicles) => [
  for (final vehicle in vehicles)
    for (final part in vehicle.parts)
      if (part.isDue) (vehicle: vehicle, part: part),
]..sort((a, b) => a.part.remainingKm.compareTo(b.part.remainingKm));

/// O que essas trocas vão gastar, para entrar nas compras sugeridas.
List<Need> partNeeds(Iterable<Vehicle> vehicles) => [
  for (final (vehicle: _, :part) in dueParts(vehicles))
    if (part.product case final product?) (productId: product.id, quantity: part.quantity),
];

/// Quando avisar pela quilometragem, como na API: os últimos 10% da duração, até 1.000 km.
bool isNearReplacement(int remainingKm, int lifespanKm) =>
    remainingKm <= 1000 && remainingKm * 10 <= lifespanKm;
