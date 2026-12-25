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
    final [result, cashFlow, titles, entries, revenue] = await Future.wait([
      api.get('$_company/financial-result?month=$month'),
      api.get('$_company/financial-cash-flow?month=$month'),
      api.get('$_company/financial-titles'),
      api.get('$_company/financial-entries?month=$month'),
      fiscal ? api.get('$_company/gross-revenue?year=${today.year}') : Future.value(),
    ]);
    return Summary.fromJson(
      result: result,
      cashFlow: cashFlow,
      titles: titles,
      entries: entries,
      revenue: revenue,
    );
  }

  Future<(List<Option> accounts, List<Option> categories)> entryOptions() async {
    final [accounts, categories] = await Future.wait([
      api.get('$_company/financial-accounts'),
      api.get('$_company/financial-categories'),
    ]);
    return (Option.accounts(accounts), Option.categories(categories));
  }

  /// `id` identifica o pedido: repetir o mesmo depois de uma falha não duplica o lançamento.
  Future<void> createEntry({
    required String id,
    required String accountId,
    required String categoryId,
    required String amount,
    required String description,
    required DateTime paymentDate,
    required DateTime competenceDate,
  }) => api.post('$_company/financial-entries', {
    'id': id,
    'accountId': accountId,
    'categoryId': categoryId,
    'amount': amount,
    'description': description,
    'paymentDate': toApiDate(paymentDate),
    'competenceDate': toApiDate(competenceDate),
  });
}
