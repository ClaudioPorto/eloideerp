import '../api/api_client.dart';
import '../api/models.dart';
import 'setup.dart';
import 'setup_draft.dart';

/// Onde o guia guarda cada etapa: na API, em uma empresa que já existe, ou no rascunho deste
/// aparelho. Falha com um `ApiException`, com a mensagem pronta para a pessoa ler.
abstract interface class SetupStore {
  Future<void> setActivities(List<Activity> activities);
  Future<void> setPay(Json pay);
  Future<void> createVehicle(Json vehicle);
  Future<void> changeVehicle(String id, Json change);
  Future<void> addPart(String vehicleId, Json part);
  Future<void> createAccount(Json account);
  Future<void> createCard(Json card);
  Future<void> createCategory(Json category);
  Future<void> classifyCategory(String id, Json use);

  /// Conta fixa de despesa.
  Future<void> createBill(Json bill);
}

/// O que o cadastro pergunta à API.
class SetupApi {
  const SetupApi(this._api);

  final ApiClient _api;

  static const _noAnswer =
      'A consulta de CNPJ não respondeu. Preencha os dados da empresa e continue.';

  SetupStore storeOf(String companyId) => _CompanyStore(_api, companyId);

  /// O que a consulta pública diz do CNPJ. `notice`: por que não deu para achar. Sem a consulta, a
  /// pessoa preenche os dados e continua.
  Future<({Json? company, String? notice})> lookUp(String cnpj) async {
    try {
      return (company: await _api.post('companies/lookup', {'cnpj': cnpj}) as Json, notice: null);
    } on Unreachable {
      rethrow;
    } on NotFound catch (error) {
      return (company: null, notice: error.message);
    } on TemporaryFailure {
      return (company: null, notice: _noAnswer);
    }
  }

  Future<List<Activity>> findActivities(String text) async =>
      Activity.list(await _api.get('cnaes?text=${Uri.encodeQueryComponent(text)}'));

  /// Os encargos de um salário de dono de MEI. Nada é gravado.
  Future<Json> chargesOf(String salary) async =>
      await _api.get('salary-charges?salary=$salary') as Json;

  /// Repetir com o mesmo CNPJ devolve a empresa que já existe.
  Future<String> registerCompany(Json company) async {
    final companies = await _api.post('companies', company) as List;
    return companies.first['id'];
  }

  /// Lê o que já foi cadastrado na empresa.
  Future<SetupData> load(String companyId, DateTime today) async {
    final path = 'companies/$companyId';
    final [contract, companies] = await Future.wait([_api.get('contract'), _api.get('companies')]);
    final capabilities = contract['capabilities'] as List;
    final hasFinancial = capabilities.contains('FINANCIAL');
    final hasFiscal = capabilities.contains('FISCAL');
    final requests = {
      if (hasFinancial) ...{
        'vehicles': _api.get('$path/vehicles'),
        'accounts': _api.get('$path/financial-accounts'),
        'cards': _api.get('$path/credit-cards'),
        'categories': _api.get('$path/financial-categories'),
        'recurring': _api.get('$path/recurring-titles'),
        'goal': _api.get('$path/driver-goal'),
        'pay': _api.get('$path/owner-pay'),
        if (hasFiscal) 'revenue': _api.get('$path/gross-revenue?year=${today.year}'),
      },
    };
    final answers = Map.fromIterables(requests.keys, await Future.wait(requests.values));
    final salaryTitle = answers['pay']?['salaryTitle']?['id'];
    return SetupData.fromJson({
      ...answers,
      'company': (companies as List).cast<Json>().firstWhere((item) => item['id'] == companyId),
      'hasFinancial': hasFinancial,
      'hasFiscal': hasFiscal,
      'revenueCategories': answers['revenue']?['categories'],
      // O salário do dono e as contas do veículo aparecem nas etapas deles.
      'recurring': [
        for (final item in (answers['recurring'] as List? ?? const []).cast<Json>())
          if (item['id'] != salaryTitle && item['vehicle'] == null) item,
      ],
    });
  }
}

class _CompanyStore implements SetupStore {
  const _CompanyStore(this._api, this._companyId);

  final ApiClient _api;
  final String _companyId;

  Future<void> _send(String method, String path, Json body) =>
      _api.request(method, 'companies/$_companyId/$path', body);

  @override
  Future<void> setActivities(List<Activity> activities) => _send('PUT', 'activities', {
    'codes': [for (final activity in activities) activity.code],
  });

  /// Fora do MEI, só o salário e os dias: não há o cadastro do dono.
  @override
  Future<void> setPay(Json pay) =>
      _send('PUT', pay['owner'] == null ? 'driver-goal' : 'owner-pay', pay);

  @override
  Future<void> createVehicle(Json vehicle) => _send('POST', 'vehicles', vehicle);

  @override
  Future<void> changeVehicle(String id, Json change) => _send('PATCH', 'vehicles/$id', change);

  @override
  Future<void> addPart(String vehicleId, Json part) =>
      _send('POST', 'vehicles/$vehicleId/parts', part);

  @override
  Future<void> createAccount(Json account) => _send('POST', 'financial-accounts', account);

  @override
  Future<void> createCard(Json card) => _send('POST', 'credit-cards', card);

  @override
  Future<void> createCategory(Json category) => _send('POST', 'financial-categories', category);

  @override
  Future<void> classifyCategory(String id, Json use) =>
      _send('PUT', 'gross-revenue/categories/$id', use);

  @override
  Future<void> createBill(Json bill) => _send('POST', 'recurring-titles', bill);
}

/// Guarda cada etapa no rascunho. `keep` grava no aparelho.
class DraftStore implements SetupStore {
  const DraftStore(this._draft, this._api, this._keep);

  final SetupDraft _draft;
  final SetupApi _api;
  final Future<void> Function() _keep;

  Future<void> _add(List<Json> items, Json item, [bool Function(Json other)? among]) {
    if (items.any(
      (other) => (among?.call(other) ?? true) && sameName(other['name'], item['name']),
    )) {
      throw const ApiException('já está na lista. Use outro nome.');
    }
    items.add(item);
    return _keep();
  }

  @override
  Future<void> setActivities(List<Activity> activities) {
    _draft.activities = activities;
    return _keep();
  }

  @override
  Future<void> setPay(Json pay) async {
    _draft.pay = {...pay, 'charges': await _api.chargesOf(pay['monthlyIncome'])};
    await _keep();
  }

  @override
  Future<void> createVehicle(Json vehicle) {
    _draft.vehicle = vehicle;
    return _keep();
  }

  @override
  Future<void> changeVehicle(String id, Json change) {
    if (change['fixedCosts'] case final Json costs) {
      _draft.costs = costs;
    } else {
      _draft.vehicle = {...?_draft.vehicle, ...change};
    }
    return _keep();
  }

  @override
  Future<void> addPart(String vehicleId, Json part) => _add(_draft.parts, part);

  @override
  Future<void> createAccount(Json account) => _add(_draft.accounts, account);

  @override
  Future<void> createCard(Json card) => _add(_draft.cards, card);

  @override
  Future<void> createCategory(Json category) =>
      _add(_draft.categories, {...category}, (other) => other['kind'] == category['kind']);

  @override
  Future<void> classifyCategory(String id, Json use) {
    _draft.categories.firstWhere((item) => item['id'] == id)['use'] = use;
    return _keep();
  }

  @override
  Future<void> createBill(Json bill) {
    _draft.bills.add(bill);
    return _keep();
  }
}
