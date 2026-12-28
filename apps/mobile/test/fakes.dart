import 'dart:async';
import 'dart:convert';

import 'package:eloide_mobile/access_lock.dart';
import 'package:eloide_mobile/api/api_client.dart';
import 'package:eloide_mobile/api/session_store.dart';
import 'package:eloide_mobile/device_auth.dart';
import 'package:eloide_mobile/format.dart';
import 'package:eloide_mobile/offline/offline_store.dart';
import 'package:eloide_mobile/offline/sync_service.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

const cookie = '__Secure-eloide.session_token=abc.def%3D';

class MemoryStore implements SessionStore {
  MemoryStore([this.value]);

  String? value;

  @override
  Future<String?> read() async => value;

  @override
  Future<void> write(String? value) async => this.value = value;
}

/// Leitor de digital de mentira.
class FakeDeviceAuth implements DeviceAuth {
  @override
  Future<bool> get available async => hasScreenLock;
  bool hasScreenLock = true;
  bool recognizes = true;
  int asked = 0;

  @override
  Future<bool> confirm() async {
    asked++;
    return recognizes;
  }
}

/// Guarda na memória o que ficaria no arquivo do aparelho.
class MemoryOfflineStore implements OfflineStore {
  String? content;

  @override
  Future<String?> read() async => content;

  @override
  Future<void> write(String content) async => this.content = content;
}

/// API de mentira: responde pelo caminho e guarda o que recebeu.
class FakeApi {
  FakeApi([Map<String, Object?> overrides = const {}]) : routes = {..._routes(), ...overrides};

  /// Resposta por "MÉTODO caminho". Um `http.Response` é devolvido como está,
  /// e uma função recebe os parâmetros do endereço.
  final Map<String, Object?> routes;
  final List<http.Request> requests = [];
  bool offline = false;

  /// Pedidos, como "MÉTODO caminho", que a API grava, mas cuja resposta se perde.
  final Set<String> lost = {};

  late final ApiClient client = ApiClient(
    site: Uri.parse('https://site.exemplo'),
    store: store,
    client: MockClient(_answer),
  );
  final MemoryStore store = MemoryStore(cookie);
  final MemoryOfflineStore device = MemoryOfflineStore();
  late final StreamController<void> connected = StreamController.broadcast();
  late SyncService sync = SyncService(api: client, store: device, connected: connected.stream);

  /// Como fechar e abrir o app: só resta o que foi gravado no aparelho.
  void restart() {
    sync.stop();
    sync = SyncService(api: client, store: device, connected: connected.stream);
  }

  /// O que o aparelho lembra para entrar sem digitar a senha.
  final MemoryStore access = MemoryStore();
  final FakeDeviceAuth deviceAuth = FakeDeviceAuth();
  DateTime now = DateTime(2026, 12, 25, 12);
  late final AccessLock lock = AccessLock(
    api: client,
    store: access,
    auth: deviceAuth,
    now: () => now,
  );

  Future<http.Response> _answer(http.Request request) async {
    requests.add(request);
    if (offline) throw http.ClientException('sem rede');
    final path = request.url.path.replaceFirst('/api/v1/', '');
    if (lost.contains('${request.method} $path')) throw http.ClientException('sem resposta');
    final answer = routes['${request.method} $path'];
    if (answer is Future<http.Response>) return answer;
    if (answer is http.Response) return answer;
    if (answer is Function) return json(answer(request.url.queryParameters));
    if (answer == null) return json({'message': 'Não encontrado'}, 404);
    return json(answer);
  }

  Iterable<http.Request> sent(String method, String path) =>
      requests.where((request) => request.method == method && request.url.path == '/api/v1/$path');
}

http.Response json(Object? body, [int status = 200, Map<String, String> headers = const {}]) =>
    http.Response.bytes(utf8.encode(jsonEncode(body)), status, headers: headers);

/// Dia a `days` de hoje, no formato da API.
String day(int days) {
  final today = todayInBrazil();
  return toApiDate(DateTime(today.year, today.month, today.day + days));
}

Map<String, Object?> _routes() => {
  'GET me': {
    'name': 'Marina Souza',
    'email': 'marina@example.com',
    'memberships': [
      {'tenantId': 't1', 'role': 'OWNER'},
    ],
    'activeTenantId': 't1',
  },
  'GET contract': {
    'capabilities': ['COMPANY', 'FINANCIAL', 'FISCAL'],
    'contract': null,
  },
  'GET companies': [
    {
      'id': 'c1',
      'legalName': 'Marina Souza Doces',
      'establishments': [
        {'id': 'e1', 'cnpj': '12ABC34501DE35', 'tradeName': 'Doces da Marina'},
      ],
    },
  ],
  'GET companies/c1/financial-result': {
    'income': '9380.00',
    'expense': '3496.40',
    'result': '5883.60',
    'categories': <Object>[],
  },
  'GET companies/c1/financial-cash-flow': {
    'total': {'opening': '0.00', 'income': '0.00', 'expense': '0.00', 'closing': '24567.00'},
    'accounts': <Object>[],
  },
  'GET companies/c1/financial-titles': {
    'receivable': '960.00',
    'payable': '415.90',
    'titles': [
      {
        ..._title('t1', 'Doces para formatura', 'INCOME', '320.00', day(-1)),
        'contact': {'id': 'p1', 'name': 'Ana Fictícia'},
      },
      _title('t2', 'Fornecedor de chocolate', 'EXPENSE', '415.90', day(6)),
      _title('t3', 'Bolo de março', 'INCOME', '640.00', day(40)),
      _title('t4', 'Gasolina', 'EXPENSE', '100.00', day(41), card: _card),
      _title('t5', 'Pneu', 'EXPENSE', '150.25', day(41), card: _card),
    ],
  },
  'GET companies/c1/mei-obligations': obligations([
    obligation('DASN_SIMEI', '2025-01-01', day(-200), 'DONE'),
    obligation('DAS', '2026-10-01', day(-60), 'PAST_DUE'),
    obligation('DAS', '2026-11-01', day(-5), 'PAST_DUE'),
    obligation('DAS', '2026-12-01', day(3), 'PENDING'),
  ]),
  'GET companies/c1/financial-entries': {
    'income': '0.00',
    'expense': '0.00',
    'entries': [
      _entry('Cestas de Natal', 'INCOME', '3180.00', id: 'n1'),
      {
        ..._entry('Conta de luz', 'EXPENSE', '190.50', id: 'n2'),
        'contact': {'id': 'p2', 'name': 'Antigo Fictício'},
      },
      {..._entry('Etiquetas', 'EXPENSE', '20.05'), 'invoicePayment': _payment},
      {..._entry('Embalagens', 'EXPENSE', '30.00'), 'invoicePayment': _payment},
      {
        ..._entry('Venda errada', 'INCOME', '10.00'),
        'reversal': {'reason': 'Engano', 'createdAt': ''},
      },
    ],
  },
  'GET companies/c1/products': [
    {'id': 'd1', 'kind': 'PRODUCT', 'name': 'Bolo de pote', 'price': '12.50', 'archived': false},
    {'id': 'd2', 'kind': 'SERVICE', 'name': 'Decoração', 'price': null, 'archived': false},
    {'id': 'd3', 'kind': 'PRODUCT', 'name': 'Antigo', 'price': '1.00', 'archived': true},
  ],
  'GET companies/c1/purchase-orders': <Object>[],
  'GET companies/c1/vehicles': <Object>[],
  'GET companies/c1/quotes': [
    {
      'id': 'q1',
      'number': 7,
      'status': 'OPEN',
      'contact': {'id': 'p1', 'name': 'Ana Fictícia', 'document': '52998224725'},
      'issueDate': '2026-01-10',
      'validUntil': '2026-01-20',
      'discount': '5.00',
      'notes': 'Entrega no sábado.',
      'items': [
        {'description': 'Bolo', 'quantity': '1.5', 'unitPrice': '40.00', 'total': '60.00'},
      ],
      'total': '55.00',
      'sale': null,
    },
  ],
  'GET companies/c1/gross-revenue': {
    'total': '38500.00',
    'meiLimit': {
      'amount': '81000.00',
      'usedPercent': '47.5',
      'remaining': '42500.00',
      'status': 'WITHIN',
    },
  },
  'GET companies/c1/financial-accounts': [
    {
      'id': 'a1',
      'name': 'Banco',
      'kind': 'CHECKING',
      'openingDate': '2020-01-01',
      'archived': false,
    },
    {
      'id': 'a2',
      'name': 'Conta antiga',
      'kind': 'CASH',
      'openingDate': '2020-01-01',
      'archived': true,
    },
  ],
  'GET companies/c1/credit-cards': [
    {'id': 'k1', 'name': 'Azul', 'closingDay': 28, 'dueDay': 5, 'archived': false},
    {'id': 'k2', 'name': 'Cartão antigo', 'closingDay': 1, 'dueDay': 9, 'archived': true},
  ],
  'GET companies/c1/contacts': [
    {'id': 'p1', 'name': 'Ana Fictícia', 'archived': false},
    {'id': 'p2', 'name': 'Antigo Fictício', 'archived': true},
  ],
  'GET companies/c1/financial-categories': [
    {'id': 'g1', 'name': 'Vendas', 'kind': 'INCOME', 'archived': false},
    {'id': 'g2', 'name': 'Aluguel', 'kind': 'EXPENSE', 'archived': false},
  ],
};

/// Como a API, devolve só as que vencem no ano pedido.
Object Function(Map<String, String>) obligations(List<Map<String, Object?>> items) =>
    (query) =>
        items.where((item) => (item['dueDate']! as String).startsWith(query['year']!)).toList();

Map<String, Object?> obligation(String code, String period, String dueDate, String status) => {
  'obligation': code,
  'period': period,
  'dueDate': dueDate,
  'doneOn': status == 'DONE' ? dueDate : null,
  'status': status,
};

const _card = {'id': 'k1', 'name': 'Azul'};
const _payment = {'id': 'f1', 'dueDate': '2026-12-05', 'card': _card};

Map<String, Object?> _title(
  String id,
  String description,
  String kind,
  String amount,
  String dueDate, {
  Object? card,
}) => {
  'id': id,
  'card': card,
  'competenceDate': day(0),
  'category': kind == 'INCOME' ? {'id': 'g1', 'name': 'Vendas'} : {'id': 'g2', 'name': 'Aluguel'},
  'amount': amount,
  'description': description,
  'kind': kind,
  'openAmount': amount,
  'dueDate': dueDate,
};

Map<String, Object?> _entry(String description, String kind, String amount, {String id = ''}) => {
  'id': id,
  'account': {'id': 'a1', 'name': 'Banco'},
  'category': kind == 'INCOME' ? {'id': 'g1', 'name': 'Vendas'} : {'id': 'g2', 'name': 'Aluguel'},
  'description': description,
  'kind': kind,
  'amount': amount,
  'paymentDate': day(0),
  'reversal': null,
  'invoicePayment': null,
};

/// Uma confeitaria: o bolo leva farinha e recheio, e o recheio leva leite. A farinha está no aviso.
final bakery = <String, Object?>{
  'GET companies/c1/contacts': [
    {'id': 'p1', 'name': 'Ana Fictícia', 'archived': false},
    {'id': 'p3', 'name': 'Atacado Fictício', 'archived': false},
  ],
  'GET companies/c1/products': [
    _product('bolo', 'Bolo', '1', forSale: true, recipe: ('2', {'farinha': '1', 'recheio': '0.4'})),
    _product('recheio', 'Recheio', null, recipe: ('1', {'leite': '0.5'})),
    {
      ..._product('farinha', 'Farinha', '2'),
      'minStock': '2',
      'supplier': {'id': 'p3', 'name': 'Atacado Fictício'},
    },
    _product('leite', 'Leite', '1', unit: 'LITER'),
  ],
  'GET companies/c1/quotes': [
    {
      'id': 'q1',
      'number': 7,
      'status': 'OPEN',
      'contact': {'id': 'p1', 'name': 'Ana Fictícia'},
      'issueDate': '2026-01-10',
      'validUntil': null,
      'discount': '0.00',
      'notes': null,
      'items': [
        {
          'productId': 'bolo',
          'description': 'Bolo',
          'quantity': '7',
          'unitPrice': '40.00',
          'total': '280.00',
        },
      ],
      'total': '280.00',
      'sale': null,
    },
  ],
};

/// Dois veículos: o principal com óleo e pneus, que saem do estoque, e uma viagem por km.
final garage = <String, Object?>{
  'GET companies/c1/vehicles': [
    vehicle(
      'gol',
      'Gol',
      isMain: true,
      costPerKm: '0.972',
      fixedCosts: {
        'insurance': '2400.00',
        'vehicleTax': '1200.00',
        'licensing': null,
        'otherYearly': null,
        'yearlyDepreciation': '2400.00',
        'perYear': '6000.00',
        'kilometers': 20000,
        'isMeasured': false,
        'costPerKm': '0.3',
      },
      parts: [
        part('oleo', 'Troca de óleo', remainingKm: 500, lifespanKm: 10000),
        {
          ...part('pneus', 'Pneus', remainingKm: 9000, lifespanKm: 50000, quantity: '4'),
          'product': {'id': 'pneu', 'name': 'Pneu', 'unit': 'UNIT'},
          'costPerKm': '0.032',
        },
      ],
    ),
    vehicle('van', 'Van'),
  ],
  'GET companies/c1/products': [
    {
      ..._product('viagem', 'Viagem', null, forSale: true, unit: 'KILOMETER'),
      'kind': 'SERVICE',
      'price': '3.50',
    },
    {
      ..._product('pneu', 'Pneu', '6', unit: 'UNIT'),
      'supplier': {'id': 'p1', 'name': 'Ana Fictícia'},
    },
    {
      ..._product('gasolina', 'Gasolina', null, unit: 'LITER'),
      'forSale': true,
      'price': '7.00',
      'tracksStock': false,
      'cost': '6.00',
      'costing': {'unit': '6', 'items': <Object>[]},
    },
  ],
  'GET companies/c1/quotes': <Object>[],
};

Map<String, Object?> vehicle(
  String id,
  String name, {
  bool isMain = false,
  List<Map<String, Object?>> parts = const [],
  String? costPerKm = '0.672',
  Map<String, Object?>? fixedCosts,
  List<Map<String, Object?>>? fuels,
}) => {
  'id': id,
  'name': name,
  'plate': 'ABC1234',
  'fuel': 'GASOLINE',
  'isMain': isMain,
  'archived': false,
  'odometer': 50000,
  'lastReading': {'date': day(-1), 'odometer': 50000},
  'fuelUse': {'consumption': '10', 'price': '6', 'costPerKm': '0.6', 'isMeasured': false},
  'parts': parts,
  // A cópia de um app mais antigo não tem estes três.
  'fuels': ?fuels,
  if (fixedCosts != null) ...{'variableCostPerKm': '0.672', 'fixedCosts': fixedCosts},
  'costPerKm': costPerKm,
};

Map<String, Object?> fuel(
  String code, {
  required String consumption,
  required String price,
  required String costPerKm,
  required String saving,
  String? yearlySaving,
  bool isCheapest = false,
}) => {
  'fuel': code,
  'product': null,
  'use': {
    'consumption': consumption,
    'price': price,
    'priceSource': 'INFORMED',
    'costPerKm': costPerKm,
    'isMeasured': false,
  },
  'savingPerKm': saving,
  'yearlySaving': yearlySaving,
  'isCheapest': isCheapest,
};

Map<String, Object?> part(
  String id,
  String name, {
  required int remainingKm,
  required int lifespanKm,
  String quantity = '1',
}) => {
  'id': id,
  'name': name,
  'product': null,
  'quantity': quantity,
  'unitCost': '400.00',
  'lifespanKm': lifespanKm,
  'installedAtKm': 50000 + remainingKm - lifespanKm,
  'costPerKm': '0.04',
  'remainingKm': remainingKm,
  'daysLeft': null,
  'status': remainingKm <= 1000 ? 'SOON' : 'OK',
};

Map<String, Object?> _product(
  String id,
  String name,
  String? stock, {
  bool forSale = false,
  String unit = 'KILOGRAM',
  (String, Map<String, String>)? recipe,
}) => {
  'id': id,
  'kind': 'PRODUCT',
  'forSale': forSale,
  'name': name,
  'price': null,
  'unit': unit,
  'recipe': recipe == null
      ? null
      : {
          'yield': recipe.$1,
          'items': [
            for (final MapEntry(:key, :value) in recipe.$2.entries)
              {'productId': key, 'quantity': value},
          ],
        },
  'minStock': null,
  'stock': stock,
  'onOrder': '0',
  'supplier': null,
  'archived': false,
};
