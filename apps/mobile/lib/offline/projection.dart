import 'dart:convert';

import '../api/models.dart';
import '../format.dart';
import '../stock.dart';
import '../vehicles.dart';
import 'operation.dart';

/// A cópia dos dados da API com o que foi registrado no aparelho e ainda não está nela. Segue as
/// mesmas contas da API; quando a cópia nova chega, os números dela substituem estes. A receita
/// bruta e o limite do MEI não são refeitos aqui: dependem de regras que ficam só na API.
Json project(Json snapshot, Iterable<Operation> operations, DateTime today) {
  final json = jsonDecode(jsonEncode(snapshot)) as Json;
  // A cópia feita por uma versão anterior do app não tem estas listas.
  json['quotes'] ??= <dynamic>[];
  json['products'] ??= <dynamic>[];
  json['purchaseOrders'] ??= <dynamic>[];
  json['vehicles'] ??= <dynamic>[];
  json['driverShifts'] ??= <dynamic>[];
  final projection = _Projection(json, today);
  operations.forEach(projection.apply);
  final titles = projection.titles;
  // Só reordena o que mudou: a ordem da API também desempata pela criação.
  if (titles.any((title) => title['unsent'] == true)) {
    final order = {for (final (index, title) in titles.indexed) title: index};
    titles.sort((a, b) {
      final byDate = (a['dueDate'] as String).compareTo(b['dueDate']);
      return byDate != 0 ? byDate : order[a]! - order[b]!;
    });
  }
  // O prazo pode ter passado desde a última cópia.
  for (final item in (json['obligations'] as List? ?? const []).cast<Json>()) {
    item['status'] = item['doneOn'] != null
        ? ObligationStatus.done.code
        : (item['dueDate'] as String).compareTo(toApiDate(today)) < 0
        ? ObligationStatus.pastDue.code
        : ObligationStatus.pending.code;
  }
  return json;
}

class _Projection {
  _Projection(this.json, this.today) : month = (json['today'] as String).substring(0, 7);

  final Json json;
  final DateTime today;
  final String month;

  List<Json> list(String name) => (json[name] as List).cast<Json>();
  late final List<Json> titles = (json['titles']['titles'] as List).cast<Json>();

  void apply(Operation operation) {
    final body = operation.body;
    switch (operation.type) {
      case OperationType.entry:
        _addPaid(body);
      case OperationType.title:
        _addTitles(body);
      case OperationType.recurring:
        _addRecurring(body);
      case OperationType.settlement:
        final id = operation.path.split('/').reversed.elementAt(1);
        final title = titles.where((item) => item['id'] == id).firstOrNull;
        if (title == null) return;
        _settle(title, body);
      case OperationType.invoicePayment:
        final cardId = operation.path.split('/').reversed.elementAt(1);
        bool paid(Json title) =>
            title['card']?['id'] == cardId && title['dueDate'] == body['dueDate'];
        final purchases = titles.where(paid).toList();
        if (purchases.isEmpty) return;
        for (final purchase in purchases) {
          final amount = toCents(purchase['openAmount']);
          _move(Kind.expense, amount);
          _open(Kind.expense, -amount);
          _addEntry(
            Kind.expense,
            amount,
            purchase['description'],
            body,
            category: purchase['category'],
            contact: purchase['contact'],
            payment: {'id': operation.id, 'card': purchase['card']},
          );
        }
        titles.removeWhere(paid);
      case OperationType.obligation:
        for (final item in list('obligations')) {
          if (operation.path.endsWith('/${item['obligation']}/${item['period']}')) {
            item['doneOn'] = body['doneOn'];
          }
        }
      case OperationType.contact:
        _register('contacts', {
          'id': operation.id,
          'name': body['name'],
          'minOrder': body['minOrder'],
          'freight': body['freight'],
        });
      case OperationType.product:
        if (_register('products', {...body, 'unsent': true})) {
          _setSupplier(list('products').last, body['supplierId']);
        }
      case OperationType.productEdit:
        final product = _product(operation)?..addAll(body);
        if (product != null && body.containsKey('supplierId')) {
          _setSupplier(product, body['supplierId']);
        }
      case OperationType.supplierTerms:
        final product = _product(operation);
        final supplier = _find('contacts', lastId(operation));
        if (product == null || supplier == null) return;
        _addSupplier(product, supplier).addAll(body);
      case OperationType.supplierRemoval:
        final product = _product(operation);
        if (product == null) return;
        final id = lastId(operation);
        final suppliers = _suppliers(product)..removeWhere((offer) => offer['id'] == id);
        if (product['supplier']?['id'] == id) {
          // O próximo por nome vira o principal.
          product['supplier'] = suppliers.isEmpty
              ? null
              : suppliers.reduce((a, b) => _nameOf(b).compareTo(_nameOf(a)) < 0 ? b : a);
        }
      case OperationType.recipe:
        _product(operation)?['recipe'] = body;
      case OperationType.recipeRemoval:
        _product(operation)?['recipe'] = null;
      case OperationType.stockMovement:
        final product = _product(operation);
        if (product == null || !_tracks(product)) return;
        final String quantity = body['quantity'];
        product['stock'] = switch (body['kind']) {
          'COUNT' => quantity,
          'LOSS' => subtractQuantities(product['stock'] ?? '0', quantity),
          _ => addQuantities(product['stock'] ?? '0', quantity),
        };
      case OperationType.production:
        final product = _product(operation);
        if (product == null) return;
        if (Product.fromJson(product).recipe case final recipe?) {
          _consume(recipeNeeds(recipe, body['quantity']));
        }
        _receive(product, body['quantity']);
      case OperationType.purchaseOrder:
        _order(operation);
      case OperationType.purchaseReceipt:
        final order = _closeOrder(operation);
        if (order == null) return;
        for (final item in (body['items'] as List).cast<Json>()) {
          if (isZero(item['quantity'])) continue;
          if (_find('products', item['productId']) case final product?) {
            _receive(product, item['quantity']);
          }
        }
        if (body['expense'] case final Json expense) _purchase(order, expense);
      case OperationType.purchaseCancellation:
        _closeOrder(operation);
      case OperationType.vehicleLog:
        _log(_find('vehicles', operation.path.split('/')[3]), body);
      case OperationType.driverShift:
        _openShift(operation);
      case OperationType.driverTrip:
        final shift = _shift(operation);
        if (shift == null || _tripsOf(shift).any((trip) => trip['id'] == body['id'])) return;
        (shift['trips'] as List).add({
          ...body,
          'amount': sumAmounts([body['amount']]),
          'unsent': true,
        });
        _tally(shift);
        if (_vehicleOf(shift) case final vehicle?) {
          // Pelo painel: em um turno reaberto, parte destes km já estava contada.
          _drive(vehicle, (body['endOdometer'] as int) - (vehicle['odometer'] as int));
        }
      case OperationType.driverTripCancellation:
        final shift = _shift(operation);
        if (shift == null) return;
        final id = operation.path.split('/')[5];
        (shift['trips'] as List).removeWhere((trip) => trip['id'] == id);
        _tally(shift);
      case OperationType.driverShiftClosing:
        final shift = _shift(operation);
        if (shift == null) return;
        shift.addAll({
          'status': 'CLOSED',
          'endedAt': body['endedAt'],
          'endOdometer': body['odometer'],
          'fuel': ?body['fuel'],
        });
        _tally(shift);
        _log(_vehicleOf(shift), {
          'date': toApiDate(todayInBrazil(DateTime.parse(body['endedAt']))),
          'odometer': body['odometer'],
        });
      case OperationType.driverShiftReopening:
        final shift = _shift(operation);
        if (shift == null) return;
        shift.addAll({'status': 'OPEN', 'endedAt': null, 'endOdometer': null});
        _tally(shift);
      case OperationType.driverShiftCancellation:
        (json['driverShifts'] as List).remove(_shift(operation));
      case OperationType.driverGoal:
        _setGoal(body);
      case OperationType.category:
        _register('categories', body);
      case OperationType.card:
        _register('cards', body);
      case OperationType.account:
        // O saldo inicial já conta no total.
        if (_register('accounts', body) &&
            (body['openingDate'] as String).substring(0, 7).compareTo(month) <= 0) {
          _move(Kind.income, toCents(body['openingBalance']));
        }
      case OperationType.entryEdit:
        final entry = _entries.where((item) => item['id'] == lastId(operation)).firstOrNull;
        if (entry == null) return;
        entry['account'] = _find('accounts', body['accountId']) ?? entry['account'];
        _reclassify(entry, body);
        if (entry['titleId'] case final titleId?) _reclassifyTitle(titleId, body);
      case OperationType.titleEdit:
        _reclassifyTitle(lastId(operation), body);
      case OperationType.invoicePaymentEdit:
        for (final entry in _entries) {
          if (entry['invoicePayment']?['id'] == lastId(operation)) {
            entry['account'] = _find('accounts', body['accountId']) ?? entry['account'];
          }
        }
      case OperationType.quote:
        if (_find('quotes', operation.id) != null) return;
        if (_quote(body, id: operation.id) case final quote?) {
          (json['quotes'] as List).insert(0, quote);
        }
      case OperationType.quoteEdit:
        final index = _quoteIndex(operation);
        if (index < 0) return;
        final old = list('quotes')[index];
        final quote = _quote(body, id: old['id'], number: old['number'], contact: old['contact']);
        if (quote != null) (json['quotes'] as List)[index] = quote;
      case OperationType.quoteApproval:
        final index = _quoteIndex(operation);
        if (index < 0) return;
        final Json quote = (json['quotes'] as List).removeAt(index);
        final number = quote['number'];
        _consume([
          for (final item in (quote['items'] as List).cast<Json>())
            if (item['productId'] != null)
              (productId: item['productId'], quantity: item['quantity']),
        ]);
        _travel(quote);
        final Json payment = body['payment'];
        _byPayment(payment, {
          'id': body['id'],
          'categoryId': body['categoryId'],
          'contactId': quote['contact']['id'],
          'amount': quote['total'],
          'description': 'Venda do orçamento${number == null ? '' : ' $number'}',
          'competenceDate': body['saleDate'],
        });
      case OperationType.quoteRefusal:
        final index = _quoteIndex(operation);
        if (index >= 0) (json['quotes'] as List).removeAt(index);
      case OperationType.transfer:
      // O dinheiro só troca de conta, e o app mostra o saldo de todas juntas.
    }
  }

  /// Venda ou compra já paga ou, com `when` igual a "LATER", em aberto.
  void _byPayment(Json payment, Json record) => payment['when'] == 'NOW'
      ? _addPaid({
          ...record,
          'accountId': payment['accountId'],
          'paymentDate': record['competenceDate'],
        })
      : _addTitles({...record, ...payment});

  /// O produto que está no endereço do registro. Passa a ter algo por enviar.
  Json? _product(Operation operation) =>
      _find('products', operation.path.split('/')[3])?..['unsent'] = true;

  static String _nameOf(Json item) => (item['name'] as String).toLowerCase();

  static List<Json> _suppliers(Json product) =>
      ((product['suppliers'] ??= <dynamic>[]) as List).cast<Json>();

  /// Troca o fornecedor principal.
  void _setSupplier(Json product, Object? id) {
    product['supplier'] = null;
    if (_find('contacts', id) case final supplier?) _addSupplier(product, supplier);
  }

  /// Põe na lista, se ainda não está. Quem não tem fornecedor principal passa a ter este.
  Json _addSupplier(Json product, Json supplier) {
    final Json named = {'id': supplier['id'], 'name': supplier['name']};
    product['supplier'] ??= named;
    final suppliers = _suppliers(product);
    final current = suppliers.where((offer) => offer['id'] == supplier['id']).firstOrNull;
    if (current != null) return current;
    suppliers.add({...named});
    return suppliers.last;
  }

  static bool _tracks(Json product) => product['tracksStock'] != false;

  static void _receive(Json product, String quantity) {
    if (_tracks(product)) product['stock'] = addQuantities(product['stock'] ?? '0', quantity);
  }

  /// O km e o que falta para as trocas mudam na hora. O custo por km espera a API.
  void _log(Json? vehicle, Json body) {
    if (vehicle == null) return;
    final int odometer = body['odometer'];
    if (odometer >= (vehicle['lastReading']['odometer'] as int)) {
      vehicle['lastReading'] = {'date': body['date'], 'odometer': odometer};
    }
    final part = (vehicle['parts'] as List)
        .cast<Json>()
        .where((part) => part['id'] == body['partId'])
        .firstOrNull;
    part?['installedAtKm'] = odometer;
    _drive(vehicle, odometer - (vehicle['odometer'] as int));
    if (_find('products', part?['product']?['id']) case final product?
        when _tracks(product) && product['stock'] != null) {
      product['stock'] = subtractQuantities(product['stock'], part!['quantity']);
    }
    final Json? expense = body['expense'];
    if (expense == null) return;
    _byPayment(expense['payment'], {
      'id': expense['id'],
      'categoryId': expense['categoryId'],
      'contactId': null,
      'amount': expense['amount'],
      'description': '${part?['name'] ?? 'Abastecimento'} · ${vehicle['name']}',
      'competenceDate': expense['purchaseDate'],
    });
  }

  Json? _shift(Operation operation) => _find('driverShifts', operation.shiftId);

  Json? _vehicleOf(Json shift) => _find('vehicles', shift['vehicle']['id']);

  static List<Json> _tripsOf(Json shift) => (shift['trips'] as List).cast<Json>();

  void _openShift(Operation operation) {
    final body = operation.body;
    final vehicle = _find('vehicles', body['vehicleId']);
    if (vehicle == null || _shift(operation) != null) return;
    final Json shift = {
      'id': operation.id,
      'status': 'OPEN',
      'vehicle': {'id': vehicle['id'], 'name': vehicle['name']},
      'fuel': body['fuel'],
      'startedAt': body['startedAt'],
      'endedAt': null,
      'startOdometer': body['odometer'],
      'endOdometer': null,
      'trips': <dynamic>[],
    };
    _tally(shift);
    (json['driverShifts'] as List).insert(0, shift);
    _log(vehicle, {
      'date': toApiDate(todayInBrazil(DateTime.parse(body['startedAt']))),
      'odometer': body['odometer'],
    });
  }

  /// Custo de cada km com o primeiro dos escolhidos que o veículo ainda usa. Sem nenhum, vale o
  /// principal.
  static ({String? perKm, String? variable}) _costWith(Json? vehicle, List<String?> chosen) {
    final fuels = (vehicle?['fuels'] as List? ?? const []).cast<Json>();
    final use = [for (final fuel in chosen) ...fuels.where((item) => item['fuel'] == fuel)]
        .firstOrNull;
    // A cópia de um app mais antigo só tem o custo com o principal.
    return use != null && use.containsKey('vehicleCostPerKm')
        ? (perKm: use['vehicleCostPerKm'], variable: use['vehicleVariableCostPerKm'])
        : (perKm: vehicle?['costPerKm'], variable: vehicle?['variableCostPerKm']);
  }

  /// Refaz as contas do turno com o custo do veículo de agora, como a API ao fechar. O Financeiro só
  /// muda com a resposta dela: o app de quem dirige não o mostra.
  void _tally(Json shift) {
    final vehicle = _vehicleOf(shift);
    final empty = _costWith(vehicle, [shift['fuel']]);
    BigInt? times(String kilometers, String? cost) =>
        cost == null ? null : toParts(kilometers) * toParts(cost);
    // Arredonda uma vez só, no total.
    String? totalOf(List<BigInt?> parts) => parts.contains(null)
        ? null
        : fromCents(
            divideToEven(
              parts.nonNulls.fold(BigInt.zero, (sum, part) => sum + part),
              BigInt.from(10).pow(10),
            ),
          );
    String? minus(String amount, String? cost) =>
        cost == null ? null : fromCents(toCents(amount) - toCents(cost));

    var driven = '0';
    final costs = <BigInt?>[];
    final variables = <BigInt?>[];
    for (final trip in _tripsOf(shift)) {
      driven = addQuantities(driven, trip['kilometers']);
      final (:perKm, :variable) = _costWith(vehicle, [trip['fuel'], shift['fuel']]);
      costs.add(times(trip['kilometers'], perKm));
      variables.add(times(trip['kilometers'], variable));
      trip['cost'] = totalOf([costs.last]);
      trip['profit'] = minus(trip['amount'], trip['cost']);
    }
    final revenue = sumAmounts(_tripsOf(shift).map((trip) => trip['amount'] as String));
    final int? end = shift['endOdometer'];
    final panel = end == null ? driven : '${end - (shift['startOdometer'] as int)}';
    // O painel não mostra os metros: a soma das corridas pode passar dele.
    final kilometers = toParts(panel) < toParts(driven) ? driven : panel;
    final emptyKilometers = subtractQuantities(kilometers, driven);
    final cost = totalOf([...costs, times(emptyKilometers, empty.perKm)]);
    shift.addAll({
      'revenue': revenue,
      'kilometers': kilometers,
      'emptyKilometers': end == null ? null : emptyKilometers,
      'cost': cost,
      'profit': minus(revenue, cost),
      'leftover': minus(revenue, totalOf([...variables, times(emptyKilometers, empty.variable)])),
    });
  }

  void _setGoal(Json body) {
    final goal = json['driverGoal'] as Json?;
    if (goal == null) return;
    final income = toCents(body['monthlyIncome']);
    final days = BigInt.from(body['daysPerMonth'] as int);
    // O 13º e as férias com um terço, guardados em 11 meses, mudam com o salário. O que foi
    // guardado por uma versão anterior do app não separa as contas: aí, ficam as de antes.
    final bills = switch (goal['fixedBills']) {
      final fixed? =>
        toCents(fixed) +
            divideToEven(income, BigInt.from(11)) +
            divideToEven(income * BigInt.from(4), BigInt.from(33)),
      null => toCents(goal['monthlyBills']),
    };
    goal.addAll({
      ...body,
      'monthlyBills': fromCents(bills),
      'dailyMinimum': fromCents(divideToEven(bills, days)),
      'dailyTarget': fromCents(divideToEven(bills + income, days)),
    });
    if (goal['driving'] case final Json driving) {
      goal['driving'] = {
        ...driving,
        'revenue': sumAmounts([goal['dailyTarget'], driving['cost']]),
      };
    }
  }

  /// A viagem vendida soma os km dela.
  void _travel(Json quote) {
    final vehicle = _find('vehicles', quote['vehicle']?['id']);
    if (vehicle == null) return;
    var parts = BigInt.zero;
    for (final item in (quote['items'] as List).cast<Json>()) {
      if (_find('products', item['productId'])?['unit'] == Unit.kilometer.code) {
        parts += toParts(item['quantity']);
      }
    }
    _drive(vehicle, divideToEven(parts, toParts('1')).toInt());
  }

  static void _drive(Json vehicle, int kilometers) {
    vehicle['unsent'] = true;
    final odometer = (vehicle['odometer'] as int) + (kilometers > 0 ? kilometers : 0);
    vehicle['odometer'] = odometer;
    for (final part in (vehicle['parts'] as List).cast<Json>()) {
      final lifespan = part['lifespanKm'] as int;
      final remaining = (part['installedAtKm'] as int) + lifespan - odometer;
      if (remaining == part['remainingKm']) continue;
      part['remainingKm'] = remaining;
      part['daysLeft'] = null;
      part['status'] = isNearReplacement(remaining, lifespan) ? 'SOON' : 'OK';
    }
  }

  void _consume(List<Need> demands) {
    final products = [for (final product in list('products')) Product.fromJson(product)];
    for (final (:productId, :quantity) in consume(products, demands)) {
      final product = _find('products', productId)!;
      product['stock'] = subtractQuantities(product['stock'], quantity);
    }
  }

  void _order(Operation operation) {
    final body = operation.body;
    if (_find('purchaseOrders', operation.id) != null) return;
    final supplier = _find('contacts', body['contactId']);
    final items = <Json>[];
    for (final item in (body['items'] as List).cast<Json>()) {
      final product = _find('products', item['productId']);
      if (product == null) continue;
      product['onOrder'] = addQuantities(product['onOrder'] ?? '0', item['quantity']);
      if (supplier != null) _addSupplier(product, supplier);
      items.add({...item, 'name': product['name'], 'unit': product['unit']});
    }
    (json['purchaseOrders'] as List).insert(0, {
      'id': operation.id,
      'number': null,
      'supplier': supplier,
      'notes': body['notes'],
      'freight': body['freight'],
      'items': items,
      'createdAt': operation.createdAt.toUtc().toIso8601String(),
      'unsent': true,
    });
  }

  /// Tira o pedido da lista e do que está a caminho.
  Json? _closeOrder(Operation operation) {
    final order = _find('purchaseOrders', operation.path.split('/')[3]);
    if (order == null) return null;
    (json['purchaseOrders'] as List).remove(order);
    for (final item in (order['items'] as List).cast<Json>()) {
      final product = _find('products', item['productId']);
      if (product == null) continue;
      product['onOrder'] = subtractQuantities(product['onOrder'], item['quantity']);
    }
    return order;
  }

  void _purchase(Json order, Json expense) {
    final number = order['number'];
    _byPayment(expense['payment'], {
      'id': expense['id'],
      'categoryId': expense['categoryId'],
      'contactId': order['supplier']?['id'],
      'amount': expense['amount'],
      'description': 'Pedido de compra${number == null ? '' : ' $number'}',
      'competenceDate': expense['purchaseDate'],
    });
  }

  int _quoteIndex(Operation operation) =>
      list('quotes').indexWhere((quote) => quote['id'] == operation.quoteId);

  /// O orçamento como a API o devolveria. `null` se o cliente não está na cópia.
  Json? _quote(Json body, {required String id, int? number, Json? contact}) {
    final client =
        _find('contacts', body['contactId']) ??
        (contact?['id'] == body['contactId'] ? contact : null);
    if (client == null) return null;
    final items = [
      for (final item in (body['items'] as List).cast<Json>())
        {...item, 'total': fromCents(lineCents(item['quantity'], item['unitPrice']))},
    ];
    final sum = toCents(sumAmounts(items.map((item) => item['total'] as String)));
    return {
      ...body,
      'id': id,
      'number': number,
      'contact': client,
      'vehicle': _find('vehicles', body['vehicleId']),
      'items': items,
      'total': fromCents(sum - toCents(body['discount'])),
      'unsent': true,
    };
  }

  List<Json> get _entries => (json['entries']['entries'] as List).cast<Json>();

  static String lastId(Operation operation) => operation.path.split('/').last;

  /// Acrescenta um cadastro. Devolve `false` se ele já está na cópia.
  bool _register(String name, Json item) {
    if (_find(name, item['id']) != null) return false;
    list(name).add({...item, 'archived': false});
    return true;
  }

  /// Uma categoria ou um cliente que não está na cópia fica como estava, até a API responder.
  void _reclassify(Json record, Json edit) {
    record['category'] = _find('categories', edit['categoryId']) ?? record['category'];
    record['contact'] = edit['contactId'] == null
        ? null
        : _find('contacts', edit['contactId']) ?? record['contact'];
  }

  /// A mudança vale para todas as parcelas e para os pagamentos delas.
  void _reclassifyTitle(String id, Json edit) {
    final plan = titles.where((title) => title['id'] == id).firstOrNull?['installmentPlanId'];
    final ids = {id};
    for (final title in titles) {
      if (title['id'] != id && (plan == null || title['installmentPlanId'] != plan)) continue;
      ids.add(title['id']);
      _reclassify(title, edit);
    }
    for (final entry in _entries.where((entry) => ids.contains(entry['titleId']))) {
      _reclassify(entry, edit);
    }
  }

  Json? _find(String name, Object? id) => list(name).where((item) => item['id'] == id).firstOrNull;

  static String _plus(Object? value, BigInt cents) => fromCents(toCents(value! as String) + cents);

  /// Dinheiro que entrou ou saiu.
  void _move(Kind kind, BigInt cents) {
    final total = json['cashFlow']['total'] as Json;
    total['closing'] = _plus(total['closing'], kind == Kind.income ? cents : -cents);
  }

  /// Receita ou despesa, se for do mês dos números.
  void _count(Kind kind, BigInt cents, String date) {
    if (!date.startsWith(month)) return;
    final result = json['result'] as Json;
    final field = kind == Kind.income ? 'income' : 'expense';
    result[field] = _plus(result[field], cents);
    result['result'] = _plus(result['result'], kind == Kind.income ? cents : -cents);
  }

  /// Muda o total que falta receber ou pagar.
  void _open(Kind kind, BigInt cents) {
    final field = kind == Kind.income ? 'receivable' : 'payable';
    json['titles'][field] = _plus(json['titles'][field], cents);
  }

  /// Entrada ou saída já paga.
  void _addPaid(Json body) {
    final category = _find('categories', body['categoryId']);
    if (category == null) return;
    final kind = Kind.parse(category['kind']);
    final amount = toCents(body['amount']);
    _move(kind, amount);
    _count(kind, amount, body['competenceDate']);
    _addEntry(
      kind,
      amount,
      body['description'],
      body,
      category: category,
      contact: _find('contacts', body['contactId']),
    );
  }

  /// `body` traz a conta e o dia do pagamento.
  void _addEntry(
    Kind kind,
    BigInt cents,
    Object? description,
    Json body, {
    required Json category,
    Json? contact,
    Json? payment,
    String? titleId,
  }) {
    final date = body['paymentDate'] as String;
    final account = _find('accounts', body['accountId']);
    if (!date.startsWith(month) || account == null) return;
    (json['entries']['entries'] as List).insert(0, {
      // Só serve para diferenciar: sem o envio, não dá para editar.
      'id': '',
      'kind': kind.code,
      'amount': fromCents(cents),
      'description': description,
      'paymentDate': date,
      'account': account,
      'category': category,
      'contact': contact,
      'titleId': titleId,
      'reversal': null,
      'invoicePayment': payment,
      'unsent': true,
    });
  }

  /// O valor inteiro conta na data da venda ou da compra; cada parcela vence em um mês.
  void _addTitles(Json body) {
    final category = _find('categories', body['categoryId']);
    if (category == null) return;
    final kind = Kind.parse(category['kind']);
    final amount = toCents(body['amount']);
    final card = _find('cards', body['cardId']);
    final count = body['installments'] as int? ?? 1;
    final first = DateTime.parse(body['dueDate']);
    final share = amount ~/ BigInt.from(count);
    // Os centavos que sobram vão um a um para as primeiras parcelas.
    final left = (amount % BigInt.from(count)).toInt();
    _count(kind, amount, body['competenceDate']);
    _open(kind, amount);
    for (var index = 0; index < count; index++) {
      final part = fromCents(share + (index < left ? BigInt.one : BigInt.zero));
      titles.add({
        'id': '${body['id']}-$index',
        'installmentPlanId': count > 1 ? body['id'] : null,
        'kind': kind.code,
        'category': category,
        'contact': _find('contacts', body['contactId']),
        'card': card,
        'amount': part,
        'openAmount': part,
        'description': '${body['description']}${count > 1 ? ' (${index + 1}/$count)' : ''}',
        'competenceDate': body['competenceDate'],
        'dueDate': index == 0
            ? body['dueDate']
            : toApiDate(dayInMonth(first, card?['dueDay'] ?? first.day, index)),
        'unsent': true,
      });
    }
  }

  /// Os meses de uma conta fixa aparecem até 30 dias antes, como na API.
  void _addRecurring(Json body) {
    final card = switch (_find('cards', body['cardId'])) {
      final found? => CreditCard.list([found]).single,
      null => null,
    };
    final start = DateTime.parse(body['startDate']);
    final limit = DateTime(today.year, today.month, today.day + 30);
    for (var index = 0; ; index++) {
      final date = dayInMonth(start, start.day, index);
      if (date.isAfter(limit)) return;
      _addTitles({
        ...body,
        'id': '${body['id']}-$index',
        'competenceDate': toApiDate(date),
        'dueDate': card?.invoiceFor(date) ?? toApiDate(date),
      });
    }
  }

  /// Os juros não abatem o que falta, e o desconto abate sem ser pago. Os dois contam no mês do
  /// pagamento, e o desconto tem o efeito contrário ao do título.
  void _settle(Json title, Json body) {
    final kind = Kind.parse(title['kind']);
    final amount = toCents(body['amount']);
    final lateFee = toCents(body['lateFee']);
    final discount = toCents(body['discount']);
    final settled = amount - lateFee + discount;
    final date = body['paymentDate'] as String;
    _move(kind, amount);
    _open(kind, -settled);
    _count(kind, lateFee, date);
    _count(kind == Kind.income ? Kind.expense : Kind.income, discount, date);
    _addEntry(
      kind,
      amount,
      title['description'],
      body,
      category: title['category'],
      contact: title['contact'],
      titleId: title['id'],
    );
    title['openAmount'] = _plus(title['openAmount'], -settled);
    if (toCents(title['openAmount']) <= BigInt.zero) titles.remove(title);
  }
}
