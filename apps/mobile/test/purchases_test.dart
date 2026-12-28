import 'package:eloide_mobile/api/models.dart';
import 'package:eloide_mobile/purchases.dart';
import 'package:eloide_mobile/stock.dart';
import 'package:flutter_test/flutter_test.dart';

import 'products.dart';

List<(String?, List<(String, String?)>)> suggested(
  List<Product> products, [
  List<Need> demands = const [],
]) => [
  for (final (:supplier, :items) in replenish(products, demands).orders)
    (supplier?.name, [for (final item in items) (item.product.id, item.quantity)]),
];

const box = Offer(
  id: 'm',
  name: 'Mercado 1',
  package: (name: 'caixa', quantity: '12'),
  price: '72.00',
  minQuantity: '2',
  deliveryDays: 3,
);
const loose = Offer(id: 'n', name: 'Mercado 2', price: '6.50');

/// As mesmas contas são testadas na web.
void main() {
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
      expect(suggested(products, [(productId: 'bolo', quantity: '5')]).single.$2, [
        ('farinha', '1'),
      ]);
    });
  });

  group('preço ou qualidade', () {
    const first = Offer(id: '1', name: 'Posto 1', price: '6.49', quality: 5);
    const second = Offer(id: '2', name: 'Posto 2', price: '6.26', quality: 4);
    const third = Offer(id: '3', name: 'Posto 3', price: '6.19', quality: 2);
    const unknown = Offer(id: '4', name: 'Posto 4');

    test('ordena pelo que pesa mais, com quem não tem preço ou nota por último', () {
      const offers = [unknown, first, second, third];
      expect(rankOffers(offers, Focus.price), [third, second, first, unknown]);
      expect(rankOffers(offers, Focus.quality), [first, second, third, unknown]);
      expect(bestOffer([unknown], Focus.price), isNull);
      expect(winner([first, unknown], Focus.quality), isNull);
    });

    test('desempata pelo outro critério', () {
      const better = Offer(id: '5', name: 'Posto 5', price: '6.19', quality: 3);
      expect(bestOffer([third, better], Focus.price), better);
      const cheaper = Offer(id: '6', name: 'Posto 6', price: '6.40', quality: 5);
      expect(bestOffer([first, cheaper], Focus.quality), cheaper);
    });

    test('diz quanto custa a mais por unidade', () {
      expect(extraPrice(first, third), '0.30');
      expect(extraPrice(third, first), isNull);
      expect(extraPrice(loose, box), '0.50');
    });

    test('manda cada item para o melhor entre os ativos', () {
      final products = [
        product(
          'gasolina',
          '-5',
          supplier: second,
          suppliers: [first, second, third],
          unit: Unit.liter,
        ),
        product(
          'sal',
          '-1',
          supplier: const Option(id: 'z', name: 'Zeta'),
        ),
      ];
      List<String?> sellers(Focus? focus, [Set<String>? active]) => [
        for (final order in replenish(products, const [], focus, active).orders)
          order.supplier?.name,
      ];
      expect(sellers(null), ['Posto 2', 'Zeta']);
      expect(sellers(Focus.price), ['Posto 3', 'Zeta']);
      expect(sellers(Focus.quality), ['Posto 1', 'Zeta']);
      expect(sellers(Focus.price, {'1', '2'}), ['Posto 2', 'Zeta']);
    });
  });

  group('reposição pela previsão', () {
    Forecast forecast(String reorderAt, String ideal) => Forecast(
      daily: '1',
      historyDays: 60,
      isInitial: false,
      deliveryDays: 3,
      coverDays: 10,
      reorderAt: reorderAt,
      ideal: ideal,
    );
    List<(String, String?)> made(List<Product> products, [List<Need> demands = const []]) => [
      for (final (:product, :quantity) in replenish(products, demands).productions)
        (product.id, quantity),
    ];

    test('repõe até o ideal; o valor escolhido muda quando, não quanto a mais', () {
      Iterable<Object> of(String stock, [String? minStock]) =>
          suggested([product('farinha', stock, minStock: minStock, forecast: forecast('6', '20'))])
              .expand((order) => order.$2);
      expect(of('7'), isEmpty);
      expect(of('6'), [('farinha', '14')]);
      expect(of('6', '2'), isEmpty);
      expect(of('2', '2'), [('farinha', '14')]);
      expect(of('0', '0'), [('farinha', '14')]);
    });

    test('sugere produzir, e a produção entra no que comprar', () {
      final products = [
        product('farinha', '5', forecast: forecast('2', '8')),
        product(
          'bolo',
          '1',
          unit: Unit.unit,
          forecast: forecast('2', '10'),
          makes: '1',
          recipe: {'farinha': '0.5', 'recheio': '0.2'},
        ),
        product('recheio', '1', makes: '1', recipe: {'leite': '2'}),
        product('leite', '1'),
      ];
      // Bolo: 9. Recheio: usa 1,8 e tem 1, então 0,8. Leite: usa 1,6 e tem 1.
      expect(made(products), [('bolo', '9'), ('recheio', '0.8')]);
      // Sobra 0,5 kg de farinha, que volta a 8.
      expect(suggested(products).single.$2, [('farinha', '7.5'), ('leite', '0.6')]);
    });

    test('o que é feito na hora só gasta os insumos', () {
      final products = [
        product(
          'festa',
          null,
          type: ProductKind.service,
          unit: Unit.unit,
          makes: '1',
          recipe: {'bolo': '1'},
        ),
        product('bolo', '0', makes: '1', recipe: {'farinha': '1'}),
        product('farinha', '1'),
      ];
      const demands = [(productId: 'festa', quantity: '1.5')];
      expect(made(products), isEmpty);
      expect(made(products, demands), [('bolo', '1.5')]);
      expect(suggested(products, demands).single.$2, [('farinha', '0.5')]);
    });

    test('sem saber quanto costuma ter, a pessoa decide', () {
      final cake = product('bolo', '0', minStock: '0', makes: '1', recipe: {'farinha': '1'});
      expect(made([cake]), [('bolo', null)]);
    });
  });

  test('escreve o pedido para mandar por mensagem, igual à web', () {
    final order = PurchaseOrder.fromJson({
      'id': '1',
      'number': 7,
      'supplier': null,
      'notes': 'Entregar de manhã.',
      'items': [
        {
          'productId': 'a',
          'name': 'Farinha',
          'unit': 'KILOGRAM',
          'quantity': '50',
          'package': {'name': 'saco', 'quantity': '25'},
          'price': '90.00',
        },
        {'productId': 'b', 'name': 'Sal', 'unit': 'KILOGRAM', 'quantity': '0.5'},
      ],
      'createdAt': '2026-12-27T01:00:00.000Z',
    });
    expect(
      order.text('Doces da Ana'),
      'Pedido de compra 7 de Doces da Ana\nData: 26/12/2026\n\n- Farinha: 2 × saco (25 kg cada)\n- Sal: 0,5 kg\n\n'
      'Entregar de manhã.',
    );
  });

  group('embalagem do fornecedor', () {
    final caixa = box.package!;

    test('sobe até fechar as embalagens e o mínimo', () {
      expect(toBuy('25', Unit.unit, box), '36');
      expect(toBuy('5', Unit.unit, box), '24');
      expect(toBuy('5', Unit.unit, loose), '5');
      expect(toBuy('5', Unit.unit, const Offer(id: 'n', name: 'N', minQuantity: '10')), '10');
      expect(toBuy('1.2', Unit.kilogram, null), '1.2');
      expect(isBelowMinimum('12', box), isTrue);
      expect(isBelowMinimum('24', box), isFalse);
    });

    test('sugere na embalagem do fornecedor principal', () {
      final [order] = replenish([
        product(
          'lata',
          '1',
          unit: Unit.unit,
          minStock: '15',
          supplier: box,
          suppliers: [box, loose],
        ),
      ]).orders;
      expect(order.items.single.quantity, '36');
      expect(order.items.single.offer, box);
      expect(suggestedTotal(order.items), '216.00');
    });

    test('mostra e lê em caixas', () {
      String shown(String quantity, Package? pack) =>
          formatOrdered(quantity, Unit.unit, pack).replaceAll('\u00A0', ' ');
      expect(shown('24', caixa), '2 × caixa (12 un cada)');
      expect(shown('12', caixa), '1 × caixa (12 un)');
      expect(shown('24', null), '24 un');
      expect(toOrdered('24', Unit.unit, caixa), (number: '2', measure: 'caixa (12\u00A0un)'));
      expect(toOrdered('13', Unit.unit, caixa), (number: '13', measure: 'un'));
      expect(isWholePackages('13', caixa), isFalse);
      expect(formatMinimum(box, Unit.unit), '2 × caixa');
    });

    test('soma o pedido e compara os preços por unidade', () {
      OrderLine line(String quantity, Offer offer) =>
          (productId: 'lata', quantity: quantity, package: offer.package, price: offer.price);
      final lines = [line('24', box), line('3', loose)];
      expect(linesTotal(lines), '163.50');
      expect(linesTotal([...lines, line('1', const Offer(id: 'x', name: 'X'))]), isNull);
      expect(withFreight('163.50', '15'), '178.50');
      expect(missingToMinimum('163.50', '163.51'), '0.01');
      expect(missingToMinimum('163.50', '163.5'), isNull);
      expect(missingToMinimum('163.50', null), isNull);
      expect(unitPrice(box), '6.00');
      expect(winner([loose, box], Focus.price), box);
      expect(winner([box], Focus.price), isNull);
    });
  });
}
