import 'package:eloide_mobile/api/models.dart';
import 'package:eloide_mobile/stock.dart';
import 'package:flutter_test/flutter_test.dart';

Product product(
  String id,
  String? stock, {
  String? makes,
  Map<String, String> recipe = const {},
  Unit unit = Unit.kilogram,
  String? minStock,
  String onOrder = '0',
  Option? supplier,
  bool archived = false,
}) => Product(
  id: id,
  name: id,
  type: ProductKind.ingredient,
  unit: unit,
  stock: stock,
  minStock: minStock,
  onOrder: onOrder,
  supplier: supplier,
  archived: archived,
  recipe: makes == null
      ? null
      : (
          makes: makes,
          items: [
            for (final MapEntry(:key, :value) in recipe.entries) (productId: key, quantity: value),
          ],
        ),
);

/// Dois quilos de bolo levam 1 de farinha, 0,4 de recheio e água, que ninguém controla.
List<Product> bakery(String? cake, String? filling) => [
  product('bolo', cake, makes: '2', recipe: {'farinha': '1', 'recheio': '0.4', 'água': '0.6'}),
  product('recheio', filling, makes: '1', recipe: {'leite': '0.5', 'farinha': '0.1'}),
  product('farinha', '1'),
  product('leite', '3'),
  product('água', null),
];

List<Need> sell(List<String> quantities) => [
  for (final quantity in quantities) (productId: 'bolo', quantity: quantity),
];

Map<String, String> used(List<Product> products, List<String> quantities) => {
  for (final need in consume(products, sell(quantities))) need.productId: need.quantity,
};

List<(String?, List<(String, String?)>)> suggested(
  List<Product> products, [
  List<Need> demands = const [],
]) => [
  for (final (:supplier, :items) in suggestOrders(products, demands))
    (supplier?.name, [for (final item in items) (item.product.id, item.quantity)]),
];

/// As mesmas contas são testadas na API e na web.
void main() {
  group('o que sai do estoque', () {
    test('usa primeiro o que está pronto', () {
      expect(used(bakery('5', '1'), ['4']), {'bolo': '4'});
    });

    test('no que falta, segue a receita e a receita de dentro dela', () {
      expect(used(bakery('1', '0.3'), ['5']), {
        'bolo': '1',
        'farinha': '2.05',
        'recheio': '0.3',
        'leite': '0.25',
      });
    });

    test('sem controlar o pronto, tudo sai pela receita', () {
      expect(used(bakery(null, null), ['1']), {'farinha': '0.52', 'leite': '0.1'});
    });

    test('dois itens não usam o mesmo estoque, e um saldo negativo não conta como pronto', () {
      expect(used(bakery('3', '-1'), ['2', '2']), {'bolo': '3', 'farinha': '0.52', 'leite': '0.1'});
    });

    test('uma receita que não fecha é arredondada em seis casas, e o meio vai para o par', () {
      Need needed(String makes, String quantity) => recipeNeeds((
        makes: makes,
        items: [(productId: 'sal', quantity: quantity)],
      ), '0.001').single;
      expect(needed('0.6', '0.001').quantity, '0.000002');
      expect(needed('0.4', '0.001').quantity, '0.000002');
      expect(needed('0.4', '0.003').quantity, '0.000008');
    });
  });

  test('diz o que falta, somando o que já faltava', () {
    List<(String, String)> missing(List<Product> products, String quantity) => [
      for (final item in shortages(products, sell([quantity]))) (item.product.id, item.missing),
    ];
    expect(missing(bakery('1', '0.3'), '5'), [('farinha', '1.05')]);
    expect(missing(bakery('5', null), '5'), isEmpty);
    expect(missing([product('bolo', '-1')], '2'), [('bolo', '3')]);
  });

  test('diz quanto dá para fazer', () {
    final products = bakery(null, null);
    // Cada quilo de bolo leva 0,52 de farinha, e há 1.
    expect(canMake(products, products.first.recipe!), '1.923');
    expect(canMake(products, (makes: '1', items: [(productId: 'água', quantity: '1')])), isNull);
  });

  test('mostra a quantidade na medida mais fácil de ler', () {
    String shown(String quantity, Unit unit) =>
        formatStock(quantity, unit).replaceAll('\u00A0', ' ');
    expect(shown('2.5', Unit.kilogram), '2,5 kg');
    expect(shown('0.25', Unit.kilogram), '250 g');
    expect(shown('-0.25', Unit.liter), '-250 ml');
    expect(shown('0.001667', Unit.kilogram), '1,667 g');
    expect(shown('0', Unit.kilogram), '0 kg');
    expect(shown('1200', Unit.unit), '1.200 un');
    expect(shown('0.5', Unit.unit), '0,5 un');
    expect(toMeasured('0.25', Unit.kilogram), (number: '250', measure: 'g'));
    expect(toMeasured('1200', Unit.unit), (number: '1200', measure: 'un'));
  });

  test('lê a quantidade na medida escolhida', () {
    expect(parseMeasured('250', Unit.kilogram, 'g'), '0.25');
    expect(parseMeasured('1,5', Unit.kilogram, 'kg'), '1.5');
    expect(parseMeasured('1,5', Unit.meter, 'cm'), '0.015');
    expect(parseMeasured('0', Unit.unit, 'un'), '0');
    // Menos de um grama não cabe nas três casas.
    expect(parseMeasured('0,5', Unit.kilogram, 'g'), isNull);
    expect(parseMeasured('1.5', Unit.kilogram, 'kg'), isNull);
  });

  test('avisa quando está acabando, acabou ou falta', () {
    String? alert(String? stock, {String? minStock, String? makes, bool archived = false}) =>
        stockAlert(product('farinha', stock, minStock: minStock, makes: makes, archived: archived))
            ?.replaceAll('\u00A0', ' ');
    expect(alert('1'), isNull);
    expect(alert(null, minStock: '2'), isNull);
    expect(alert('1', minStock: '1'), 'Está acabando: 1 kg');
    expect(alert('0'), 'Acabou');
    expect(alert('-0.5'), 'Falta: 500 g');
    expect(alert('-1', archived: true), isNull);
    // Feito na hora: zerado é o normal.
    expect(alert('0', makes: '1'), isNull);
    expect(alert('0', makes: '1', minStock: '1'), 'Acabou');
  });

  group('pedidos sugeridos', () {
    test('separa por fornecedor e volta ao dobro do aviso', () {
      const zeta = Option(id: 'z', name: 'Zeta');
      const wholesale = Option(id: 'a', name: 'Atacado');
      final orders = suggested([
        product('sal', '0'),
        product('farinha', '0.5', minStock: '2', supplier: zeta),
        product('leite', '-1.25', supplier: wholesale),
        product('açúcar', '1', minStock: '1', supplier: zeta),
        product('óleo', '3', minStock: '2', supplier: zeta),
      ]);
      expect(orders.map((order) => order.$1), ['Atacado', 'Zeta', null]);
      expect(orders.map((order) => order.$2), [
        [('leite', '1.25')],
        [('farinha', '3.5'), ('açúcar', '1')],
        [('sal', null)],
      ]);
    });

    test('desconta o que está a caminho', () {
      Iterable<Object> items(Product product) => suggested([product]).expand((order) => order.$2);
      expect(items(product('farinha', '-1', minStock: '2', onOrder: '1')), [('farinha', '4')]);
      expect(items(product('farinha', '-1', minStock: '2', onOrder: '4')), isEmpty);
      expect(items(product('sal', '-1', onOrder: '1')), isEmpty);
    });

    test('arredonda para cima, e o que é contado vem inteiro', () {
      expect(suggested([product('sal', '-0.001667')]).single.$2, [('sal', '0.002')]);
      expect(suggested([product('ovo', '-2.5', unit: Unit.unit)]).single.$2, [('ovo', '3')]);
    });

    test('ignora o que se faz, o que não é controlado e o arquivado', () {
      expect(
        suggested([
          product('bolo', '-1', makes: '1', recipe: {'água': '1'}),
          product('água', null, minStock: '1'),
          product('fermento', '-1', archived: true),
        ]),
        isEmpty,
      );
    });

    test('inclui o que um pedido ou uma produção vai gastar', () {
      final products = [
        product('bolo', '1', makes: '1', recipe: {'farinha': '0.5'}),
        product('farinha', '1'),
      ];
      expect(suggested(products), isEmpty);
      expect(suggested(products, sell(['5'])).single.$2, [('farinha', '1')]);
    });
  });

  test('escreve o pedido para mandar por mensagem, igual à web', () {
    final order = PurchaseOrder.fromJson({
      'id': '1',
      'number': 7,
      'supplier': null,
      'notes': 'Entregar de manhã.',
      'items': [
        {'productId': 'a', 'name': 'Farinha', 'unit': 'KILOGRAM', 'quantity': '5'},
        {'productId': 'b', 'name': 'Sal', 'unit': 'KILOGRAM', 'quantity': '0.5'},
      ],
      'createdAt': '2026-12-27T01:00:00.000Z',
    });
    expect(
      order.text('Doces da Ana'),
      'Pedido de compra 7 de Doces da Ana\nData: 26/12/2026\n\n- Farinha: 5 kg\n- Sal: 500 g\n\n'
      'Entregar de manhã.',
    );
  });
}
