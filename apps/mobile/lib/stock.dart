import 'api/models.dart';
import 'format.dart';
import 'units.dart';

export 'units.dart';

/// Medida em que a pessoa pode digitar. Uma delas vale `times / by` na unidade do cadastro: 1 g é
/// 1 / 1000 de quilo.
typedef Measure = ({String label, BigInt times, BigInt by});

/// Número e medida, como a pessoa digita.
typedef Measured = ({String number, String measure});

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

typedef _Readable = ({String number, Unit unit});

/// Com até três casas. Usa a medida menor, se houver, quando `isSmall` diz que a quantidade é pequena.
_Readable _readable(String quantity, Unit unit, bool Function(BigInt parts) isSmall) {
  final parts = toParts(quantity);
  final next = unit.also.firstOrNull;
  final goesDown =
      parts != BigInt.zero && next != null && next.size < unit.size && isSmall(parts.abs());
  final shown = goesDown ? next : unit;
  final value = parts.abs() * BigInt.from(unit.size) ~/ BigInt.from(shown.size);
  final rounded = (value + BigInt.from(500)) ~/ _thousandth;
  final number = formatQuantity(fromParts(rounded * _thousandth));
  return (number: '${parts.isNegative ? '-' : ''}$number', unit: shown);
}

_Readable _inStock(String quantity, Unit unit) =>
    _readable(quantity, unit, (parts) => parts < BigInt.from(500));

_Readable _small(String quantity, Unit unit) => _readable(
  quantity,
  unit,
  (parts) => parts < _one && (unit.prefersSmall || parts % _thousandth != BigInt.zero),
);

/// O estoque aparece sempre na unidade do cadastro: "0,25 L". Só o que não cabe em três casas passa
/// para a medida menor.
String formatStock(String quantity, Unit unit) => _format(_inStock(quantity, unit));

/// "2 kg", "1 diária" ou "2 diárias".
String _format(_Readable readable) {
  final (:number, :unit) = readable;
  final [whole, ...decimals] = number.split(',');
  final grouped = whole.replaceAllMapped(RegExp(r'\B(?=(\d{3})+$)'), (_) => '.');
  final label = const {'0', '1', '-0', '-1'}.contains(whole) ? unit.label : unit.labels;
  // Espaço sem quebra, para a medida não ficar em linha separada do número.
  return '${[grouped, ...decimals].join(',')}\u00A0$label';
}

Measured _toField(_Readable readable) => (number: readable.number, measure: readable.unit.label);

/// Número e medida para mostrar em um campo: "1.5" litro é "1,5" em "L".
Measured toMeasured(String quantity, Unit unit) => _toField(_inStock(quantity, unit));

/// O mesmo, na medida mais fácil de ler: "0.3" litro é "300" em "ml".
Measured toSmallMeasured(String quantity, Unit unit) => _toField(_small(quantity, unit));

/// Divisão que arredonda, com o meio indo para o par, como na API.
BigInt divideToEven(BigInt value, BigInt by) {
  final whole = value ~/ by;
  final rest = (value % by) * BigInt.two;
  return rest > by || (rest == by && whole.isOdd) ? whole + BigInt.one : whole;
}

List<Measure> measuresOf(Unit unit) => [
  for (final measure in [unit, ...unit.also]) _measureIn(measure, unit),
];

Measure _measureIn(Unit measure, Unit unit) => (
  label: measure.label,
  times: BigInt.from(measure.size > unit.size ? measure.size ~/ unit.size : 1),
  by: BigInt.from(measure.size > unit.size ? 1 : unit.size ~/ measure.size),
);

/// Na receita, "150 ml" de uma lata de 300 ml é meia unidade; no que se pesa, vale o peso do litro.
List<Measure> recipeMeasures(Product product) {
  final Product(:unit, :content, :literWeight) = product;
  if (unit.isWhole && content != null) {
    return [
      ...measuresOf(unit),
      for (final (:label, :times, :by) in measuresOf(content.unit).reversed)
        (label: label, times: _one * times, by: toParts(content.quantity) * by),
    ];
  }
  if (!unit.isMass) return measuresOf(unit);
  final kilo = _measureIn(Unit.kilogram, unit);
  return [
    ...measuresOf(unit),
    for (final (:label, :times, :by) in measuresOf(Unit.liter))
      (
        label: label,
        times: toParts(literWeight ?? '1') * kilo.times * times,
        by: _one * kilo.by * by,
      ),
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
    ...product.unit.isMass ? recipeMeasures(product) : measuresOf(product.unit),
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
  // Em escala decimal, como g e kg, tem de caber; o que é convertido, como minuto e hora, se
  // arredonda.
  final isDecimal = times == BigInt.one && BigInt.from(1000000000) % by == BigInt.zero;
  if (isDecimal && parts % (by * step) != BigInt.zero) return null;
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

String formatRecipe(String quantity, Product product) {
  final (value, unit) = _inRecipe(quantity, product);
  return _format(_small(value, unit));
}

(String, Unit) _inRecipe(String quantity, Product product) {
  final parts = toParts(quantity);
  final content = product.content;
  if (!product.unit.isWhole || content == null || parts % _one == BigInt.zero) {
    return (quantity, product.unit);
  }
  final inside = divideToEven(parts * toParts(content.quantity), _one);
  // O arredondamento da receita não aparece: um terço de 300 ml são 100 ml.
  final ten = BigInt.from(10);
  return (fromParts(divideToEven(inside, ten) * ten), content.unit);
}

typedef Part = ({String productId, BigInt parts});

/// O que a receita pede para fazer `quantity`. Na sexta casa, o meio vai para o par, como na API.
List<Need> recipeNeeds(Recipe recipe, String quantity) => [
  for (final (:productId, :parts) in needsOf(recipe, toParts(quantity)))
    (productId: productId, quantity: fromParts(parts)),
];

List<Part> needsOf(Recipe recipe, BigInt quantity) {
  final makes = toParts(recipe.makes);
  final needs = <Part>[];
  for (final item in recipe.items) {
    final parts = divideToEven(toParts(item.quantity) * quantity, makes);
    if (parts > BigInt.zero) needs.add((productId: item.productId, parts: parts));
  }
  return needs;
}

/// Unidades inteiras. A sobra da quarta casa em diante vem de arredondar a receita e não abre outra.
BigInt wholeUnits(BigInt parts) {
  final thousandths = (parts + BigInt.from(500)) ~/ _thousandth;
  return (thousandths + BigInt.from(999)) ~/ _thousandth * _one;
}

/// O mesmo plano da API: usa o que está pronto e, no que faltar, segue a receita. O que conta em
/// unidades sai inteiro, pelo total: duas receitas de meia lata gastam uma lata. Um serviço
/// não: meia hora é meia hora.
Map<String, BigInt> _plan(Map<String, Product> products, Iterable<Part> demands) {
  final used = <String, BigInt>{};
  final asked = <String, BigInt>{};
  void take(Part demand) {
    final product = products[demand.productId];
    if (product == null) return;
    final before = asked[product.id] ?? BigInt.zero;
    final total = asked[product.id] = before + demand.parts;
    final parts = product.unit.isWhole && !product.isService
        ? wholeUnits(total) - wholeUnits(before)
        : demand.parts;
    final already = used[product.id] ?? BigInt.zero;
    final left = toParts(product.stock ?? '0') - already;
    final ready = left > BigInt.zero ? left : BigInt.zero;
    final taken = product.recipe != null && ready < parts ? ready : parts;
    if (product.stock != null && taken > BigInt.zero) used[product.id] = already + taken;
    if (product.recipe case final recipe?) needsOf(recipe, parts - taken).forEach(take);
  }

  demands.forEach(take);
  return used;
}

Map<String, Product> _byId(Iterable<Product> products) => {
  for (final product in products) product.id: product,
};

Iterable<Part> _parts(Iterable<Need> needs) =>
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
    needsOf(recipe, BigInt.from(thousandths) * _thousandth),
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

/// Quando repor e até quanto, em partes.
typedef Levels = ({BigInt reorderAt, BigInt ideal});

/// Vale o que a pessoa escolheu e, se ela não escolheu, o calculado. Sem previsão, repõe até o dobro
/// do escolhido. `null` sem nenhum dos dois.
Levels? levelsOf(Product product) {
  final Product(:minStock, :forecast) = product;
  final chosen = minStock ?? forecast?.reorderAt;
  if (chosen == null) return null;
  final reorderAt = toParts(chosen);
  final refill = forecast == null
      ? reorderAt
      : toParts(forecast.ideal) - toParts(forecast.reorderAt);
  return (reorderAt: reorderAt, ideal: reorderAt + refill);
}

/// Aviso do estoque de um produto, como "Acabou", ou `null`. O que tem receita pode ser feito na
/// hora de vender, então zerado só avisa se há quando repor.
String? stockAlert(Product product) {
  final Product(:stock, :recipe, :unit) = product;
  if (stock == null || product.archived) return null;
  final parts = toParts(stock);
  final levels = levelsOf(product);
  if (parts.isNegative) return 'Falta: ${formatStock(fromParts(-parts), unit)}';
  if (parts == BigInt.zero && (recipe == null || levels != null)) return 'Acabou';
  return levels != null && parts <= levels.reorderAt
      ? 'Está acabando: ${formatStock(stock, unit)}'
      : null;
}

/// Quem leva este item na ficha técnica. Se há alguém, ele é um insumo.
List<Product> usersOf(List<Product> catalog, String id) => [
  for (final product in catalog)
    if (!product.archived && (product.recipe?.items.any((item) => item.productId == id) ?? false))
      product,
];

/// "5 kg a caminho" ou `null`, se não há pedido ao fornecedor.
String? onTheWay(Product product) =>
    isZero(product.onOrder) ? null : '${formatStock(product.onOrder, product.unit)} a caminho';
