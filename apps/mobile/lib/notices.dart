import 'api/models.dart';
import 'api/workspace.dart';
import 'format.dart';
import 'purchases.dart';
import 'stock.dart';

/// Na ordem em que aparecem.
enum NoticeGroup {
  missing('Em falta'),
  low('Estoque acabando'),
  production('Produção sugerida'),
  purchase('Compras para você aprovar'),
  late('Compras atrasadas'),
  registry('Cadastros para conferir');

  const NoticeGroup(this.title);

  final String title;
}

/// O que pede uma ação da pessoa. Some sozinho quando ela resolve. Só um dos três últimos campos diz
/// onde se resolve.
class Notice {
  const Notice({
    required this.group,
    required this.title,
    required this.text,
    this.product,
    this.suggested,
    this.order,
  });

  final NoticeGroup group;
  final String title;
  final String text;
  final Product? product;
  final SuggestedOrder? suggested;
  final PurchaseOrder? order;
}

List<Notice> noticesOf(Workspace workspace, DateTime today) => buildNotices(
  catalog: workspace.catalog,
  contacts: workspace.contacts,
  orders: workspace.purchaseOrders,
  today: today,
);

/// Os mesmos avisos da web (`notices.ts`). `contacts` tem só os ativos e `orders`, só os que ainda não
/// chegaram.
List<Notice> buildNotices({
  required List<Product> catalog,
  required List<Contact> contacts,
  required List<PurchaseOrder> orders,
  required DateTime today,
}) {
  final (orders: suggested, :productions) = replenish(catalog);
  final toMake = {for (final item in productions) item.product.id};
  // O que se faz já vem com a quantidade sugerida, logo abaixo.
  final stock = [
    for (final product in catalog)
      if (!toMake.contains(product.id)) ?_stockNotice(product),
  ];
  final active = {for (final contact in contacts) contact.id};
  return [
    ...stock.where((notice) => notice.group == NoticeGroup.missing),
    ...stock.where((notice) => notice.group == NoticeGroup.low),
    ...productions.map(_productionNotice),
    ...suggested.map(_purchaseNotice),
    for (final order in orders) ?_lateNotice(order, catalog, today),
    for (final product in catalog)
      if (_problems(product, catalog, active) case final problems when problems.isNotEmpty)
        Notice(
          group: NoticeGroup.registry,
          title: product.name,
          text: problems.join(' '),
          product: product,
        ),
  ];
}

Notice? _stockNotice(Product product) {
  final alert = stockAlert(product);
  if (alert == null) return null;
  final stock = toParts(product.stock!);
  return Notice(
    group: stock > BigInt.zero ? NoticeGroup.low : NoticeGroup.missing,
    title: product.name,
    text: '${[alert, ?onTheWay(product)].join(', ')}.',
    product: product,
  );
}

Notice _productionNotice(SuggestedProduction production) {
  final (:product, :quantity) = production;
  return Notice(
    group: NoticeGroup.production,
    title: product.name,
    text: [
      if (stockAlert(product) case final alert?) '${[alert, ?onTheWay(product)].join(', ')}.',
      quantity == null
          ? 'Diga quanto quer fazer.'
          : 'Sugestão: fazer ${formatStock(quantity, product.unit)}.',
    ].join(' '),
    product: product,
  );
}

Notice _purchaseNotice(SuggestedOrder order) {
  final names = order.items.map((item) => item.product.name).join(', ');
  final total = suggestedTotal(order.items);
  return Notice(
    group: NoticeGroup.purchase,
    title: switch (order.supplier) {
      final supplier? => 'Comprar de ${supplier.name}',
      null => 'Comprar sem fornecedor definido',
    },
    text: total == null ? '$names.' : '$names. Previsto: ${formatReais(total)}.',
    suggested: order,
  );
}

/// Passou do prazo do item mais demorado. Sem prazo cadastrado, não há como saber.
Notice? _lateNotice(PurchaseOrder order, List<Product> catalog, DateTime today) {
  final ids = {for (final item in order.items) item.productId};
  final days = [
    for (final product in catalog)
      if (ids.contains(product.id)) ?offerOf(product, order.supplier?.id)?.deliveryDays,
  ];
  if (days.isEmpty) return null;
  final longest = days.reduce((a, b) => a > b ? a : b);
  final made = todayInBrazil(order.createdAt);
  final expected = DateTime(made.year, made.month, made.day + longest);
  if (!expected.isBefore(today)) return null;
  return Notice(
    group: NoticeGroup.late,
    title: '${order.name}, ${order.supplier!.name}',
    text: 'Devia ter chegado em ${formatDate(toApiDate(expected))}.',
    order: order,
  );
}

/// Tudo o que há para conferir em um cadastro.
List<String> _problems(Product product, List<Product> catalog, Set<String> activeContacts) {
  if (product.archived) return const [];
  final used = {for (final item in product.recipe?.items ?? const <Need>[]) item.productId};
  final inactive = [
    for (final item in catalog)
      if (item.archived && used.contains(item.id)) item.name,
  ];
  final isBought = !product.isService && product.recipe == null;
  final supplier = product.supplier;
  return [
    if (inactive.isNotEmpty) 'A ficha técnica usa cadastro inativo: ${inactive.join(', ')}.',
    if (isBought && product.stock != null && supplier == null)
      'Sem fornecedor: as compras não sabem de quem pedir.',
    if (supplier != null && !activeContacts.contains(supplier.id))
      'O fornecedor ${supplier.name} está inativo.',
    if (isBought && product.forSale && product.stock == null)
      'É vendido, mas você ainda não disse quanto tem em estoque.',
    if (!product.forSale && usersOf(catalog, product.id).isEmpty)
      'Não é vendido nem está em nenhuma ficha técnica.',
  ];
}
