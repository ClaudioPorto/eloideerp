import 'api/models.dart';
import 'format.dart';
import 'stock.dart';

/// O que um pedido leva de um produto: a quantidade, na unidade do estoque, e como o fornecedor vende
/// no dia.
typedef OrderLine = ({String productId, String quantity, Package? package, String? price});

/// Item de um pedido sugerido, com a oferta do fornecedor escolhido. Sem quantidade, a pessoa é quem
/// diz quanto.
typedef SuggestedItem = ({Product product, Offer? offer, String? quantity});

/// O que o sistema sugere comprar de um fornecedor.
typedef SuggestedOrder = ({Option? supplier, List<SuggestedItem> items});

/// O que o sistema sugere fazer. Sem quantidade, a pessoa é quem diz quanto.
typedef SuggestedProduction = ({Product product, String? quantity});

/// O que comprar, um pedido por fornecedor, e o que fazer.
typedef Replenishment = ({List<SuggestedOrder> orders, List<SuggestedProduction> productions});

/// A mesma regra da web: entra o que falta, acabou ou chegou à hora de repor, contando o que está a
/// caminho e o que `demands` vai gastar. A quantidade volta ao estoque ideal. O que tem receita se
/// faz, e o que essa produção gasta também entra na conta do que comprar. A compra sobe até fechar as
/// embalagens. Cada item vai para o fornecedor principal ou, com `focus`, para o melhor no que pesa
/// mais entre os de `active`; se ninguém tem preço ou nota, continua com o principal.
Replenishment replenish(
  Iterable<Product> products, [
  List<Need> demands = const [],
  Focus? focus,
  Set<String>? active,
]) {
  final spent = <String, BigInt>{};
  void spend(String id, BigInt parts) => spent[id] = (spent[id] ?? BigInt.zero) + parts;
  for (final (:productId, :quantity) in demands) {
    spend(productId, toParts(quantity));
  }

  final orders = <String?, SuggestedOrder>{};
  final productions = <SuggestedProduction>[];
  for (final product in _usersFirst(products)) {
    final Product(:id, :unit, :stock, :recipe) = product;
    final asked = spent[id] ?? BigInt.zero;
    final used = unit.isWhole && !product.isService ? wholeUnits(asked) : asked;
    final left = toParts(stock ?? '0') + toParts(product.onOrder) - used;
    final refill = _refillOf(product, left);
    if (refill == null) continue;
    final Option? supplier =
        (focus == null
            ? null
            : bestOffer(
                product.suppliers.where((offer) => active?.contains(offer.id) ?? true),
                focus,
              )) ??
        product.supplier;
    final offer = recipe == null ? offerOf(product, supplier?.id) : null;
    final quantity = refill > BigInt.zero ? toBuy(fromParts(refill), unit, offer) : null;
    final isStocked = stock != null && !product.archived;
    if (recipe != null && quantity != null) {
      for (final need in needsOf(recipe, isStocked ? toParts(quantity) : refill)) {
        spend(need.productId, need.parts);
      }
    }
    if (!isStocked) continue;
    if (recipe != null) {
      productions.add((product: product, quantity: quantity));
      continue;
    }
    orders.putIfAbsent(supplier?.id, () => (supplier: supplier, items: [])).items.add((
      product: product,
      offer: offer,
      quantity: quantity,
    ));
  }
  final position = {for (final (index, product) in products.indexed) product.id: index};
  int byList(Product a, Product b) => position[a.id]!.compareTo(position[b.id]!);
  for (final order in orders.values) {
    order.items.sort((a, b) => byList(a.product, b.product));
  }
  return (
    productions: productions..sort((a, b) => byList(a.product, b.product)),
    // Quem não tem fornecedor fica por último.
    orders: orders.values.toList()
      ..sort(
        (a, b) => switch ((a.supplier, b.supplier)) {
          (final a?, final b?) => a.name.toLowerCase().compareTo(b.name.toLowerCase()),
          (null, _) => 1,
          _ => -1,
        },
      ),
  );
}

/// Quanto falta para o ideal, se `left`, o que vai sobrar, pede para repor; senão, `null`. Do que não
/// tem estoque controlado, só o que foi pedido: ele é feito na hora.
BigInt? _refillOf(Product product, BigInt left) {
  if (product.stock == null || product.archived) return left.isNegative ? -left : null;
  final levels = levelsOf(product);
  final (:reorderAt, :ideal) = levels ?? (reorderAt: BigInt.zero, ideal: BigInt.zero);
  if (left > reorderAt) return null;
  // Zerado não pede nada se já há um pedido a caminho, ou se é feito na hora de vender.
  final canWait = !isZero(product.onOrder) || (product.recipe != null && levels == null);
  if (left == BigInt.zero && reorderAt == BigInt.zero && canWait) return null;
  return ideal - left;
}

/// Quem usa um item vem antes dele, para o gasto já estar somado na vez dele.
Iterable<Product> _usersFirst(Iterable<Product> products) {
  final byId = {for (final product in products) product.id: product};
  final seen = <String>{};
  final ordered = <Product>[];
  void visit(String id) {
    final product = byId[id];
    if (product == null || !seen.add(id)) return;
    for (final item in product.recipe?.items ?? const <Need>[]) {
      visit(item.productId);
    }
    ordered.add(product);
  }

  byId.keys.forEach(visit);
  return ordered.reversed;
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
    null => unit.isWhole ? _one : toParts('0.001'),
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

/// O que pesa mais na hora de escolher o fornecedor.
enum Focus {
  price('Menor preço'),
  quality('Melhor qualidade');

  const Focus(this.label);

  final String label;

  bool _isKnown(Offer offer) => switch (this) {
    price => offer.price != null,
    quality => offer.quality != null,
  };
}

/// O que cada nota quer dizer, da melhor para a pior.
const qualities = {5: 'Ótima', 4: 'Muito boa', 3: 'Boa', 2: 'Regular', 1: 'Ruim'};

/// O mais barato por unidade do estoque vem antes, e quem não tem preço, por último.
int _byPrice(Offer a, Offer b) => switch ((a.price, b.price)) {
  (final one?, final other?) => (toCents(one) * _sizeOf(b.package)).compareTo(
    toCents(other) * _sizeOf(a.package),
  ),
  (null, null) => 0,
  (null, _) => 1,
  _ => -1,
};

/// A melhor nota vem antes, e quem não tem nota, por último.
int _byQuality(Offer a, Offer b) => (b.quality ?? 0).compareTo(a.quality ?? 0);

/// Do melhor para o pior no que pesa mais. O outro critério desempata e, depois dele, o nome.
List<Offer> rankOffers(Iterable<Offer> offers, Focus focus) {
  final [first, second] = focus == Focus.price ? [_byPrice, _byQuality] : [_byQuality, _byPrice];
  return offers.toList()..sort((a, b) {
    for (final compare in [first, second]) {
      if (compare(a, b) case final order when order != 0) return order;
    }
    return a.name.toLowerCase().compareTo(b.name.toLowerCase());
  });
}

/// O melhor no que pesa mais, ou `null` se ninguém tem preço ou nota.
Offer? bestOffer(Iterable<Offer> offers, Focus focus) =>
    rankOffers(offers.where(focus._isKnown), focus).firstOrNull;

/// O melhor entre dois ou mais que dá para comparar.
Offer? winner(Iterable<Offer> offers, Focus focus) =>
    offers.where(focus._isKnown).length < 2 ? null : bestOffer(offers, focus);

/// Quanto `offer` cobra a mais que `other` por unidade do estoque, ou `null` se não é mais caro.
String? extraPrice(Offer offer, Offer other) => switch ((unitPrice(offer), unitPrice(other))) {
  (final more?, final less?) when toCents(more) > toCents(less) => fromCents(
    toCents(more) - toCents(less),
  ),
  _ => null,
};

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
