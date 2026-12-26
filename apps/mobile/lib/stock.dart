import 'api/models.dart';
import 'format.dart';

/// Medida em que a pessoa pode digitar. `perUnit` diz quantas cabem na unidade do cadastro: 1 kg
/// tem 1000 g.
typedef Measure = ({String label, int perUnit});

/// Unidade de um produto. `code` é o valor usado pela API, e a primeira medida é a do cadastro.
enum Unit {
  unit('UNIT', 'Unidade', [(label: 'un', perUnit: 1)]),
  kilogram('KILOGRAM', 'Quilo (kg)', [(label: 'kg', perUnit: 1), (label: 'g', perUnit: 1000)]),
  liter('LITER', 'Litro (L)', [(label: 'L', perUnit: 1), (label: 'ml', perUnit: 1000)]),
  meter('METER', 'Metro (m)', [(label: 'm', perUnit: 1), (label: 'cm', perUnit: 100)]);

  const Unit(this.code, this.name, this.measures);

  final String code;
  final String name;
  final List<Measure> measures;

  static Unit parse(Object? code) =>
      values.firstWhere((unit) => unit.code == code, orElse: () => Unit.unit);
}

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

/// Com até três casas, na medida mais fácil de ler: "0.25" de um quilo é "250" em "g".
({String number, String measure}) _readable(String quantity, Unit unit) {
  final parts = toParts(quantity);
  final small = parts != BigInt.zero && parts.abs() < _one;
  final measure = small ? unit.measures.last : unit.measures.first;
  final rounded = (parts.abs() * BigInt.from(measure.perUnit) + BigInt.from(500)) ~/ _thousandth;
  final number = formatQuantity(fromParts(rounded * _thousandth));
  return (number: '${parts.isNegative ? '-' : ''}$number', measure: measure.label);
}

/// "0.25" de um produto por quilo vira "250 g".
String formatStock(String quantity, Unit unit) {
  final (:number, :measure) = _readable(quantity, unit);
  final [whole, ...decimals] = number.split(',');
  final grouped = whole.replaceAllMapped(RegExp(r'\B(?=(\d{3})+$)'), (_) => '.');
  // Espaço sem quebra, para a medida não ficar em linha separada do número.
  return '${[grouped, ...decimals].join(',')}\u00A0$measure';
}

/// Número e medida para mostrar em um campo: "0.25" de um quilo é "250" em "g".
({String number, String measure}) toMeasured(String quantity, Unit unit) =>
    _readable(quantity, unit);

/// Lê uma quantidade digitada em uma medida e devolve na unidade do cadastro: "250" em gramas vira
/// "0.25". `null` quando não entende ou passa das três casas que a API guarda.
String? parseMeasured(String typed, Unit unit, String label) {
  final quantity = parseQuantity(typed);
  if (quantity == null) return null;
  final perUnit = BigInt.from(
    unit.measures
        .firstWhere((measure) => measure.label == label, orElse: () => unit.measures.first)
        .perUnit,
  );
  final parts = toParts(quantity);
  return parts % (perUnit * _thousandth) == BigInt.zero ? fromParts(parts ~/ perUnit) : null;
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
    final product = toParts(item.quantity) * quantity;
    var parts = product ~/ makes;
    final rest = (product % makes) * BigInt.two;
    if (rest > makes || (rest == makes && parts.isOdd)) parts += BigInt.one;
    if (parts > BigInt.zero) needs.add((productId: item.productId, parts: parts));
  }
  return needs;
}

/// O mesmo plano da API: usa o que está pronto e, no que faltar, segue a receita.
Map<String, BigInt> _plan(Map<String, Product> products, Iterable<_Part> demands) {
  final used = <String, BigInt>{};
  void take(_Part demand) {
    final product = products[demand.productId];
    if (product == null) return;
    final already = used[product.id] ?? BigInt.zero;
    final left = toParts(product.stock ?? '0') - already;
    final ready = left > BigInt.zero ? left : BigInt.zero;
    final taken = product.recipe != null && ready < demand.parts ? ready : demand.parts;
    if (product.stock != null && taken > BigInt.zero) used[product.id] = already + taken;
    if (product.recipe case final recipe?) _needs(recipe, demand.parts - taken).forEach(take);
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

/// O que o sistema sugere comprar de um fornecedor. Sem quantidade, a pessoa é quem diz quanto.
typedef SuggestedOrder = ({Option? supplier, List<({Product product, String? quantity})> items});

/// Um pedido por fornecedor principal, com a mesma regra da web: entra o que falta, acabou ou chegou
/// ao aviso, contando o que está a caminho e o que `demands` vai gastar. A quantidade cobre a falta
/// e deixa o dobro do aviso no estoque. O que tem receita se faz, não se compra.
List<SuggestedOrder> suggestOrders(Iterable<Product> products, [List<Need> demands = const []]) {
  final used = {for (final need in consume(products, demands)) need.productId: need.quantity};
  final orders = <String?, SuggestedOrder>{};
  for (final product in products) {
    final Product(:id, :stock, :onOrder, :unit, :supplier) = product;
    if (stock == null || product.recipe != null || product.archived) continue;
    final coming = toParts(onOrder);
    final left = toParts(stock) + coming - toParts(used[id] ?? '0');
    final min = toParts(product.minStock ?? '0');
    if (left > min || (left == min && min == BigInt.zero && coming > BigInt.zero)) continue;
    final missing = _roundUp(min * BigInt.two - left, unit);
    orders.putIfAbsent(supplier?.id, () => (supplier: supplier, items: [])).items.add((
      product: product,
      quantity: missing > BigInt.zero ? fromParts(missing) : null,
    ));
  }
  // Quem não tem fornecedor fica por último.
  return orders.values.toList()..sort(
    (a, b) => switch ((a.supplier, b.supplier)) {
      (final a?, final b?) => a.name.toLowerCase().compareTo(b.name.toLowerCase()),
      (null, _) => 1,
      _ => -1,
    },
  );
}

/// Unidades inteiras ou, no que se mede, três casas, que é o que a API guarda.
BigInt _roundUp(BigInt parts, Unit unit) {
  final step = unit == Unit.unit ? _one : _thousandth;
  return parts <= BigInt.zero ? BigInt.zero : (parts + step - BigInt.one) ~/ step * step;
}
