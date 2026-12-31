import 'package:uuid/uuid.dart';

import '../driver/shift.dart';
import '../format.dart';
import '../offline/operation.dart';
import '../offline/projection.dart';
import '../offline/sync_service.dart';
import '../purchases.dart';
import '../setup/setup.dart' show SetupData;
import '../stock.dart';
import '../vehicles.dart';
import 'api_client.dart';
import 'models.dart';

/// O que falta para usar o app. A empresa é cadastrada aqui mesmo; o resto se resolve no site.
enum Blocker {
  noCompany('Cadastre sua empresa', 'São algumas perguntas, uma de cada vez.'),
  noContract(
    'Sua conta está sem contrato ativo',
    'Nada foi apagado: com um contrato novo, tudo volta como estava.',
  ),
  noFinancial(
    'O financeiro não está liberado para você',
    'Ele depende do contrato e aparece só para quem cadastrou a empresa.',
  );

  const Blocker(this.title, this.text);

  final String title;
  final String text;
}

/// O que se informa em um cadastro. `price` nulo: muda a cada venda. `minStock` nulo: sem aviso.
typedef ProductData = ({
  String name,
  ProductKind type,
  bool forSale,
  String? price,
  String? cost,
  bool tracksStock,
  Unit unit,
  Content? content,
  String? literWeight,
  String? minStock,
});

/// Como um fornecedor vende um produto. O que não se sabe fica nulo.
typedef SupplierTerms = ({
  Package? package,
  String? price,
  String? minQuantity,
  int? deliveryDays,
  int? quality,
});

/// O que aconteceu com o estoque. `code` é o valor usado pela API.
enum StockChange {
  entry('ENTRY', 'Chegou', 'Comprei ou recebi', 'Quanto chegou?'),
  count('COUNT', 'Contei', 'O total que tenho', 'Quanto tem agora?'),
  loss('LOSS', 'Saiu ou perdi', 'Estragou, usei ou dei', 'Quanto saiu?');

  const StockChange(this.code, this.label, this.hint, this.question);

  final String code;
  final String label;
  final String hint;
  final String question;
}

/// O valor de uma compra que chegou: já pago em `accountId` ou a pagar a partir de `dueDate`.
typedef PurchaseExpense = ({
  String categoryId,
  String amount,
  DateTime purchaseDate,
  String? accountId,
  String? dueDate,
  int installments,
  String? cardId,
});

/// Quem entrou e a empresa em uso, como estão no aparelho. Só decide o que mostrar: quem autoriza
/// é a API. Os registros devolvem `true` se a API já recebeu, ou `false` se ainda serão enviados.
class Workspace {
  const Workspace._({
    required this.sync,
    required this.name,
    required this.email,
    this.companyId = '',
    this.companyName = '',
    this.summary,
    this.accounts = const [],
    this.cards = const [],
    this.categories = const [],
    this.contacts = const [],
    this.catalog = const [],
    this.purchaseOrders = const [],
    this.vehicles = const [],
    this.shifts = const [],
    this.goal,
    this.hasVehicles = true,
    this.hasStock = true,
    this.blocker,
    this.setup,
  });

  final SyncService sync;
  final String name;
  final String email;
  final String companyId;
  final String companyName;

  /// `null` só quando há um `blocker`.
  final Summary? summary;
  final List<Account> accounts;
  final List<CreditCard> cards;
  final List<Option> categories;
  final List<Contact> contacts;

  /// Tudo o que está cadastrado, também o que não se vende e os arquivados, que uma ficha técnica pode usar.
  final List<Product> catalog;

  /// Os que ainda não chegaram, do mais novo para o mais antigo.
  final List<PurchaseOrder> purchaseOrders;

  /// Os ativos, com o principal em primeiro.
  final List<Vehicle> vehicles;

  /// Só no app de quem dirige: os do mês e o aberto, do mais novo para o mais antigo.
  final List<Shift> shifts;

  /// `null` fora do app de quem dirige.
  final Goal? goal;

  /// O que o ramo da empresa usa ou a pessoa ligou no site. O app de quem dirige mostra sempre.
  final bool hasVehicles;
  final bool hasStock;
  final Blocker? blocker;

  /// O que já está cadastrado, para saber se falta algo essencial. `null` se há um `blocker` ou se
  /// a cópia é de um app mais antigo, que não guardava a atividade da empresa.
  final SetupData? setup;

  /// O que se vende.
  List<Product> get products => [
    for (final product in catalog)
      if (!product.archived && product.forSale) product,
  ];

  /// O que tem o estoque controlado. Vazia se o estoque está desligado.
  List<Product> get supplies => [
    for (final product in catalog)
      if (hasStock && !product.archived && !product.isService && product.tracksStock) product,
  ];

  /// Monta a empresa a partir de `snapshot`, com o que ainda não foi enviado.
  factory Workspace.fromSnapshot(
    Json snapshot, {
    required SyncService sync,
    required Iterable<Operation> operations,
  }) {
    final Json me = snapshot['me'];
    final blocker = snapshot['blocker'];
    if (blocker != null) {
      return Workspace._(
        sync: sync,
        name: me['name'],
        email: me['email'],
        blocker: Blocker.values.byName(blocker),
      );
    }
    final Json company = snapshot['company'];
    final establishments = (company['establishments'] as List).cast<Json>();
    final driving = snapshot['driverShifts'] != null;
    bool shows(String feature) => driving || !_disabled(company).contains(feature);
    final hasVehicles = shows('VEHICLES');
    final data = project(snapshot, operations, todayInBrazil());
    return Workspace._(
      sync: sync,
      name: me['name'],
      email: me['email'],
      companyId: company['id'],
      companyName: establishments.firstOrNull?['tradeName'] ?? company['legalName'],
      summary: Summary.fromJson(data),
      accounts: Account.list(data['accounts']),
      cards: CreditCard.list(data['cards']),
      categories: Option.categories(data['categories']),
      contacts: Contact.list(data['contacts']),
      catalog: Product.list(data['products']),
      purchaseOrders: PurchaseOrder.list(data['purchaseOrders']),
      vehicles: hasVehicles ? Vehicle.list(data['vehicles']) : const [],
      hasVehicles: hasVehicles,
      hasStock: shows('STOCK'),
      setup: company['activities'] == null
          ? null
          : SetupData.fromJson({
              ...data,
              'hasFinancial': true,
              'revenueCategories': data['revenue']?['categories'],
            }),
      shifts: Shift.list(data['driverShifts']),
      goal: switch (data['driverGoal']) {
        final Json goal => Goal.fromJson(goal),
        _ => null,
      },
    );
  }

  /// Os dados guardados por uma versão anterior do app não dizem: nada fica escondido.
  static Set<String> _disabled(Json company) => {
    for (final item in (company['features'] as List? ?? const []).cast<Json>())
      if (item['enabled'] == false) item['feature'] as String,
  };

  /// Lê da API tudo o que o app usa, para funcionar depois sem internet. `me` já foi lido.
  static Future<Json> fetch(ApiClient api, Json me, DateTime today, {bool driving = false}) async {
    Json blocked(Blocker blocker) => {'me': me, 'blocker': blocker.name};

    final memberships = (me['memberships'] as List).cast<Json>();
    if (memberships.isEmpty) return blocked(Blocker.noCompany);
    final Json contract = await api.get('contract');
    final capabilities = contract['capabilities'] as List;
    if (!capabilities.contains('COMPANY')) return blocked(Blocker.noContract);
    final isOwner = memberships.any(
      (item) => item['tenantId'] == me['activeTenantId'] && item['role'] == 'OWNER',
    );
    if (!isOwner || !capabilities.contains('FINANCIAL')) return blocked(Blocker.noFinancial);

    final companies = (await api.get('companies') as List).cast<Json>();
    if (companies.isEmpty) return blocked(Blocker.noCompany);
    final company = companies.first;
    final path = 'companies/${company['id']}';
    final date = toApiDate(today);
    final month = date.substring(0, 7);
    final fiscal = !driving && capabilities.contains('FISCAL');
    final requests = {
      'result': api.get('$path/financial-result?month=$month'),
      'cashFlow': api.get('$path/financial-cash-flow?month=$month'),
      'titles': api.get('$path/financial-titles'),
      'entries': api.get('$path/financial-entries?month=$month'),
      'accounts': api.get('$path/financial-accounts'),
      'cards': api.get('$path/credit-cards'),
      'categories': api.get('$path/financial-categories'),
      'contacts': api.get('$path/contacts').then(_withoutDetails),
      'products': api.get('$path/products'),
      'vehicles': api.get('$path/vehicles'),
      if (driving) ...{
        'driverShifts': api.get('$path/driver-shifts?month=$month'),
        'driverGoal': api.get('$path/driver-goal'),
      } else ...{
        'quotes': api.get('$path/quotes?status=OPEN').then(_openQuotes),
        'purchaseOrders': api.get('$path/purchase-orders').then(_openOrders),
      },
      if (fiscal) 'revenue': api.get('$path/gross-revenue?year=${today.year}'),
      if (fiscal) 'obligations': _obligations(api, path, today),
    };
    final answers = await Future.wait(requests.values);
    return {
      'me': me,
      'company': company,
      'today': date,
      ...Map.fromIterables(requests.keys, answers),
    };
  }

  /// Documento, e-mail e telefone não ficam no aparelho.
  static List<Json> _withoutDetails(dynamic contacts) => [
    for (final contact in (contacts as List).cast<Json>())
      {
        'id': contact['id'],
        'name': contact['name'],
        'minOrder': contact['minOrder'],
        'freight': contact['freight'],
        'archived': contact['archived'],
      },
  ];

  static List<Json> _openQuotes(dynamic quotes) => [
    for (final quote in (quotes as List).cast<Json>())
      {
        ...quote,
        'contact': {'id': quote['contact']['id'], 'name': quote['contact']['name']},
      },
  ];

  static List<Json> _openOrders(dynamic orders) => [
    for (final order in (orders as List).cast<Json>())
      if (order['status'] == 'OPEN') order,
  ];

  static Future<List<Json>> _obligations(ApiClient api, String path, DateTime today) async {
    final years = await Future.wait([
      for (final year in Obligation.yearsToLoad(today)) api.get('$path/mei-obligations?year=$year'),
    ]);
    return years
        .expand((items) => (items as List).cast<Json>())
        .where(
          (item) =>
              (item['dueDate'] as String).startsWith('${today.year}-') ||
              Obligation.fromJson(item).isNear(today),
        )
        .toList();
  }

  String get _company => 'companies/$companyId';

  /// Guarda o registro e tenta enviar. Devolve se a API já o recebeu.
  Future<bool> _submit(
    OperationType type,
    String path,
    Json body, {
    required String title,
    String? amount,
    String? id,
  }) => sync.submit(
    Operation(
      id: id ?? body['id'],
      user: email,
      type: type,
      method: type.method,
      path: '$_company/$path',
      body: body,
      title: title,
      amount: amount,
      createdAt: DateTime.now(),
    ),
  );

  /// Cliente ou fornecedor. Só o nome é obrigatório; o resto pode ir vazio. O pedido mínimo e o frete
  /// só existem em um fornecedor.
  Future<Contact> createContact({
    required String name,
    required String document,
    required String phone,
    required String email,
    String? minOrder,
    String? freight,
  }) async {
    final id = const Uuid().v4();
    await _submit(OperationType.contact, 'contacts', {
      'id': id,
      'name': name,
      'document': document,
      'phone': phone,
      'email': email,
      'minOrder': minOrder,
      'freight': freight,
    }, title: name);
    return Contact(id: id, name: name, minOrder: minOrder, freight: freight);
  }

  /// Produto ou serviço. `supplierId` é o fornecedor principal.
  Future<(Product, bool)> createProduct(ProductData data, {String? supplierId}) async {
    final id = const Uuid().v4();
    final sent = await _submit(OperationType.product, 'products', {
      'id': id,
      ..._productData(data),
      'supplierId': supplierId,
    }, title: data.name);
    final product = Product(
      id: id,
      name: data.name,
      type: data.type,
      forSale: data.forSale,
      price: data.price,
      cost: data.cost,
      tracksStock: data.tracksStock,
      unit: data.unit,
      content: data.content,
      literWeight: data.literWeight,
      minStock: data.minStock,
    );
    return (product, sent);
  }

  /// Muda o cadastro. Os orçamentos que já existem ficam como estão.
  Future<bool> editProduct(Product product, ProductData data, {required bool archived}) => _submit(
    OperationType.productEdit,
    'products/${product.id}',
    {..._productData(data), 'archived': archived},
    id: const Uuid().v4(),
    title: 'Edição: ${product.name}',
  );

  static Json _productData(ProductData data) => {
    'kind': data.type.code,
    'forSale': data.forSale,
    'name': data.name,
    'price': data.price,
    'cost': data.cost,
    'tracksStock': data.tracksStock,
    'unit': data.unit.code,
    'content': switch (data.content) {
      (:final quantity, :final unit) => {'quantity': quantity, 'unit': unit.code},
      null => null,
    },
    'literWeight': data.literWeight,
    'minStock': data.minStock,
  };

  /// Põe um fornecedor na lista do produto ou muda como ele vende. O primeiro vira o principal.
  Future<bool> saveSupplier(Product product, Option supplier, SupplierTerms terms) => _submit(
    OperationType.supplierTerms,
    'products/${product.id}/suppliers/${supplier.id}',
    {
      'package': _packageJson(terms.package),
      'price': terms.price,
      'minQuantity': terms.minQuantity,
      'deliveryDays': terms.deliveryDays,
      'quality': terms.quality,
    },
    id: const Uuid().v4(),
    title: 'Fornecedor: ${supplier.name}, ${product.name}',
  );

  /// Tira da lista do produto. O cadastro do fornecedor continua.
  Future<bool> removeSupplier(Product product, Option supplier) => _submit(
    OperationType.supplierRemoval,
    'products/${product.id}/suppliers/${supplier.id}',
    {},
    id: const Uuid().v4(),
    title: 'Tirar fornecedor: ${supplier.name}, ${product.name}',
  );

  /// Os pedidos sugeridos passam a ser com ele.
  Future<bool> makeMainSupplier(Product product, Option supplier) => _submit(
    OperationType.productEdit,
    'products/${product.id}',
    {'supplierId': supplier.id},
    id: const Uuid().v4(),
    title: 'Fornecedor principal: ${supplier.name}, ${product.name}',
  );

  static Json? _packageJson(Package? pack) =>
      pack == null ? null : {'name': pack.name, 'quantity': pack.quantity};

  /// Troca a ficha técnica inteira.
  Future<bool> saveRecipe(Product product, Recipe recipe) => _submit(
    OperationType.recipe,
    'products/${product.id}/recipe',
    {'yield': recipe.makes, 'items': _items(recipe.items)},
    id: const Uuid().v4(),
    title: 'Ficha técnica: ${product.name}',
  );

  Future<bool> removeRecipe(Product product) => _submit(
    OperationType.recipeRemoval,
    'products/${product.id}/recipe',
    {},
    id: const Uuid().v4(),
    title: 'Apagar ficha técnica: ${product.name}',
  );

  Future<bool> moveStock(
    Product product,
    StockChange change, {
    required String id,
    required String quantity,
    required String note,
  }) => _submit(OperationType.stockMovement, 'products/${product.id}/stock-movements', {
    'id': id,
    'kind': change.code,
    'quantity': quantity,
    'note': note.isEmpty ? null : note,
  }, title: 'Estoque: ${product.name}, ${formatStock(quantity, product.unit)}');

  /// Gasta o que a ficha técnica pede e soma o que foi feito.
  Future<bool> produce(Product product, {required String id, required String quantity}) => _submit(
    OperationType.production,
    'products/${product.id}/productions',
    {'id': id, 'quantity': quantity},
    title: 'Produção: ${product.name}, ${formatStock(quantity, product.unit)}',
  );

  /// Guarda um pedido de compra. Nada é enviado ao fornecedor.
  Future<bool> createPurchaseOrder({
    required String id,
    required String? supplierId,
    required String notes,
    required List<OrderLine> items,
    String? freight,
  }) => _submit(OperationType.purchaseOrder, 'purchase-orders', {
    'id': id,
    'contactId': supplierId,
    'notes': notes,
    'freight': freight,
    'items': [
      for (final (:productId, :quantity, :package, :price) in items)
        {
          'productId': productId,
          'quantity': quantity,
          'package': _packageJson(package),
          'price': price,
        },
    ],
  }, title: 'Pedido de compra novo');

  /// Soma no estoque o que chegou e, com `expense`, registra a despesa.
  Future<bool> receivePurchaseOrder(
    PurchaseOrder order, {
    required String id,
    required List<Need> items,
    required PurchaseExpense? expense,
  }) => _submit(
    OperationType.purchaseReceipt,
    'purchase-orders/${order.id}/receipt',
    {'items': _items(items), 'expense': _expenseJson(id, expense)},
    id: id,
    title: 'Chegada: ${order.name}',
    amount: expense?.amount,
  );

  static Json? _expenseJson(String id, PurchaseExpense? expense) => expense == null
      ? null
      : {
          'id': id,
          'categoryId': expense.categoryId,
          'amount': expense.amount,
          'purchaseDate': toApiDate(expense.purchaseDate),
          'payment': expense.accountId != null
              ? {'when': 'NOW', 'accountId': expense.accountId}
              : {
                  'when': 'LATER',
                  'dueDate': expense.dueDate,
                  'installments': expense.installments,
                  'cardId': expense.cardId,
                },
        };

  /// Anota o km e, com `refuel` ou `replacement`, o que foi feito. Com `expense`, registra a despesa
  /// inteira, no dia dela.
  Future<bool> recordVehicleLog(
    Vehicle vehicle, {
    required String id,
    required String kind,
    required String name,
    required DateTime date,
    required int odometer,
    ({String fuel, String liters, String amount})? refuel,
    ({String partId, String? unitCost})? replacement,
    PurchaseExpense? expense,
  }) => _submit(
    OperationType.vehicleLog,
    'vehicles/${vehicle.id}/logs',
    {
      'id': id,
      'kind': kind,
      'date': toApiDate(date),
      'odometer': odometer,
      if (refuel != null) ...{
        'fuel': refuel.fuel,
        'liters': refuel.liters,
        'amount': refuel.amount,
      },
      if (replacement != null) ...{'partId': replacement.partId, 'unitCost': ?replacement.unitCost},
      if (expense != null) 'expense': _expenseJson(id, expense),
    },
    title: '$name, ${vehicle.name}',
    amount: refuel?.amount ?? expense?.amount,
  );

  /// `odometer` é o km do painel na saída.
  Future<bool> openShift(
    Vehicle vehicle, {
    required String id,
    required DateTime startedAt,
    required int odometer,
    required Fuel fuel,
  }) => _submit(OperationType.driverShift, 'driver-shifts', {
    'id': id,
    'vehicleId': vehicle.id,
    'fuel': fuel.code,
    'startedAt': _instant(startedAt),
    'odometer': odometer,
  }, title: 'Início do turno, ${vehicle.name}');

  Future<bool> addTrip(
    Shift shift, {
    required String id,
    required DateTime occurredAt,
    required String amount,
    required int startOdometer,
    required int endOdometer,
  }) => _submit(
    OperationType.driverTrip,
    'driver-shifts/${shift.id}/trips',
    {
      'id': id,
      'occurredAt': _instant(occurredAt),
      'amount': amount,
      'kilometers': '${endOdometer - startOdometer}',
      'endOdometer': endOdometer,
    },
    title: 'Corrida, ${shift.vehicle.name}',
    amount: amount,
  );

  Future<bool> undoTrip(Shift shift, Trip trip) => _submit(
    OperationType.driverTripCancellation,
    'driver-shifts/${shift.id}/trips/${trip.id}/cancellation',
    {},
    id: const Uuid().v4(),
    title: 'Desfazer corrida, ${shift.vehicle.name}',
    amount: trip.amount,
  );

  /// Fecha e registra a receita, já recebida em `accountId` ou a receber em `dueDate`. `income` só é
  /// nulo se não houve corrida. `fuel` é o que mais se usou; sem ele, continua o da abertura.
  Future<bool> closeShift(
    Shift shift, {
    required String id,
    required DateTime endedAt,
    required int odometer,
    Fuel? fuel,
    required ({String categoryId, String? accountId, DateTime? dueDate})? income,
  }) => _submit(
    OperationType.driverShiftClosing,
    'driver-shifts/${shift.id}/closing',
    {
      'id': id,
      'endedAt': _instant(endedAt),
      'odometer': odometer,
      'fuel': ?fuel?.code,
      'income': income == null
          ? null
          : {
              'id': id,
              'categoryId': income.categoryId,
              'saleDate': toApiDate(todayInBrazil(shift.startedAt)),
              'payment': income.accountId != null
                  ? {'when': 'NOW', 'accountId': income.accountId}
                  : {'when': 'LATER', 'dueDate': toApiDate(income.dueDate!), 'installments': 1},
            },
    },
    title: 'Fim do turno, ${shift.vehicle.name}',
    amount: income == null ? null : shift.revenue,
  );

  /// Volta a ficar aberto, para corrigir. A API estorna a receita.
  Future<bool> reopenShift(Shift shift) => _submit(
    OperationType.driverShiftReopening,
    'driver-shifts/${shift.id}/reopening',
    {},
    id: const Uuid().v4(),
    title: 'Reabrir turno, ${shift.vehicle.name}',
  );

  /// Só sem corridas.
  Future<bool> cancelShift(Shift shift) => _submit(
    OperationType.driverShiftCancellation,
    'driver-shifts/${shift.id}/cancellation',
    {},
    id: const Uuid().v4(),
    title: 'Cancelar turno, ${shift.vehicle.name}',
  );

  /// `monthlyIncome` é o que a pessoa quer para ela, além das contas.
  Future<bool> setGoal({required String monthlyIncome, required int daysPerMonth}) => _submit(
    OperationType.driverGoal,
    'driver-goal',
    {'monthlyIncome': monthlyIncome, 'daysPerMonth': daysPerMonth},
    id: const Uuid().v4(),
    title: 'Meta do dia',
  );

  static String _instant(DateTime moment) => moment.toUtc().toIso8601String();

  Future<bool> cancelPurchaseOrder(PurchaseOrder order) => _submit(
    OperationType.purchaseCancellation,
    'purchase-orders/${order.id}/cancellation',
    {},
    id: const Uuid().v4(),
    title: 'Cancelamento: ${order.name}',
  );

  static List<Json> _items(List<Need> items) => [
    for (final (:productId, :quantity) in items) {'productId': productId, 'quantity': quantity},
  ];

  /// `parent` é a categoria que reúne a nova.
  Future<Option> createCategory({required String name, required Kind kind, Option? parent}) async {
    final id = const Uuid().v4();
    await _submit(OperationType.category, 'financial-categories', {
      'id': id,
      'name': name,
      'kind': kind.code,
      if (parent != null) 'parentId': parent.id,
    }, title: 'Categoria $name');
    return Option(id: id, name: Option.subcategoryName(parent, name), kind: kind);
  }

  /// Caixa ou banco. `kind` é o valor usado pela API.
  Future<Account> createAccount({
    required String name,
    required String kind,
    required String openingBalance,
    required DateTime openingDate,
  }) async {
    final id = const Uuid().v4();
    final date = toApiDate(openingDate);
    await _submit(OperationType.account, 'financial-accounts', {
      'id': id,
      'name': name,
      'kind': kind,
      'openingBalance': openingBalance,
      'openingDate': date,
    }, title: name);
    return Account(id: id, name: name, isCash: kind == 'CASH', openingDate: date);
  }

  Future<CreditCard> createCard({
    required String name,
    required int closingDay,
    required int dueDay,
  }) async {
    final id = const Uuid().v4();
    await _submit(OperationType.card, 'credit-cards', {
      'id': id,
      'name': name,
      'closingDay': closingDay,
      'dueDay': dueDay,
    }, title: 'Cartão $name');
    return CreditCard(id: id, name: name, closingDay: closingDay, dueDay: dueDay);
  }

  /// Troca a conta, a categoria e o cliente ou fornecedor. Em uma fatura paga, só a conta.
  Future<bool> editEntry(
    Entry entry, {
    required String accountId,
    required String? categoryId,
    required String? contactId,
  }) => entry.isInvoice
      ? _submit(
          OperationType.invoicePaymentEdit,
          'credit-cards/${entry.cardId}/invoice-payments/${entry.id}',
          {'accountId': accountId},
          id: const Uuid().v4(),
          title: 'Edição: ${entry.description}',
        )
      : _submit(
          OperationType.entryEdit,
          'financial-entries/${entry.id}',
          {'accountId': accountId, 'categoryId': categoryId, 'contactId': contactId},
          id: const Uuid().v4(),
          title: 'Edição: ${entry.description}',
        );

  /// Troca a categoria e o cliente ou fornecedor de um valor em aberto e das outras parcelas dele.
  Future<bool> editTitle(
    OpenTitle title, {
    required String categoryId,
    required String? contactId,
  }) => _submit(
    OperationType.titleEdit,
    'financial-titles/${title.id}',
    {'categoryId': categoryId, 'contactId': contactId},
    id: const Uuid().v4(),
    title: 'Edição: ${title.description}',
  );

  Future<bool> createEntry({
    required String id,
    required String accountId,
    required String categoryId,
    required String amount,
    required String description,
    required DateTime paymentDate,
    required DateTime competenceDate,
    String? contactId,
  }) => _submit(
    OperationType.entry,
    'financial-entries',
    {
      'id': id,
      'accountId': accountId,
      'categoryId': categoryId,
      'amount': amount,
      'description': description,
      'paymentDate': toApiDate(paymentDate),
      'competenceDate': toApiDate(competenceDate),
      'contactId': contactId,
    },
    title: description,
    amount: amount,
  );

  /// Valor em aberto ou compra no cartão, com `dueDate` no vencimento da fatura.
  Future<bool> createTitle({
    required String id,
    required String categoryId,
    required String amount,
    required String description,
    required String dueDate,
    required DateTime competenceDate,
    String? contactId,
    String? cardId,
    int installments = 1,
  }) => _submit(
    OperationType.title,
    'financial-titles${installments > 1 ? '/installments' : ''}',
    {
      'id': id,
      'categoryId': categoryId,
      'amount': amount,
      'description': description,
      'dueDate': dueDate,
      'competenceDate': toApiDate(competenceDate),
      'contactId': contactId,
      'cardId': cardId,
      if (installments > 1) 'installments': installments,
    },
    title: description,
    amount: amount,
  );

  /// Conta fixa: um valor que se repete todo mês, no mesmo dia. `startDate` é o primeiro vencimento
  /// ou, no cartão, a data da primeira compra.
  Future<bool> createRecurring({
    required String id,
    required String categoryId,
    required String amount,
    required String description,
    required DateTime startDate,
    String? contactId,
    String? cardId,
  }) => _submit(
    OperationType.recurring,
    'recurring-titles',
    {
      'id': id,
      'categoryId': categoryId,
      'amount': amount,
      'description': description,
      'startDate': toApiDate(startDate),
      'contactId': contactId,
      'cardId': cardId,
    },
    title: '$description, todo mês',
    amount: amount,
  );

  /// Registra o pagamento ou o recebimento, total ou parcial.
  /// `amount` é o dinheiro que se moveu: inclui `lateFee` (juros e multa) e não inclui `discount`.
  Future<bool> settle(
    OpenTitle title, {
    required String id,
    required String accountId,
    required String amount,
    required DateTime paymentDate,
    String lateFee = '0',
    String discount = '0',
  }) => _submit(
    OperationType.settlement,
    'financial-titles/${title.id}/settlements',
    {
      'id': id,
      'accountId': accountId,
      'amount': amount,
      'lateFee': lateFee,
      'discount': discount,
      'paymentDate': toApiDate(paymentDate),
    },
    title: '${title.kind == Kind.expense ? 'Pagamento' : 'Recebimento'}: ${title.description}',
    amount: amount,
  );

  /// Paga a fatura inteira. A API recusa se o total mudou depois que a tela abriu.
  Future<bool> payInvoice(
    Invoice invoice, {
    required String id,
    required String accountId,
    required DateTime paymentDate,
  }) => _submit(
    OperationType.invoicePayment,
    'credit-cards/${invoice.card.id}/invoice-payments',
    {
      'id': id,
      'dueDate': invoice.dueDate,
      'accountId': accountId,
      'amount': invoice.openAmount,
      'paymentDate': toApiDate(paymentDate),
    },
    title: 'Pagamento: ${invoice.description}',
    amount: invoice.openAmount,
  );

  /// Guarda o dia em que a pessoa pagou ou entregou; `null` desfaz.
  Future<bool> mark(Obligation obligation, DateTime? doneOn) => _submit(
    OperationType.obligation,
    'mei-obligations/${obligation.code}/${obligation.period}',
    {'doneOn': doneOn == null ? null : toApiDate(doneOn)},
    id: const Uuid().v4(),
    title: '${doneOn == null ? 'Desfazer: ' : ''}${obligation.name}',
  );

  /// Orçamento novo ou, com `quote`, a mudança dele. `vehicleId` só existe nas viagens. Só muda enquanto o cliente não respondeu.
  Future<bool> saveQuote({
    required String id,
    required String contactId,
    required DateTime issueDate,
    required DateTime? validUntil,
    required String discount,
    required String notes,
    required List<QuoteItem> items,
    required String total,
    String? vehicleId,
    Quote? quote,
  }) {
    final body = {
      'contactId': contactId,
      'issueDate': toApiDate(issueDate),
      'validUntil': validUntil == null ? null : toApiDate(validUntil),
      'discount': discount,
      'notes': notes,
      'vehicleId': vehicleId,
      'items': [for (final item in items) item.toJson()],
    };
    return quote == null
        ? _submit(
            OperationType.quote,
            'quotes',
            {'id': id, ...body},
            title: 'Orçamento novo',
            amount: total,
          )
        : _submit(
            OperationType.quoteEdit,
            'quotes/${quote.id}',
            body,
            id: id,
            title: 'Edição: ${quote.name}',
            amount: total,
          );
  }

  /// O cliente aprovou: a API registra a venda, já recebida em `accountId` ou a receber a partir de
  /// `dueDate`.
  Future<bool> approveQuote(
    Quote quote, {
    required String id,
    required String categoryId,
    required DateTime saleDate,
    String? accountId,
    DateTime? dueDate,
    int installments = 1,
  }) => _submit(
    OperationType.quoteApproval,
    'quotes/${quote.id}/approval',
    {
      'id': id,
      'categoryId': categoryId,
      'saleDate': toApiDate(saleDate),
      'payment': accountId != null
          ? {'when': 'NOW', 'accountId': accountId}
          : {'when': 'LATER', 'dueDate': toApiDate(dueDate!), 'installments': installments},
    },
    title: 'Aprovação: ${quote.name}',
    amount: quote.total,
  );

  /// O cliente não quis. Dá para reabrir no site.
  Future<bool> refuseQuote(Quote quote) => _submit(
    OperationType.quoteRefusal,
    'quotes/${quote.id}/refusal',
    {},
    id: const Uuid().v4(),
    title: 'Recusa: ${quote.name}',
  );

  /// Passa dinheiro de uma conta para outra.
  Future<bool> transfer({
    required String id,
    required String fromAccountId,
    required String toAccountId,
    required String amount,
    required DateTime date,
  }) => _submit(
    OperationType.transfer,
    'financial-transfers',
    {
      'id': id,
      'fromAccountId': fromAccountId,
      'toAccountId': toAccountId,
      'amount': amount,
      'transferDate': toApiDate(date),
    },
    title: 'Transferência entre contas',
    amount: amount,
  );
}
