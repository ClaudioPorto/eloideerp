import 'package:eloide_mobile/api/models.dart';
import 'package:eloide_mobile/notices.dart';
import 'package:eloide_mobile/stock.dart';
import 'package:eloide_mobile/vehicles.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';
import 'products.dart';

const _market = Contact(id: 'mercado', name: 'Mercado');
const _offer = Offer(id: 'mercado', name: 'Mercado', price: '2.00', deliveryDays: 3);

/// Vem do Mercado e é vendido, a menos que se diga o contrário.
Product _sold(
  String id,
  String? stock, {
  String? minStock,
  String onOrder = '0',
  Recipe? recipe,
  bool forSale = true,
  bool hasSupplier = true,
  ProductKind type = ProductKind.product,
}) => Product(
  id: id,
  name: id,
  type: type,
  forSale: forSale,
  unit: Unit.kilogram,
  stock: stock,
  minStock: minStock,
  onOrder: onOrder,
  recipe: recipe,
  supplier: hasSupplier ? _market : null,
  suppliers: hasSupplier ? const [_offer] : const [],
);

PurchaseOrder _order(String createdAt, {bool hasSupplier = true}) => PurchaseOrder.fromJson({
  'id': 'pedido',
  'number': 7,
  'supplier': hasSupplier ? {'id': 'mercado', 'name': 'Mercado'} : null,
  'notes': null,
  'freight': null,
  'items': [
    {
      'productId': 'farinha',
      'name': 'farinha',
      'unit': 'KILOGRAM',
      'quantity': '5',
      'package': null,
      'price': null,
    },
  ],
  'createdAt': createdAt,
});

/// Só o grupo, o título e o texto.
List<String> _summary(
  List<Product> catalog, {
  List<Contact> contacts = const [_market],
  List<PurchaseOrder> orders = const [],
  List<Vehicle> vehicles = const [],
}) => [
  for (final notice in buildNotices(
    catalog: catalog,
    contacts: contacts,
    orders: orders,
    vehicles: vehicles,
    today: DateTime(2026, 12, 26),
  ))
    '${notice.group.name}: ${notice.title}: ${notice.text}'.replaceAll('\u00A0', ' '),
];

/// Os casos são os mesmos da web, em `notices.spec.ts`.
void main() {
  test('não avisa nada quando está tudo em dia', () {
    expect(_summary([_sold('farinha', '10')]), isEmpty);
  });

  test('separa o que falta do que está acabando e junta a compra por fornecedor', () {
    expect(_summary([_sold('açúcar', '1', minStock: '2'), _sold('farinha', '-2', minStock: '1')]), [
      'missing: farinha: Falta: 2 kg.',
      'low: açúcar: Está acabando: 1 kg.',
      r'purchase: Comprar de Mercado: açúcar, farinha. Previsto: R$ 14,00.',
    ]);
  });

  test('diz o que já está a caminho', () {
    expect(_summary([_sold('farinha', '1', minStock: '2', onOrder: '5')]), [
      'low: farinha: Está acabando: 1 kg, 5 kg a caminho.',
    ]);
  });

  test('o que tem ficha técnica se produz, não se compra', () {
    const Recipe recipe = (makes: '1', items: [(productId: 'farinha', quantity: '1')]);
    expect(_summary([_sold('bolo', '0', minStock: '1', recipe: recipe), _sold('farinha', '10')]), [
      'production: bolo: Acabou. Sugestão: fazer 2 kg.',
    ]);
  });

  test('avisa da compra que passou do prazo de entrega', () {
    final catalog = [_sold('farinha', '10')];
    expect(_summary(catalog, orders: [_order('2026-12-22T15:00:00.000Z')]), [
      'late: Pedido 7, Mercado: Devia ter chegado em 25/12/2026.',
    ]);
    // Ainda chega hoje, ou não se sabe o prazo.
    expect(_summary(catalog, orders: [_order('2026-12-23T15:00:00.000Z')]), isEmpty);
    expect(
      _summary(catalog, orders: [_order('2026-12-01T15:00:00.000Z', hasSupplier: false)]),
      isEmpty,
    );
  });

  test('junta em um aviso o que há para conferir em cada cadastro', () {
    expect(
      _summary([
        product('fermento', '1', archived: true),
        product('bolo', '5', makes: '1', recipe: {'fermento': '1'}),
        _sold('refrigerante', null),
        _sold('corante', '10', forSale: false, hasSupplier: false),
        _sold('entrega', null, hasSupplier: false, type: ProductKind.service),
      ]),
      [
        'registry: bolo: A ficha técnica usa cadastro inativo: fermento. '
            'Não é vendido nem está em nenhuma ficha técnica ou veículo.',
        'registry: refrigerante: É vendido, mas você ainda não disse quanto tem em estoque.',
        'registry: corante: Sem fornecedor: as compras não sabem de quem pedir. '
            'Não é vendido nem está em nenhuma ficha técnica ou veículo.',
      ],
    );
    expect(_summary([_sold('farinha', '10')], contacts: const []), [
      'registry: farinha: O fornecedor Mercado está inativo.',
    ]);
  });

  test('avisa a troca de cada veículo e já sugere comprar o que ela gasta', () {
    final car = Vehicle.fromJson(
      vehicle(
        'gol',
        'Gol',
        parts: [
          {
            ...part('pneus', 'Pneus', remainingKm: 800, lifespanKm: 50000, quantity: '4'),
            'product': {'id': 'pneu', 'name': 'pneu'},
            'daysLeft': 10,
          },
          part('oleo', 'Óleo', remainingKm: -200, lifespanKm: 10000),
          part('correia', 'Correia', remainingKm: 5000, lifespanKm: 50000),
        ],
      ),
    );
    expect(_summary([_sold('pneu', '1', forSale: false)], vehicles: [car]), [
      'vehicle: Óleo, Gol: Passou 200 km da hora de trocar.',
      'vehicle: Pneus, Gol: Faltam 800 km, cerca de 10 dias.',
      r'purchase: Comprar de Mercado: pneu. Previsto: R$ 6,00.',
    ]);
  });

  test('avisa que falta o combustível, e não pede o saldo do que não é controlado', () {
    const fuel = Product(id: 'gasolina', name: 'gasolina', tracksStock: false);
    final car = Vehicle.fromJson(vehicle('gol', 'Gol', costPerKm: null));
    expect(_summary([fuel], vehicles: [car]), [
      'registry: Gol: Falta quantos km faz por litro ou o preço do combustível: sem isso, não há '
          'custo por km.',
    ]);
  });
}
