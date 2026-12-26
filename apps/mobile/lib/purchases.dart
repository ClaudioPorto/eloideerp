import 'api/models.dart';
import 'format.dart';
import 'stock.dart';

/// O que um pedido leva de um produto: a quantidade, na unidade do estoque, e como o fornecedor vende
/// no dia.
typedef OrderLine = ({String productId, String quantity, Package? package, String? price});

/// Item de um pedido sugerido, com a oferta do fornecedor principal. Sem quantidade, a pessoa é quem
/// diz quanto.
typedef SuggestedItem = ({Product product, Offer? offer, String? quantity});

/// O que o sistema sugere comprar de um fornecedor.
typedef SuggestedOrder = ({Option? supplier, List<SuggestedItem> items});

/// Um pedido por fornecedor principal, com a mesma regra da web: entra o que falta, acabou ou chegou
/// ao aviso, contando o que está a caminho e o que `demands` vai gastar. A quantidade cobre a falta,
/// deixa o dobro do aviso no estoque e sobe até fechar as embalagens. O que tem receita se faz, não
/// se compra.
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
    final offer = offerOf(product, supplier?.id);
    final missing = min * BigInt.two - left;
    orders.putIfAbsent(supplier?.id, () => (supplier: supplier, items: [])).items.add((
      product: product,
      offer: offer,
      quantity: missing > BigInt.zero ? toBuy(fromParts(missing), unit, offer) : null,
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

Offer? offerOf(Product product, String? supplierId) =>
    product.suppliers.where((offer) => offer.id == supplierId).firstOrNull;

final _one = toParts('1');

BigInt _sizeOf(Package? pack) => pack == null ? _one : toParts(pack.quantity);

/// O mínimo que o fornecedor vende, na unidade do estoque.
BigInt _minimumOf(Offer offer) =>
    toParts(offer.minQuantity ?? '0') * _sizeOf(offer.package) ~/ _one;

/// Quanto pedir para ter pelo menos `quantity`: embalagens fechadas, respeitando o mínimo. Sem
/// embalagem, unidades inteiras ou, no que se pesa, três casas, que é o que a API guarda.
String toBuy(String quantity, Unit unit, Offer? offer) {
  final step = switch (offer?.package) {
    final pack? => toParts(pack.quantity),
    null => unit == Unit.unit ? _one : toParts('0.001'),
  };
  final least = offer == null ? BigInt.zero : _minimumOf(offer);
  final wanted = toParts(quantity);
  final parts = wanted > least ? wanted : least;
  return fromParts((parts + step - BigInt.one) ~/ step * step);
}

bool isBelowMinimum(String quantity, Offer offer) => toParts(quantity) < _minimumOf(offer);

/// Embalagem não se abre: 13 latas não são um pedido de caixas com 12.
bool isWholePackages(String quantity, Package pack) =>
    toParts(quantity) % toParts(pack.quantity) == BigInt.zero;

/// Ao digitar um pedido: primeiro a embalagem do fornecedor e, se ele também vende solto, a unidade.
List<Measure> orderMeasures(Unit unit, Package? pack) => [
  if (pack != null) packageMeasure(pack, unit),
  ...measuresOf(unit),
];

/// Para começar o campo: 24 latas de uma caixa com 12 viram "2" caixas.
Measured toOrdered(String quantity, Unit unit, Package? pack) =>
    pack == null || !isWholePackages(quantity, pack)
    ? toMeasured(quantity, unit)
    : (
        number: formatQuantity(fromParts(toParts(quantity) * _one ~/ toParts(pack.quantity))),
        measure: packageMeasure(pack, unit).label,
      );

/// Preço de uma quantidade, ou `null` se o preço não foi cadastrado.
String? itemTotal(String quantity, Package? pack, String? price) => price == null
    ? null
    : fromCents(divideToEven(toCents(price) * toParts(quantity), _sizeOf(pack)));

/// Quanto sai cada unidade do estoque, para comparar embalagens diferentes.
String? unitPrice(Offer offer) => itemTotal('1', offer.package, offer.price);

/// Soma dos itens, ou `null` se falta o preço ou a quantidade de algum.
String? _sum(Iterable<String?> totals) =>
    totals.contains(null) ? null : sumAmounts(totals.nonNulls);

String? linesTotal(Iterable<OrderLine> lines) =>
    _sum(lines.map((line) => itemTotal(line.quantity, line.package, line.price)));

String? orderedTotal(Iterable<OrderedItem> items) =>
    _sum(items.map((item) => itemTotal(item.quantity, item.package, item.price)));

String? suggestedTotal(Iterable<SuggestedItem> items) => _sum(
  items.map(
    (item) => switch (item.quantity) {
      final quantity? => itemTotal(quantity, item.offer?.package, item.offer?.price),
      null => null,
    },
  ),
);

String withFreight(String subtotal, String? freight) => sumAmounts([subtotal, ?freight]);

/// Quanto falta para o pedido chegar ao valor mínimo do fornecedor. `null` se já chega.
String? missingToMinimum(String subtotal, String? minOrder) {
  if (minOrder == null) return null;
  final missing = toCents(minOrder) - toCents(subtotal);
  return missing > BigInt.zero ? fromCents(missing) : null;
}

/// Quem vende mais barato por unidade do estoque, se dois ou mais têm preço.
Offer? cheapest(Iterable<Offer> offers) {
  final priced = offers.where((offer) => offer.price != null).toList();
  if (priced.length < 2) return null;
  return priced.reduce(
    (best, offer) =>
        toCents(offer.price!) * _sizeOf(best.package) <
            toCents(best.price!) * _sizeOf(offer.package)
        ? offer
        : best,
  );
}

/// "2 × caixa (12 un cada)" ou, sem embalagem, "24 un".
String formatOrdered(String quantity, Unit unit, Package? pack) {
  if (pack == null) return formatStock(quantity, unit);
  final count = fromParts(divideToEven(toParts(quantity) * _one, toParts(pack.quantity)));
  final each = formatStock(pack.quantity, unit);
  return '${_countOf(count, pack.name)} ($each${count == '1' ? '' : ' cada'})';
}

/// "2 × caixa".
String _countOf(String count, String name) =>
    '${formatStock(count, Unit.unit).split('\u00A0').first} × $name';

/// O mínimo que o fornecedor vende, como "2 × caixa" ou "5 kg", ou `null`.
String? formatMinimum(Offer offer, Unit unit) => switch (offer.minQuantity) {
  final minimum? => switch (offer.package) {
    final pack? => _countOf(minimum, pack.name),
    null => formatStock(minimum, unit),
  },
  null => null,
};

/// "em 3 dias".
String formatDelivery(int days) => switch (days) {
  0 => 'no mesmo dia',
  1 => 'em 1 dia',
  _ => 'em $days dias',
};
