import 'api/models.dart';
import 'api/workspace.dart';
import 'format.dart';
import 'purchases.dart';
import 'stock.dart';
import 'vehicles.dart';

/// Na ordem em que aparecem.
enum NoticeGroup {
  missing('Em falta'),
  low('Estoque acabando'),
  vehicle('Trocas nos veículos'),
  production('Produção sugerida'),
  purchase('Compras para você aprovar'),
  late('Compras atrasadas'),
  registry('Cadastros para conferir');

  const NoticeGroup(this.title);

  final String title;
}

/// O que pede uma ação da pessoa. Some sozinho quando ela resolve. Só os últimos campos dizem onde
/// se resolve.
class Notice {
  const Notice({
    required this.group,
    required this.title,
    required this.text,
    this.product,
    this.suggested,
    this.order,
    this.vehicle,
    this.part,
  });

  final NoticeGroup group;
  final String title;
  final String text;
  final Product? product;
  final SuggestedOrder? suggested;
  final PurchaseOrder? order;
  final Vehicle? vehicle;

  /// O que trocar no veículo.
  final VehiclePart? part;
}

List<Notice> noticesOf(Workspace workspace, DateTime today) => buildNotices(
  // O que está desligado para a empresa não avisa.
  catalog: workspace.hasStock ? workspace.catalog : const [],
  contacts: workspace.contacts,
  orders: workspace.hasStock ? workspace.purchaseOrders : const [],
  vehicles: workspace.vehicles,
  today: today,
);

/// Os mesmos avisos da web (`notices.ts`). `contacts` tem só os ativos e `orders`, só os que ainda não
/// chegaram.
List<Notice> buildNotices({
  required List<Product> catalog,
  required List<Contact> contacts,
  required List<PurchaseOrder> orders,
  required DateTime today,
  List<Vehicle> vehicles = const [],
}) {
  final (orders: suggested, :productions) = replenish(catalog, partNeeds(vehicles));
  final toMake = {for (final item in productions) item.product.id};
  // O que se faz já vem com a quantidade sugerida, logo abaixo.
  final stock = [
    for (final product in catalog)
      if (!toMake.contains(product.id)) ?_stockNotice(product),
  ];
  final active = {for (final contact in contacts) contact.id};
  final inVehicles = {
    for (final vehicle in vehicles)
      for (final part in vehicle.parts) ?part.product?.id,
  };
  return [
    ...stock.where((notice) => notice.group == NoticeGroup.missing),
    ...stock.where((notice) => notice.group == NoticeGroup.low),
    for (final (:vehicle, :part) in dueParts(vehicles))
      Notice(
        group: NoticeGroup.vehicle,
        title: '${part.name}, ${vehicle.name}',
        text: '${part.wear}.',
        vehicle: vehicle,
        part: part,
      ),
    ...productions.map(_productionNotice),
    ...suggested.map(_purchaseNotice),
    for (final order in orders) ?_lateNotice(order, catalog, today),
    for (final product in catalog)
      if (_problems(product, catalog, active, inVehicles) case final problems
          when problems.isNotEmpty)
        Notice(
          group: NoticeGroup.registry,
          title: product.name,
          text: problems.join(' '),
          product: product,
        ),
    // Sem o combustível, o custo por km e o lucro das viagens não saem.
    for (final vehicle in vehicles)
      if (vehicle.costPerKm == null)
        Notice(
          group: NoticeGroup.registry,
          title: vehicle.name,
          text:
              'Falta quantos km faz por litro ou o preço do combustível: sem isso, não há custo '
              'por km.',
          vehicle: vehicle,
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
List<String> _problems(
  Product product,
  List<Product> catalog,
  Set<String> activeContacts,
  Set<String> inVehicles,
) {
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
    if (isBought && product.forSale && product.tracksStock && product.stock == null)
      'É vendido, mas você ainda não disse quanto tem em estoque.',
    if (!product.forSale &&
        usersOf(catalog, product.id).isEmpty &&
        !inVehicles.contains(product.id))
      'Não é vendido nem está em nenhuma ficha técnica ou veículo.',
  ];
}
