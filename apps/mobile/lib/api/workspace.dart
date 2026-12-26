import 'package:uuid/uuid.dart';

import '../format.dart';
import '../offline/operation.dart';
import '../offline/projection.dart';
import '../offline/sync_service.dart';
import 'api_client.dart';
import 'models.dart';

/// O que falta para usar o app. Tudo isso se resolve no site.
enum Blocker {
  noCompany(
    'Cadastre sua empresa no site',
    'Depois do cadastro, volte aqui e toque em “Tentar de novo”.',
  ),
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
    this.products = const [],
    this.blocker,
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
  final List<Option> contacts;
  final List<Product> products;
  final Blocker? blocker;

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
      contacts: Option.contacts(data['contacts']),
      products: Product.list(data['products']),
    );
  }

  /// Lê da API tudo o que o app usa, para funcionar depois sem internet. `me` já foi lido.
  static Future<Json> fetch(ApiClient api, Json me, DateTime today) async {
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
    final fiscal = capabilities.contains('FISCAL');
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
      'quotes': api.get('$path/quotes?status=OPEN').then(_openQuotes),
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

  /// O app só usa o nome: documento, e-mail e telefone não ficam no aparelho.
  static List<Json> _withoutDetails(dynamic contacts) => [
    for (final contact in (contacts as List).cast<Json>())
      {'id': contact['id'], 'name': contact['name'], 'archived': contact['archived']},
  ];

  static List<Json> _openQuotes(dynamic quotes) => [
    for (final quote in (quotes as List).cast<Json>())
      {
        ...quote,
        'contact': {'id': quote['contact']['id'], 'name': quote['contact']['name']},
      },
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

  /// Cliente ou fornecedor. Só o nome é obrigatório; o resto pode ir vazio.
  Future<Option> createContact({
    required String name,
    required String document,
    required String phone,
    required String email,
  }) async {
    final id = const Uuid().v4();
    await _submit(OperationType.contact, 'contacts', {
      'id': id,
      'name': name,
      'document': document,
      'phone': phone,
      'email': email,
    }, title: name);
    return Option(id: id, name: name);
  }

  /// Produto ou serviço. `price` nulo: muda a cada venda.
  Future<(Product, bool)> createProduct({
    required String name,
    required bool isService,
    required String? price,
  }) async {
    final product = Product(id: const Uuid().v4(), name: name, isService: isService, price: price);
    final sent = await _submit(OperationType.product, 'products', {
      'id': product.id,
      ..._productData(name, isService, price),
    }, title: name);
    return (product, sent);
  }

  /// Muda o cadastro. Os orçamentos que já existem ficam como estão.
  Future<bool> editProduct(
    Product product, {
    required String name,
    required bool isService,
    required String? price,
    required bool archived,
  }) => _submit(
    OperationType.productEdit,
    'products/${product.id}',
    {..._productData(name, isService, price), 'archived': archived},
    id: const Uuid().v4(),
    title: 'Edição: ${product.name}',
  );

  static Json _productData(String name, bool isService, String? price) => {
    'kind': isService ? 'SERVICE' : 'PRODUCT',
    'name': name,
    'price': price,
  };

  Future<Option> createCategory({required String name, required Kind kind}) async {
    final id = const Uuid().v4();
    await _submit(OperationType.category, 'financial-categories', {
      'id': id,
      'name': name,
      'kind': kind.code,
    }, title: 'Categoria $name');
    return Option(id: id, name: name, kind: kind);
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

  /// Orçamento novo ou, com `quote`, a mudança dele. Só muda enquanto o cliente não respondeu.
  Future<bool> saveQuote({
    required String id,
    required String contactId,
    required DateTime issueDate,
    required DateTime? validUntil,
    required String discount,
    required String notes,
    required List<QuoteItem> items,
    required String total,
    Quote? quote,
  }) {
    final body = {
      'contactId': contactId,
      'issueDate': toApiDate(issueDate),
      'validUntil': validUntil == null ? null : toApiDate(validUntil),
      'discount': discount,
      'notes': notes,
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
