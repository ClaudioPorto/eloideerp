import '../format.dart';
import '../purchases.dart';
import '../stock.dart';

typedef Json = Map<String, dynamic>;

List<T> _list<T>(Object? items, T Function(Json) read) =>
    (items! as List).cast<Json>().map(read).toList();

/// Receita ou despesa. `code` é o valor usado pela API.
enum Kind {
  income('INCOME', 'Receita'),
  expense('EXPENSE', 'Despesa');

  const Kind(this.code, this.label);

  final String code;
  final String label;

  static Kind parse(Object? code) => values.firstWhere((kind) => kind.code == code);
}

/// Item de uma lista de escolha. `kind` só existe nas categorias.
class Option {
  const Option({required this.id, required this.name, this.kind});

  Option.fromJson(Json json, {this.kind}) : id = json['id'], name = json['name'];

  final String id;
  final String name;
  final Kind? kind;

  /// Cada categoria seguida das suas subcategorias, com o nome das que a reúnem, como em
  /// "Manutenção › Troca de óleo".
  static List<Option> categories(Object? json) {
    final items = _active(json, (item) => item);
    final ids = {for (final item in items) item['id']};
    // Sem a categoria pai na lista, aparece como principal.
    String? parentOf(Json item) => ids.contains(item['parentId']) ? item['parentId'] : null;
    List<Option> inside(Option? parent) => [
      for (final item in items)
        if (parentOf(item) == parent?.id)
          ...() {
            final option = Option(
              id: item['id'],
              name: subcategoryName(parent, item['name']),
              kind: Kind.parse(item['kind']),
            );
            return [option, ...inside(option)];
          }(),
    ];
    return inside(null);
  }

  static String subcategoryName(Option? parent, String name) =>
      parent == null ? name : '${parent.name} › $name';

  static Option? maybe(Json? json) => json == null ? null : Option.fromJson(json);
}

/// Com duas casas, também no que foi digitado sem elas e ainda não foi enviado.
String? _money(Object? amount) => amount == null ? null : sumAmounts([amount as String]);

/// Cliente ou fornecedor.
class Contact extends Option {
  const Contact({required super.id, required super.name, this.minOrder, this.freight});

  Contact.fromJson(super.json)
    : minOrder = _money(json['minOrder']),
      freight = _money(json['freight']),
      super.fromJson();

  static List<Contact> list(Object? json) => _active(json, Contact.fromJson);

  /// O menor valor de compra que o fornecedor aceita.
  final String? minOrder;

  /// Quanto o fornecedor cobra para entregar cada compra.
  final String? freight;
}

/// Como um fornecedor vende um produto.
class Offer extends Option {
  const Offer({
    required super.id,
    required super.name,
    this.package,
    this.price,
    this.minQuantity,
    this.deliveryDays,
    this.quality,
  });

  Offer.fromJson(super.json)
    : package = _package(json['package']),
      price = _money(json['price']),
      minQuantity = json['minQuantity'],
      deliveryDays = json['deliveryDays'],
      quality = json['quality'],
      super.fromJson();

  /// `null` se vende na unidade do estoque.
  final Package? package;

  /// De cada embalagem ou, sem ela, de cada unidade do estoque.
  final String? price;

  /// O mínimo que vende, em embalagens ou, sem elas, na unidade do estoque.
  final String? minQuantity;
  final int? deliveryDays;

  /// Nota da empresa para o produto dele, de 1 a 5.
  final int? quality;
}

Package? _package(Object? json) => switch (json) {
  final Json json => (name: json['name'], quantity: json['quantity']),
  _ => null,
};

/// Lê a lista da API, sem os itens arquivados.
List<T> _active<T>(Object? json, T Function(Json) read) =>
    _list(json, (item) => item).where((item) => item['archived'] != true).map(read).toList();

/// O que um cadastro é. `code` é o valor usado pela API.
enum ProductKind {
  product('PRODUCT', 'Produto'),
  service('SERVICE', 'Serviço');

  const ProductKind(this.code, this.label);

  final String code;
  final String label;

  /// O "ingrediente" que uma versão anterior do app guardou no aparelho é um produto.
  static ProductKind parse(Object? code) =>
      values.firstWhere((kind) => kind.code == code, orElse: () => product);
}

/// Quando repor um produto e até quanto. As quantidades estão na unidade do cadastro.
class Forecast {
  const Forecast({
    required this.daily,
    required this.historyDays,
    required this.isInitial,
    required this.deliveryDays,
    required this.coverDays,
    required this.reorderAt,
    required this.ideal,
  });

  Forecast.fromJson(Json json)
    : daily = json['daily'],
      historyDays = json['historyDays'],
      isInitial = json['isInitial'],
      deliveryDays = json['deliveryDays'],
      coverDays = json['coverDays'],
      reorderAt = json['reorderAt'],
      ideal = json['ideal'];

  /// Quanto sai por dia, em média.
  final String daily;

  /// Dias desde a primeira saída, até 90.
  final int historyDays;

  /// Se ainda há pouco histórico.
  final bool isInitial;

  /// Prazo para repor usado na conta.
  final int deliveryDays;

  /// Quantos dias o estoque ideal cobre.
  final int coverDays;

  /// Repor ao chegar a esta quantidade.
  final String reorderAt;

  /// Até quanto repor.
  final String ideal;
}

/// Produto ou serviço, vendido ou não. As quantidades estão na unidade do cadastro.
class Product extends Option {
  const Product({
    required super.id,
    required super.name,
    this.type = ProductKind.product,
    this.forSale = true,
    this.price,
    this.unit = Unit.unit,
    this.content,
    this.literWeight,
    this.recipe,
    this.cost,
    this.unitCost,
    this.tracksStock = true,
    this.minStock,
    this.stock,
    this.onOrder = '0',
    this.forecast,
    this.supplier,
    this.suppliers = const [],
    this.archived = false,
  }) : unsent = false;

  /// A cópia feita por uma versão anterior do app não tem os campos do estoque.
  Product.fromJson(super.json)
    : type = ProductKind.parse(json['kind']),
      forSale = json['kind'] != 'INGREDIENT' && json['forSale'] != false,
      price = json['price'],
      unit = Unit.parse(json['unit']),
      content = switch (json['content']) {
        final Json content => (quantity: content['quantity'], unit: Unit.parse(content['unit'])),
        _ => null,
      },
      literWeight = json['literWeight'],
      recipe = switch (json['recipe']) {
        final Json recipe => (makes: recipe['yield'], items: _list(recipe['items'], _need)),
        _ => null,
      },
      cost = json['cost'],
      unitCost = json['costing']?['unit'],
      tracksStock = json['tracksStock'] != false,
      minStock = json['minStock'],
      stock = json['tracksStock'] == false ? null : json['stock'],
      onOrder = json['onOrder'] ?? '0',
      forecast = switch (json['forecast']) {
        final Json forecast when json['tracksStock'] != false => Forecast.fromJson(forecast),
        _ => null,
      },
      supplier = Option.maybe(json['supplier']),
      suppliers = _list(json['suppliers'] ?? const [], Offer.fromJson)..sort(_byName),
      archived = json['archived'] == true,
      unsent = json['unsent'] == true,
      super.fromJson();

  /// Em ordem alfabética, também com os que ainda não foram enviados e os arquivados.
  static List<Product> list(Object? json) => _list(json, Product.fromJson)..sort(_byName);

  static int _byName(Option a, Option b) => a.name.toLowerCase().compareTo(b.name.toLowerCase());

  final ProductKind type;

  /// Só o que é vendido aparece nos orçamentos. O insumo de outro também pode ser vendido.
  final bool forSale;

  /// `null` se muda a cada venda.
  final String? price;
  final Unit unit;

  /// Quanto vem em cada uma. Só no que é contado em unidades.
  final Content? content;

  /// Quantos quilos tem um litro. Só no que é contado em quilos; `null` vale 1.
  final String? literWeight;

  /// `null` se não é feito pela empresa ou se ela não informou a ficha técnica.
  final Recipe? recipe;

  /// Quanto a pessoa disse que custa cada um.
  final String? cost;

  /// Custo de cada unidade, com até seis casas: pela ficha técnica, se houver. Quem calcula é a API;
  /// `null` se falta o de algum item.
  final String? unitCost;

  /// Falso no que só tem custo, como a gasolina: não há saldo, previsão nem aviso.
  final bool tracksStock;

  /// Escolhido pela pessoa: repor quando chegar a esta quantidade. `null` usa o da previsão.
  final String? minStock;

  /// `null` se a pessoa nunca informou quanto tem ou não quer controlar.
  final String? stock;

  /// Pedido a fornecedores e que ainda não chegou.
  final String onOrder;

  /// Pelo que foi vendido e usado, calculada pela API. `null` com saídas em menos de 3 dos últimos
  /// 90 dias.
  final Forecast? forecast;

  /// Fornecedor principal.
  final Option? supplier;

  /// Todos os que vendem, com o principal.
  final List<Offer> suppliers;
  final bool archived;

  /// Se o cadastro ou a última mudança dele ainda está só no aparelho.
  final bool unsent;

  bool get isService => type == ProductKind.service;
}

Need _need(Json json) => (productId: json['productId'], quantity: json['quantity']);

/// Item de um pedido de compra. O preço e a embalagem são os do dia do pedido, e a quantidade fica na
/// unidade do estoque.
typedef OrderedItem = ({
  String productId,
  String name,
  Unit unit,
  String quantity,
  Package? package,
  String? price,
});

/// Pedido de compra que ainda não chegou. Os recebidos e os cancelados ficam só no site.
class PurchaseOrder {
  PurchaseOrder.fromJson(Json json)
    : id = json['id'],
      number = json['number'],
      supplier = Option.maybe(json['supplier']),
      notes = json['notes'] == '' ? null : json['notes'],
      items = _list(
        json['items'],
        (item) => (
          productId: item['productId'],
          name: item['name'],
          unit: Unit.parse(item['unit']),
          quantity: item['quantity'],
          package: _package(item['package']),
          price: _money(item['price']),
        ),
      ),
      freight = _money(json['freight']),
      createdAt = DateTime.parse(json['createdAt']),
      unsent = json['unsent'] == true;

  static List<PurchaseOrder> list(Object? json) => _list(json, PurchaseOrder.fromJson);

  final String id;

  /// Sequencial em cada empresa. Quem dá é a API: `null` até o envio.
  final int? number;
  final Option? supplier;
  final String? notes;
  final List<OrderedItem> items;

  /// Quanto o fornecedor cobra para entregar.
  final String? freight;
  final DateTime createdAt;
  final bool unsent;

  String get name => number == null ? 'Pedido novo' : 'Pedido $number';

  String get date => toApiDate(todayInBrazil(createdAt));

  /// O pedido em texto, para mandar por mensagem. O mesmo da web.
  String text(String company) => [
    'Pedido de compra ${number == null ? '' : '$number '}de $company',
    'Data: ${formatDate(date)}',
    '',
    for (final item in items)
      '- ${item.name}: ${formatOrdered(item.quantity, item.unit, item.package)}',
    if (notes case final notes?) ...['', notes],
  ].join('\n').replaceAll('\u00A0', ' ');
}

/// Caixa ou banco.
class Account extends Option {
  const Account({
    required super.id,
    required super.name,
    required this.isCash,
    required this.openingDate,
  });

  Account.fromJson(super.json)
    : isCash = json['kind'] == 'CASH',
      openingDate = json['openingDate'],
      super.fromJson();

  static List<Account> list(Object? json) => _active(json, Account.fromJson);

  /// Dinheiro em espécie. O resto, como conta-corrente e poupança, conta como banco.
  final bool isCash;

  /// Dia do saldo inicial. Não há entradas nem saídas antes dele.
  final String openingDate;
}

/// O dia `day` do mês, `later` meses depois, ou o último dia, se o mês for mais curto.
DateTime dayInMonth(DateTime month, int day, [int later = 0]) {
  final lastDay = DateTime(month.year, month.month + later + 1, 0).day;
  return DateTime(month.year, month.month + later, day < lastDay ? day : lastDay);
}

/// Cartão de crédito. As datas seguem a mesma regra da web, em `invoices.ts`.
class CreditCard extends Option {
  const CreditCard({
    required super.id,
    required super.name,
    required this.closingDay,
    required this.dueDay,
  });

  CreditCard.fromJson(super.json)
    : closingDay = json['closingDay'],
      dueDay = json['dueDay'],
      super.fromJson();

  static List<CreditCard> list(Object? json) => _active(json, CreditCard.fromJson);

  /// De 1 a 31. Em mês mais curto, vale o último dia.
  final int closingDay;
  final int dueDay;

  DateTime _invoiceFor(DateTime purchase) {
    final closed = !purchase.isBefore(dayInMonth(purchase, closingDay));
    return dayInMonth(purchase, dueDay, (closed ? 1 : 0) + (dueDay > closingDay ? 0 : 1));
  }

  /// Vencimento da fatura em que a compra costuma entrar: a compra feita no dia do fechamento já
  /// fica para a seguinte.
  String invoiceFor(DateTime purchase) => toApiDate(_invoiceFor(purchase));

  /// A fatura provável, a anterior e a seguinte.
  List<String> invoicesAround(DateTime purchase) => [
    for (final later in [-1, 0, 1]) toApiDate(dayInMonth(_invoiceFor(purchase), dueDay, later)),
  ];
}

/// Entrada ou saída, no resumo do mês.
class Entry {
  const Entry._({
    required this.id,
    required this.kind,
    required this.amount,
    required this.description,
    required this.paymentDate,
    required this.account,
    required this.unsent,
    this.category,
    this.contact,
    this.cardId,
    this.isSettlement = false,
  });

  Entry._fromJson(Json json)
    : this._(
        id: json['id'],
        kind: Kind.parse(json['kind']),
        amount: json['amount'],
        description: json['description'],
        paymentDate: json['paymentDate'],
        account: Option.fromJson(json['account']),
        category: Option.fromJson(json['category'], kind: Kind.parse(json['kind'])),
        contact: Option.maybe(json['contact']),
        isSettlement: json['titleId'] != null,
        unsent: json['unsent'] == true,
      );

  /// As que valem, sem os estornos. As compras pagas em uma fatura viram uma saída só.
  static List<Entry> list(Object? json) {
    final items = _list(json, (item) => item).where((item) => item['reversal'] == null).toList();
    final entries = <Object, Entry>{};
    for (final (index, item) in items.indexed) {
      final entry = Entry._fromJson(item);
      final payment = item['invoicePayment'] as Json?;
      if (payment == null) {
        entries[index] = entry;
        continue;
      }
      final id = payment['id'] as String;
      entries[id] = Entry._(
        id: id,
        cardId: payment['card']['id'],
        kind: Kind.expense,
        amount: sumAmounts([entry.amount, ?entries[id]?.amount]),
        description: 'Fatura ${payment['card']['name']}',
        paymentDate: entry.paymentDate,
        account: entry.account,
        unsent: entry.unsent,
      );
    }
    return entries.values.toList();
  }

  /// Na fatura, o do pagamento dela.
  final String id;
  final Kind kind;
  final String amount;
  final String description;
  final String paymentDate;

  /// De onde o dinheiro saiu ou para onde foi.
  final Option account;

  /// `null` na fatura: cada compra tem a sua.
  final Option? category;
  final Option? contact;

  /// Cartão da fatura paga.
  final String? cardId;
  bool get isInvoice => cardId != null;

  /// Se é o pagamento ou o recebimento de um valor que estava em aberto.
  final bool isSettlement;

  /// Se ainda está só no aparelho.
  final bool unsent;
}

/// Quantos dias à frente o resumo avisa de um vencimento, e por quantos dias lembra uma obrigação
/// vencida e sem registro. Iguais aos do painel da web.
const dueSoonDays = 7;
const _pastDueDays = 30;

String _shift(DateTime date, int days) =>
    toApiDate(DateTime(date.year, date.month, date.day + days));

/// O que falta pagar ou receber.
sealed class OpenItem {
  const OpenItem();

  /// Junta em uma fatura as compras do mesmo cartão com o mesmo vencimento, no lugar da primeira.
  static List<OpenItem> list(Object? json) {
    final items = <Object, OpenItem>{};
    for (final title in _list(json, OpenTitle.fromJson)) {
      final card = title.card;
      if (card == null) {
        items[title.id] = title;
      } else {
        final invoice = items.putIfAbsent((
          card.id,
          title.dueDate,
        ), () => Invoice(card: card, dueDate: title.dueDate));
        (invoice as Invoice).purchases.add(title);
      }
    }
    return items.values.toList();
  }

  Kind get kind;
  String get description;

  /// O que falta, depois dos pagamentos parciais.
  String get openAmount;
  String get dueDate;

  /// Se ainda está só no aparelho, no todo ou em parte. Só pode ser pago depois do envio.
  bool get unsent;

  /// Se já venceu ou vence em breve.
  bool isDue(DateTime today) => dueDate.compareTo(_shift(today, dueSoonDays)) <= 0;
}

/// Um valor a pagar ou a receber.
class OpenTitle extends OpenItem {
  OpenTitle.fromJson(Json json)
    : id = json['id'],
      kind = Kind.parse(json['kind']),
      category = Option.fromJson(json['category'], kind: Kind.parse(json['kind'])),
      contact = Option.maybe(json['contact']),
      card = Option.maybe(json['card']),
      isInstallment = json['installmentPlanId'] != null,
      amount = json['amount'],
      openAmount = json['openAmount'],
      description = json['description'],
      competenceDate = json['competenceDate'],
      dueDate = json['dueDate'],
      unsent = json['unsent'] == true;

  final String id;
  @override
  final Kind kind;

  final Option category;

  /// Cliente ou fornecedor, se informado.
  final Option? contact;

  /// Se é uma das parcelas de um valor.
  final bool isInstallment;

  /// Cartão da compra, que é paga com a fatura.
  final Option? card;
  final String amount;
  @override
  final String openAmount;
  @override
  final String description;

  /// Data da venda ou da compra.
  final String competenceDate;
  @override
  final String dueDate;
  @override
  final bool unsent;
}

/// As compras de um cartão que vencem no mesmo dia.
class Invoice extends OpenItem {
  Invoice({required this.card, required this.dueDate});

  final Option card;
  @override
  final String dueDate;
  final List<OpenTitle> purchases = [];

  @override
  Kind get kind => Kind.expense;
  @override
  bool get unsent => purchases.any((purchase) => purchase.unsent);
  @override
  String get description => 'Fatura ${card.name}';
  @override
  String get openAmount => sumAmounts(purchases.map((purchase) => purchase.openAmount));
}

/// Item de um orçamento. Quantidade e valores no formato da API.
class QuoteItem {
  const QuoteItem({
    required this.description,
    required this.quantity,
    required this.unitPrice,
    this.productId,
  });

  QuoteItem.fromJson(Json json)
    : productId = json['productId'],
      description = json['description'],
      quantity = json['quantity'],
      unitPrice = json['unitPrice'];

  /// O que baixa do estoque na venda. `null` se foi só digitado.
  final String? productId;
  final String description;
  final String quantity;
  final String unitPrice;

  String get total => fromCents(lineCents(quantity, unitPrice));

  Json toJson() => {
    'productId': productId,
    'description': description,
    'quantity': quantity,
    'unitPrice': unitPrice,
  };
}

/// Quanto uma venda custa e o que sobra, com os custos de hoje. Só para a empresa.
typedef SaleResult = ({String cost, String profit, PerKm? perKm, List<String> withoutCost});

/// O mesmo em cada km de uma viagem, com até seis casas.
typedef PerKm = ({String price, String cost, String profit});

/// Orçamento que espera a resposta do cliente. Os aprovados e os recusados ficam só no site.
class Quote {
  Quote.fromJson(Json json)
    : id = json['id'],
      number = json['number'],
      contact = Option.fromJson(json['contact']),
      issueDate = json['issueDate'],
      validUntil = json['validUntil'],
      discount = json['discount'],
      notes = json['notes'],
      items = _list(json['items'], QuoteItem.fromJson),
      total = json['total'],
      vehicle = Option.maybe(json['vehicle']),
      result = switch (json['result']) {
        final Json result => (
          cost: result['cost'],
          profit: result['profit'],
          perKm: switch (result['perKm']) {
            final Json perKm => (
              price: perKm['price'],
              cost: perKm['cost'],
              profit: perKm['profit'],
            ),
            _ => null,
          },
          withoutCost: (result['withoutCost'] as List).cast<String>(),
        ),
        _ => null,
      },
      unsent = json['unsent'] == true;

  static List<Quote> list(Object? json) => _list(json, Quote.fromJson);

  final String id;

  /// Sequencial em cada empresa. Quem dá é a API: `null` até o primeiro envio.
  final int? number;
  final Option contact;
  final String issueDate;
  final String? validUntil;
  final String discount;
  final String? notes;
  final List<QuoteItem> items;
  final String total;

  /// Das viagens: o custo de cada km é o dele.
  final Option? vehicle;

  /// Quem calcula é a API: `null` até o envio.
  final SaleResult? result;

  /// Se o orçamento ou a última mudança dele ainda está só no aparelho.
  final bool unsent;

  String get name => number == null ? 'Orçamento novo' : 'Orçamento $number';

  /// O que a venda baixa do estoque.
  List<Need> get needs => [
    for (final QuoteItem(:productId, :quantity) in items)
      if (productId != null) (productId: productId, quantity: quantity),
  ];

  bool isExpired(DateTime today) =>
      validUntil != null && validUntil!.compareTo(toApiDate(today)) < 0;

  /// O orçamento em texto, para mandar por mensagem. O mesmo da web.
  String text(String company) => [
    'Orçamento ${number == null ? '' : '$number '}de $company',
    'Para: ${contact.name}',
    'Data: ${formatDate(issueDate)}',
    '',
    for (final item in items)
      '- ${item.description}: ${formatQuantity(item.quantity)} x '
          '${formatReais(sumAmounts([item.unitPrice]))} = ${formatReais(item.total)}',
    if (toCents(discount) > BigInt.zero) 'Desconto: ${formatReais(sumAmounts([discount]))}',
    'Total: ${formatReais(total)}',
    if (validUntil case final date?) ...['', 'Válido até ${formatDate(date)}.'],
    if (notes case final notes? when notes.isNotEmpty) ...['', notes],
  ].join('\n').replaceAll('\u00A0', ' ');
}

/// `pastDue` só diz que o prazo passou sem registro: pode ter sido cumprida fora do sistema.
enum ObligationStatus {
  done('DONE'),
  pending('PENDING'),
  pastDue('PAST_DUE');

  const ObligationStatus(this.code);

  final String code;

  static ObligationStatus parse(Object? code) => values.firstWhere((status) => status.code == code);
}

/// Obrigação do MEI: a guia de um mês (DAS) ou a declaração de um ano (DASN-Simei).
class Obligation {
  Obligation.fromJson(Json json)
    : code = json['obligation'],
      period = json['period'],
      dueDate = json['dueDate'],
      doneOn = json['doneOn'],
      status = ObligationStatus.parse(json['status']);

  static List<Obligation> list(Object? json) => _list(json, Obligation.fromJson);

  final String code;

  /// Primeiro dia do mês ou do ano a que se refere.
  final String period;
  final String dueDate;
  final String? doneOn;
  final ObligationStatus status;

  bool get isPayment => code == 'DAS';

  String get name => isPayment
      ? 'DAS de ${formatMonth(DateTime.parse(period)).toLowerCase()}'
      : 'Declaração anual de ${period.substring(0, 4)}';

  /// Se o resumo deve lembrar: está por volta do vencimento e sem registro.
  bool isDue(DateTime today) => status != ObligationStatus.done && isNear(today);

  /// Se venceu há pouco ou vence em breve.
  bool isNear(DateTime today) =>
      dueDate.compareTo(_shift(today, -_pastDueDays)) >= 0 &&
      dueDate.compareTo(_shift(today, dueSoonDays)) <= 0;

  /// Anos de vencimento a consultar para não perder um lembrete na virada do ano.
  static Set<int> yearsToLoad(DateTime today) => {
    for (final days in [-_pastDueDays, 0, dueSoonDays])
      DateTime(today.year, today.month, today.day + days).year,
  };
}

/// Quanto do limite do MEI foi usado no ano.
class MeiLimit {
  MeiLimit.fromJson(Json json)
    : amount = json['amount'],
      usedPercent = json['usedPercent'],
      remaining = json['remaining'],
      exceeded = (json['status'] as String).startsWith('EXCEEDED');

  final String amount;
  final String usedPercent;

  /// Negativo depois do limite.
  final String remaining;
  final bool exceeded;
}

/// Os números do mês, como no painel da web.
class Summary {
  /// Lê a cópia guardada no aparelho, que junta as respostas da API.
  Summary.fromJson(Json json)
    : month = DateTime.parse(json['today']),
      income = json['result']['income'],
      expense = json['result']['expense'],
      result = json['result']['result'],
      balance = json['cashFlow']['total']['closing'],
      receivable = json['titles']['receivable'],
      payable = json['titles']['payable'],
      open = OpenItem.list(json['titles']['titles']),
      entries = Entry.list(json['entries']['entries']),
      quotes = Quote.list(json['quotes']),
      revenue = json['revenue']?['total'],
      meiLimit = switch (json['revenue']?['meiLimit']) {
        final Json limit => MeiLimit.fromJson(limit),
        _ => null,
      },
      obligations = json['obligations'] == null ? null : Obligation.list(json['obligations']);

  /// Dia no mês dos números. Sem internet, pode ser um mês que já passou.
  final DateTime month;

  final String income;
  final String expense;
  final String result;
  final String balance;
  final String receivable;
  final String payable;
  final List<OpenItem> open;
  final List<Entry> entries;

  /// Do mais novo para o mais antigo.
  final List<Quote> quotes;

  /// Receita bruta do ano, se o cliente tem o recurso fiscal.
  final String? revenue;
  final MeiLimit? meiLimit;

  /// As que vencem neste ano e as que estão por volta do vencimento. `null` sem o recurso fiscal.
  final List<Obligation>? obligations;
}
