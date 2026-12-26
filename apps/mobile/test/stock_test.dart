import 'package:eloide_mobile/api/models.dart';
import 'package:eloide_mobile/stock.dart';
import 'package:flutter_test/flutter_test.dart';

import 'products.dart';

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

  test('um serviço não se arredonda, e a ficha dele baixa os insumos', () {
    Product service(String id, Map<String, String> recipe) =>
        product(id, null, makes: '1', recipe: recipe, unit: Unit.unit, type: ProductKind.service);
    final products = [
      service('festa', {'montagem': '0.5', 'bolo': '2'}),
      service('montagem', {'fita': '1'}),
      product('bolo', '10'),
      product('fita', '10'),
    ];
    expect(
      {
        for (final need in consume(products, [(productId: 'festa', quantity: '1.5')]))
          need.productId: need.quantity,
      },
      {'fita': '0.75', 'bolo': '3'},
    );
  });

  test('converte só dentro da mesma grandeza', () {
    List<String> labels(Unit unit) => [
      for (final (:label, times: _, by: _) in measuresOf(unit)) label,
    ];
    expect(labels(Unit.ton), ['t', 'kg', 'g']);
    expect(labels(Unit.kilometer), ['km', 'm']);
    expect(labels(Unit.box), ['cx']);
    expect(labels(Unit.day), ['diária']);
    expect(parseMeasured('2', measuresOf(Unit.gram), 'kg'), '2000');
    expect(parseMeasured('750', measuresOf(Unit.kilometer), 'm'), '0.75');
    expect(parseMeasured('30', measuresOf(Unit.hour), 'min'), '0.5');
    // Uma escala que não é decimal se arredonda.
    expect(parseMeasured('10', measuresOf(Unit.hour), 'min'), '0.167');
    expect(parseMeasured('5', measuresOf(Unit.dozen), 'un', decimals: 6), '0.416667');
    final grams = product('leite', null, unit: Unit.gram, literWeight: '1.03');
    expect(parseMeasured('100', recipeMeasures(grams), 'ml', decimals: 6), '103');
  });

  test('mostra cada unidade do jeito que se fala', () {
    expect(formatStock('1', Unit.day), '1\u00A0diária');
    expect(formatStock('1.5', Unit.day), '1,5\u00A0diária');
    expect(formatStock('10', Unit.month), '10\u00A0meses');
    expect(formatStock('0.5', Unit.hundred), '0,5\u00A0cento');
    expect(formatStock('12.5', Unit.kilometer), '12,5\u00A0km');
    String recipe(String quantity, Unit unit) =>
        formatRecipe(quantity, product('item', null, unit: unit));
    expect(recipe('0.416667', Unit.dozen), '5\u00A0un');
    expect(recipe('0.166667', Unit.hour), '10\u00A0min');
    expect(recipe('0.5', Unit.kilometer), '0,5\u00A0km');
    expect(recipe('0.01234', Unit.squareMeter), '123,4\u00A0cm²');
    expect(toMeasured('2', Unit.pair), (number: '2', measure: 'par'));
  });

  test('o que se conta sai inteiro, menos a dúzia, o cento e o milheiro', () {
    String used(Unit unit) => consume(
      [product('item', '10', unit: unit)],
      [(productId: 'item', quantity: '1.5')],
    ).single.quantity;
    expect([Unit.pair, Unit.box, Unit.dozen, Unit.hour].map(used), ['2', '2', '1.5', '1.5']);
  });

  test('o ingrediente guardado por uma versão anterior vira um produto que não é vendido', () {
    final old = {'id': 'd1', 'name': 'Farinha', 'kind': 'INGREDIENT'};
    final flour = Product.fromJson(old);
    expect((flour.type, flour.forSale), (ProductKind.product, false));
    expect(Product.fromJson({...old, 'kind': 'SERVICE'}).forSale, isTrue);
  });

  test('o que conta em unidades sai inteiro, pelo total', () {
    // Cada pudim leva meia lata; cada musse, um terço; cada torta, dois terços.
    final products = [
      product('pudim', null, makes: '1', recipe: {'lata': '0.5'}),
      product('musse', null, makes: '1', recipe: {'lata': '0.333333'}),
      product('torta', null, makes: '1', recipe: {'lata': '0.666667'}),
      product('lata', '12', unit: Unit.unit),
    ];
    String cans(List<Need> demands) => consume(products, demands).single.quantity;
    expect(cans([(productId: 'pudim', quantity: '1')]), '1');
    expect(cans([(productId: 'pudim', quantity: '2')]), '1');
    expect(cans([(productId: 'pudim', quantity: '3')]), '2');
    expect(cans([(productId: 'pudim', quantity: '1'), (productId: 'musse', quantity: '1')]), '1');
    // Um arredondamento da receita não abre outra unidade.
    expect(cans([(productId: 'musse', quantity: '3')]), '1');
    expect(cans([(productId: 'torta', quantity: '3')]), '2');
  });

  test('com a lata de 300 ml, a receita é digitada em ml', () {
    final can = product('lata', '1', unit: Unit.unit, content: (quantity: '0.3', unit: Unit.liter));
    final measures = recipeMeasures(can);
    expect(measures.map((measure) => measure.label), ['un', 'ml', 'L']);
    expect(parseMeasured('150', measures, 'ml', decimals: 6), '0.5');
    expect(parseMeasured('100', measures, 'ml', decimals: 6), '0.333333');
    expect(formatRecipe('0.333333', can), '100\u00A0ml');
    expect(formatRecipe('2', can), '2\u00A0un');
    expect(toRecipeMeasured('0.5', can), (number: '150', measure: 'ml'));
  });

  test('no que é contado em quilos, ml vira quilo pelo peso do litro', () {
    final milk = product('leite', '1');
    expect(parseMeasured('150', recipeMeasures(milk), 'ml', decimals: 6), '0.15');
    expect(parseLiterWeight('300', '395'), '1.317');
    expect(parseLiterWeight('300', ''), isNull);
    final heavy = product('leite', '1', literWeight: '1.317');
    expect(parseMeasured('150', recipeMeasures(heavy), 'ml', decimals: 6), '0.19755');
    // Uma caixa com 12 de 300 ml ou, com o peso, 12 de 395 g.
    expect(packageSize('12', (number: '300', measure: 'ml'), milk), '3.6');
    expect(packageSize('12', (number: '395', measure: 'g'), milk), '4.74');
    final can = product('lata', '1', unit: Unit.unit);
    expect(packageSize('12', null, can), '12');
    expect(packageSize('0', null, can), isNull);
    // A caixa de 1,5 litro não é uma e meia de 1 litro.
    expect(packageSize('1,5', null, can), isNull);
  });

  test('o que é cadastrado em litro continua em litro, com três casas', () {
    final fuel = product('gasolina', '10', unit: Unit.liter);
    expect(parseMeasured('45,123', entryMeasures(fuel), 'L'), '45.123');
    expect(parseMeasured('45,1234', entryMeasures(fuel), 'L'), isNull);
    expect(packageSize('4', (number: '5', measure: 'L'), fuel), '20');
    expect(packageSize('12', (number: '900', measure: 'ml'), fuel), '10.8');
  });

  test('o que chega pode ser contado em caixas', () {
    final can = product(
      'lata',
      '0',
      unit: Unit.unit,
      suppliers: [
        const Offer(id: 'm', name: 'Mercado 1', package: (name: 'caixa', quantity: '12')),
        const Offer(id: 'n', name: 'Mercado 2'),
      ],
    );
    final measures = entryMeasures(can);
    expect(measures.map((measure) => measure.label), ['un', 'caixa (12\u00A0un)']);
    expect(parseMeasured('2', measures, 'caixa (12\u00A0un)'), '24');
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
    expect(shown('0.25', Unit.kilogram), '0,25 kg');
    expect(shown('45.123', Unit.liter), '45,123 L');
    expect(shown('0.0004', Unit.kilogram), '0,4 g');
    expect(shown('-0.25', Unit.liter), '-0,25 L');
    expect(shown('0.001667', Unit.kilogram), '0,002 kg');
    expect(shown('0', Unit.kilogram), '0 kg');
    expect(shown('1200', Unit.unit), '1.200 un');
    expect(shown('0.5', Unit.unit), '0,5 un');
    expect(toMeasured('0.25', Unit.kilogram), (number: '0,25', measure: 'kg'));
    expect(toSmallMeasured('0.25', Unit.kilogram), (number: '250', measure: 'g'));
    expect(toMeasured('1200', Unit.unit), (number: '1200', measure: 'un'));
  });

  test('lê a quantidade na medida escolhida', () {
    expect(parseMeasured('250', measuresOf(Unit.kilogram), 'g'), '0.25');
    expect(parseMeasured('1,5', measuresOf(Unit.kilogram), 'kg'), '1.5');
    expect(parseMeasured('1,5', measuresOf(Unit.meter), 'cm'), '0.015');
    expect(parseMeasured('0', measuresOf(Unit.unit), 'un'), '0');
    // Menos de um grama não cabe nas três casas.
    expect(parseMeasured('0,5', measuresOf(Unit.kilogram), 'g'), isNull);
    expect(parseMeasured('1.5', measuresOf(Unit.kilogram), 'kg'), isNull);
  });

  test('avisa quando está acabando, acabou ou falta', () {
    String? alert(String? stock, {String? minStock, String? makes, bool archived = false}) =>
        stockAlert(product('farinha', stock, minStock: minStock, makes: makes, archived: archived))
            ?.replaceAll('\u00A0', ' ');
    expect(alert('1'), isNull);
    expect(alert(null, minStock: '2'), isNull);
    expect(alert('1', minStock: '1'), 'Está acabando: 1 kg');
    expect(alert('0'), 'Acabou');
    expect(alert('-0.5'), 'Falta: 0,5 kg');
    expect(alert('-1', archived: true), isNull);
    // Feito na hora: zerado é o normal.
    expect(alert('0', makes: '1'), isNull);
    expect(alert('0', makes: '1', minStock: '1'), 'Acabou');
  });
}
