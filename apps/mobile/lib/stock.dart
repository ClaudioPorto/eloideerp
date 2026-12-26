import 'api/models.dart';
import 'format.dart';

/// Medida de uma unidade. `perUnit` diz quantas cabem na unidade do cadastro: 1 kg tem 1000 g.
typedef UnitMeasure = ({String label, int perUnit});

/// Medida em que a pessoa pode digitar. Uma delas vale `times / by` na unidade do cadastro: 1 g é
/// 1 / 1000 de quilo.
typedef Measure = ({String label, BigInt times, BigInt by});

/// Número e medida, como a pessoa digita.
typedef Measured = ({String number, String measure});

/// Unidade de um produto. `code` é o valor usado pela API, e a primeira medida é a do cadastro.
enum Unit {
  unit('UNIT', 'Unidade', 'unidade', 'unidades', [(label: 'un', perUnit: 1)]),
  kilogram('KILOGRAM', 'Quilo (kg)', 'quilo', 'quilos', [
    (label: 'kg', perUnit: 1),
    (label: 'g', perUnit: 1000),
  ]),
  liter('LITER', 'Litro (L)', 'litro', 'litros', [
    (label: 'L', perUnit: 1),
    (label: 'ml', perUnit: 1000),
  ]),
  meter('METER', 'Metro (m)', 'metro', 'metros', [
    (label: 'm', perUnit: 1),
    (label: 'cm', perUnit: 100),
  ]);

  const Unit(this.code, this.name, this.singular, this.plural, this.measures);

  final String code;
  final String name;
  final String singular;
  final String plural;
  final List<UnitMeasure> measures;

  static Unit parse(Object? code) =>
      values.firstWhere((unit) => unit.code == code, orElse: () => Unit.unit);
}

/// Quanto vem em cada unidade: uma lata de 0,3 litro.
typedef Content = ({String quantity, Unit unit});

/// Embalagem de um fornecedor e quanto entra no estoque com cada uma: caixa com 12.
typedef Package = ({String name, String quantity});

/// Quantidade de um produto, na unidade do cadastro.
typedef Need = ({String productId, String quantity});

/// Ficha técnica: o que leva para fazer `makes`.
typedef Recipe = ({String makes, List<Need> items});

/// O que falta de um produto.
typedef Shortage = ({Product product, String missing});

/// Os cálculos usam seis casas, como os movimentos gravados pela API.
final _one = BigInt.from(1000000);
final _thousandth = BigInt.from(1000);

/// "-1.5" vira -1500000. Aceita até seis casas.
BigInt toParts(String quantity) {
  final [whole, ...decimals] = quantity.split('.');
  return BigInt.parse('$whole${(decimals.firstOrNull ?? '').padRight(6, '0')}');
}

/// 1500000 vira "1.5".
String fromParts(BigInt parts) {
  final digits = '${parts.abs()}'.padLeft(7, '0');
  final whole = digits.length - 6;
  final decimals = digits.substring(whole).replaceFirst(RegExp(r'0+$'), '');
  return '${parts.isNegative ? '-' : ''}${digits.substring(0, whole)}'
      '${decimals.isEmpty ? '' : '.$decimals'}';
}

String addQuantities(String a, String b) => fromParts(toParts(a) + toParts(b));

String subtractQuantities(String a, String b) => fromParts(toParts(a) - toParts(b));

bool isZero(String quantity) => toParts(quantity) == BigInt.zero;

/// Com até três casas. Abaixo de `limit`, usa a medida menor.
Measured _readable(String quantity, Unit unit, BigInt limit) {
  final parts = toParts(quantity);
  final small = parts != BigInt.zero && parts.abs() < limit;
  final measure = small ? unit.measures.last : unit.measures.first;
  final rounded = (parts.abs() * BigInt.from(measure.perUnit) + BigInt.from(500)) ~/ _thousandth;
  final number = formatQuantity(fromParts(rounded * _thousandth));
  return (number: '${parts.isNegative ? '-' : ''}$number', measure: measure.label);
}

/// O estoque aparece sempre na unidade do cadastro: "0,25 L". Só o que não cabe em três casas passa
/// para a medida menor.
String formatStock(String quantity, Unit unit) => _format(toMeasured(quantity, unit));

String _format(Measured measured) {
  final (:number, :measure) = measured;
  final [whole, ...decimals] = number.split(',');
  final grouped = whole.replaceAllMapped(RegExp(r'\B(?=(\d{3})+$)'), (_) => '.');
  // Espaço sem quebra, para a medida não ficar em linha separada do número.
  return '${[grouped, ...decimals].join(',')}\u00A0$measure';
}

/// Número e medida para mostrar em um campo: "1.5" litro é "1,5" em "L".
Measured toMeasured(String quantity, Unit unit) => _readable(quantity, unit, BigInt.from(500));

/// O mesmo, na medida mais fácil de ler: "0.3" litro é "300" em "ml".
Measured toSmallMeasured(String quantity, Unit unit) => _readable(quantity, unit, _one);

/// Divisão que arredonda, com o meio indo para o par, como na API.
BigInt divideToEven(BigInt value, BigInt by) {
  final whole = value ~/ by;
  final rest = (value % by) * BigInt.two;
  return rest > by || (rest == by && whole.isOdd) ? whole + BigInt.one : whole;
}

List<Measure> measuresOf(Unit unit) => [
  for (final (:label, :perUnit) in unit.measures)
    (label: label, times: BigInt.one, by: BigInt.from(perUnit)),
];

/// Na receita, "150 ml" de uma lata de 300 ml é meia unidade; em quilos, vale o peso do litro.
List<Measure> recipeMeasures(Product product) {
  final Product(:unit, :content, :literWeight) = product;
  if (unit == Unit.unit && content != null) {
    return [
      ...measuresOf(unit),
      for (final (:label, :perUnit) in content.unit.measures.reversed)
        (label: label, times: _one, by: toParts(content.quantity) * BigInt.from(perUnit)),
    ];
  }
  return [
    ...measuresOf(unit),
    if (unit == Unit.kilogram)
      for (final (:label, :perUnit) in Unit.liter.measures)
        (label: label, times: toParts(literWeight ?? '1'), by: _one * BigInt.from(perUnit)),
  ];
}

/// "caixa (12 un)", para digitar quantas caixas.
Measure packageMeasure(Package pack, Unit unit) => (
  label: '${pack.name} (${formatStock(pack.quantity, unit)})',
  times: toParts(pack.quantity),
  by: _one,
);

/// O que chega pode vir na embalagem de um dos fornecedores.
List<Measure> entryMeasures(Product product) => {
  for (final measure in [
    ...product.unit == Unit.kilogram ? recipeMeasures(product) : measuresOf(product.unit),
    for (final Offer(:package) in product.suppliers)
      if (package != null) packageMeasure(package, product.unit),
  ])
    measure.label: measure,
}.values.toList();

/// Lê uma quantidade digitada em uma medida e devolve na unidade do cadastro: "250" em gramas vira
/// "0.25". `null` quando não entende ou quando é menos do que cabe em `decimals` casas: três no
/// estoque e seis na receita, que é o que a API guarda.
String? parseMeasured(String typed, List<Measure> measures, String label, {int decimals = 3}) {
  final quantity = parseQuantity(typed);
  if (quantity == null) return null;
  final (label: _, :times, :by) = measures.firstWhere(
    (measure) => measure.label == label,
    orElse: () => measures.first,
  );
  final parts = toParts(quantity);
  final step = BigInt.from(10).pow(6 - decimals);
  // O que é a mesma unidade em outra escala tem de caber; o que é convertido se arredonda.
  if (times == BigInt.one && parts % (by * step) != BigInt.zero) return null;
  final result = divideToEven(parts * times, by * step) * step;
  return result == BigInt.zero && parts != BigInt.zero ? null : fromParts(result);
}

/// Quanto entra no estoque com uma embalagem: "12" latas ou, no que é medido, "12" de "395 g" cada.
/// `null` quando não dá para entender. Meia unidade não existe: outro tamanho é outro produto.
String? packageSize(String count, Measured? size, Product product) {
  final units = parseQuantity(count);
  final each = size == null
      ? '1'
      : parseMeasured(size.number, recipeMeasures(product), size.measure, decimals: 6);
  if (units == null || each == null) return null;
  if (size == null && toParts(units) % _one != BigInt.zero) return null;
  final parts = divideToEven(toParts(units) * toParts(each), _one * _thousandth) * _thousandth;
  return parts > BigInt.zero ? fromParts(parts) : null;
}

/// O peso de um litro, a partir de quanto pesa a embalagem: 300 ml que pesam 395 g. `null` quando
/// não dá para entender.
String? parseLiterWeight(String milliliters, String grams) {
  final volume = toParts(parseQuantity(milliliters) ?? '0');
  final weight = toParts(parseQuantity(grams) ?? '0');
  if (volume == BigInt.zero) return null;
  final liter = divideToEven(weight * _thousandth, volume);
  return liter > BigInt.zero ? fromParts(liter * _thousandth) : null;
}

/// Quanto a receita leva, na medida mais fácil de ler: meia lata de 300 ml aparece como 150 ml.
Measured toRecipeMeasured(String quantity, Product product) {
  final (value, unit) = _inRecipe(quantity, product);
  return toSmallMeasured(value, unit);
}

String formatRecipe(String quantity, Product product) =>
    _format(toRecipeMeasured(quantity, product));

(String, Unit) _inRecipe(String quantity, Product product) {
  final parts = toParts(quantity);
  final content = product.content;
  if (product.unit != Unit.unit || content == null || parts % _one == BigInt.zero) {
    return (quantity, product.unit);
  }
  final inside = divideToEven(parts * toParts(content.quantity), _one);
  // O arredondamento da receita não aparece: um terço de 300 ml são 100 ml.
  final ten = BigInt.from(10);
  return (fromParts(divideToEven(inside, ten) * ten), content.unit);
}

typedef _Part = ({String productId, BigInt parts});

/// O que a receita pede para fazer `quantity`. Na sexta casa, o meio vai para o par, como na API.
List<Need> recipeNeeds(Recipe recipe, String quantity) => [
  for (final (:productId, :parts) in _needs(recipe, toParts(quantity)))
    (productId: productId, quantity: fromParts(parts)),
];

List<_Part> _needs(Recipe recipe, BigInt quantity) {
  final makes = toParts(recipe.makes);
  final needs = <_Part>[];
  for (final item in recipe.items) {
    final parts = divideToEven(toParts(item.quantity) * quantity, makes);
    if (parts > BigInt.zero) needs.add((productId: item.productId, parts: parts));
  }
  return needs;
}

/// Unidades inteiras. A sobra da quarta casa em diante vem de arredondar a receita e não abre outra.
BigInt _wholeUnits(BigInt parts) {
  final thousandths = (parts + BigInt.from(500)) ~/ _thousandth;
  return (thousandths + BigInt.from(999)) ~/ _thousandth * _one;
}

/// O mesmo plano da API: usa o que está pronto e, no que faltar, segue a receita. O que conta em
/// unidades sai inteiro, pelo total: duas receitas de meia lata gastam uma lata. Um serviço
/// não: meia hora é meia hora.
Map<String, BigInt> _plan(Map<String, Product> products, Iterable<_Part> demands) {
  final used = <String, BigInt>{};
  final asked = <String, BigInt>{};
  void take(_Part demand) {
    final product = products[demand.productId];
    if (product == null) return;
    final before = asked[product.id] ?? BigInt.zero;
    final total = asked[product.id] = before + demand.parts;
    final parts = product.unit == Unit.unit && !product.isService
        ? _wholeUnits(total) - _wholeUnits(before)
        : demand.parts;
    final already = used[product.id] ?? BigInt.zero;
    final left = toParts(product.stock ?? '0') - already;
    final ready = left > BigInt.zero ? left : BigInt.zero;
    final taken = product.recipe != null && ready < parts ? ready : parts;
    if (product.stock != null && taken > BigInt.zero) used[product.id] = already + taken;
    if (product.recipe case final recipe?) _needs(recipe, parts - taken).forEach(take);
  }

  demands.forEach(take);
  return used;
}

Map<String, Product> _byId(Iterable<Product> products) => {
  for (final product in products) product.id: product,
};

Iterable<_Part> _parts(Iterable<Need> needs) =>
    needs.map((need) => (productId: need.productId, parts: toParts(need.quantity)));

/// Quanto sai do estoque de cada produto. Quem não é controlado fica de fora.
List<Need> consume(Iterable<Product> products, Iterable<Need> demands) => [
  for (final MapEntry(:key, :value) in _plan(_byId(products), _parts(demands)).entries)
    (productId: key, quantity: fromParts(value)),
];

/// O que falta no estoque para atender `demands`, já contando o que faltava antes.
List<Shortage> shortages(Iterable<Product> products, Iterable<Need> demands) {
  final all = _byId(products);
  return [
    for (final MapEntry(:key, :value) in _plan(all, _parts(demands)).entries)
      if (value - toParts(all[key]!.stock!) case final missing when missing > BigInt.zero)
        (product: all[key]!, missing: fromParts(missing)),
  ];
}

/// Quanto dá para fazer com o que há no estoque, com três casas. `null` se nada do que a receita usa
/// é controlado, e então não há como saber.
String? canMake(Iterable<Product> products, Recipe recipe) {
  final all = _byId(products);
  bool fits(int thousandths) => _plan(
    all,
    _needs(recipe, BigInt.from(thousandths) * _thousandth),
  ).entries.every((used) => used.value <= toParts(all[used.key]!.stock!));
  var low = 0;
  var high = 999999999;
  if (fits(high)) return null;
  while (high - low > 1) {
    final middle = (low + high) ~/ 2;
    fits(middle) ? low = middle : high = middle;
  }
  return fromParts(BigInt.from(low) * _thousandth);
}

/// Aviso do estoque de um produto, como "Acabou", ou `null`. O que tem receita pode ser feito na
/// hora de vender, então zerado só avisa se a pessoa pediu aviso.
String? stockAlert(Product product) {
  final Product(:stock, :minStock, :recipe, :unit) = product;
  if (stock == null || product.archived) return null;
  final parts = toParts(stock);
  if (parts.isNegative) return 'Falta: ${formatStock(fromParts(-parts), unit)}';
  if (parts == BigInt.zero && (recipe == null || minStock != null)) return 'Acabou';
  return minStock != null && parts <= toParts(minStock)
      ? 'Está acabando: ${formatStock(stock, unit)}'
      : null;
}

/// Quem leva este item na ficha técnica. Se há alguém, ele é um insumo.
List<Product> usersOf(List<Product> catalog, String id) => [
  for (final product in catalog)
    if (!product.archived && (product.recipe?.items.any((item) => item.productId == id) ?? false))
      product,
];
