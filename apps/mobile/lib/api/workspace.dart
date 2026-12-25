import '../format.dart';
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

/// Quem entrou e a empresa em uso. Só decide o que mostrar: quem autoriza é a API.
class Workspace {
  const Workspace._({
    required this.api,
    required this.name,
    required this.email,
    this.companyId = '',
    this.companyName = '',
    this.fiscal = false,
    this.blocker,
  });

  final ApiClient api;
  final String name;
  final String email;
  final String companyId;
  final String companyName;

  /// Se o cliente tem o recurso fiscal.
  final bool fiscal;
  final Blocker? blocker;

  static Future<Workspace> load(ApiClient api) async {
    final Json me = await api.get('me');
    final [String name, String email] = [me['name'], me['email']];
    Workspace blocked(Blocker blocker) =>
        Workspace._(api: api, name: name, email: email, blocker: blocker);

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
    final establishments = (company['establishments'] as List).cast<Json>();
    return Workspace._(
      api: api,
      name: name,
      email: email,
      companyId: company['id'],
      companyName: establishments.firstOrNull?['tradeName'] ?? company['legalName'],
      fiscal: capabilities.contains('FISCAL'),
    );
  }

  String get _company => 'companies/$companyId';

  Future<Summary> summary(DateTime today) async {
    final month = toApiDate(today).substring(0, 7);
    final [result, cashFlow, titles, entries, revenue, obligations] = await Future.wait([
      api.get('$_company/financial-result?month=$month'),
      api.get('$_company/financial-cash-flow?month=$month'),
      api.get('$_company/financial-titles'),
      api.get('$_company/financial-entries?month=$month'),
      fiscal ? api.get('$_company/gross-revenue?year=${today.year}') : Future.value(),
      fiscal ? _obligations(today) : Future.value(),
    ]);
    return Summary.fromJson(
      result: result,
      cashFlow: cashFlow,
      titles: titles,
      entries: entries,
      revenue: revenue,
      obligations: obligations,
    );
  }

  Future<List<Obligation>> _obligations(DateTime today) async {
    final years = await Future.wait([
      for (final year in Obligation.yearsToLoad(today))
        api.get('$_company/mei-obligations?year=$year'),
    ]);
    return years
        .expand(Obligation.list)
        .where((item) => item.dueDate.startsWith('${today.year}-') || item.isNear(today))
        .toList();
  }

  Future<List<Account>> accounts() async =>
      Account.list(await api.get('$_company/financial-accounts'));

  Future<List<CreditCard>> cards() async =>
      CreditCard.list(await api.get('$_company/credit-cards'));

  Future<List<Option>> categories() async =>
      Option.categories(await api.get('$_company/financial-categories'));

  Future<List<Option>> contacts() async => Option.contacts(await api.get('$_company/contacts'));

  /// Cliente ou fornecedor. Só o nome é obrigatório; o resto pode ir vazio.
  Future<Option> createContact({
    required String name,
    required String document,
    required String phone,
    required String email,
  }) async {
    final Json contact = await api.post('$_company/contacts', {
      'name': name,
      'document': document,
      'phone': phone,
      'email': email,
    });
    return Option(id: contact['id'], name: contact['name']);
  }

  /// `id` identifica o pedido: repetir o mesmo depois de uma falha não duplica o registro.
  Future<void> createEntry({
    required String id,
    required String accountId,
    required String categoryId,
    required String amount,
    required String description,
    required DateTime paymentDate,
    required DateTime competenceDate,
    String? contactId,
  }) => api.post('$_company/financial-entries', {
    'id': id,
    'accountId': accountId,
    'categoryId': categoryId,
    'amount': amount,
    'description': description,
    'paymentDate': toApiDate(paymentDate),
    'competenceDate': toApiDate(competenceDate),
    'contactId': contactId,
  });

  /// Valor em aberto ou compra no cartão, com `dueDate` no vencimento da fatura. `id` como em
  /// `createEntry`.
  Future<void> createTitle({
    required String id,
    required String categoryId,
    required String amount,
    required String description,
    required String dueDate,
    required DateTime competenceDate,
    String? contactId,
    String? cardId,
    int installments = 1,
  }) => api.post('$_company/financial-titles${installments > 1 ? '/installments' : ''}', {
    'id': id,
    'categoryId': categoryId,
    'amount': amount,
    'description': description,
    'dueDate': dueDate,
    'competenceDate': toApiDate(competenceDate),
    'contactId': contactId,
    'cardId': cardId,
    if (installments > 1) 'installments': installments,
  });

  /// Registra o pagamento ou o recebimento, total ou parcial. `id` como em `createEntry`.
  /// `amount` é o dinheiro que se moveu: inclui `lateFee` (juros e multa) e não inclui `discount`.
  Future<void> settle(
    OpenTitle title, {
    required String id,
    required String accountId,
    required String amount,
    required DateTime paymentDate,
    String lateFee = '0',
    String discount = '0',
  }) => api.post('$_company/financial-titles/${title.id}/settlements', {
    'id': id,
    'accountId': accountId,
    'amount': amount,
    'lateFee': lateFee,
    'discount': discount,
    'paymentDate': toApiDate(paymentDate),
  });

  /// Paga a fatura inteira. A API recusa se o total mudou depois que a tela abriu.
  Future<void> payInvoice(
    Invoice invoice, {
    required String id,
    required String accountId,
    required DateTime paymentDate,
  }) => api.post('$_company/credit-cards/${invoice.card.id}/invoice-payments', {
    'id': id,
    'dueDate': invoice.dueDate,
    'accountId': accountId,
    'amount': invoice.openAmount,
    'paymentDate': toApiDate(paymentDate),
  });

  /// Guarda o dia em que a pessoa pagou ou entregou; `null` desfaz.
  Future<void> mark(Obligation obligation, DateTime? doneOn) => api.put(
    '$_company/mei-obligations/${obligation.code}/${obligation.period}',
    {'doneOn': doneOn == null ? null : toApiDate(doneOn)},
  );

  /// Passa dinheiro de uma conta para outra. `id` como em `createEntry`.
  Future<void> transfer({
    required String id,
    required String fromAccountId,
    required String toAccountId,
    required String amount,
    required DateTime date,
  }) => api.post('$_company/financial-transfers', {
    'id': id,
    'fromAccountId': fromAccountId,
    'toAccountId': toAccountId,
    'amount': amount,
    'transferDate': toApiDate(date),
  });
}
