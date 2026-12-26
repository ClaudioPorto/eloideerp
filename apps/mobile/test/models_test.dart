import 'package:eloide_mobile/api/models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('na virada do ano, consulta os dois anos das obrigações', () {
    expect(Obligation.yearsToLoad(DateTime(2027, 1, 10)), {2026, 2027});
    expect(Obligation.yearsToLoad(DateTime(2027, 6, 10)), {2027});
    expect(Obligation.yearsToLoad(DateTime(2027, 12, 28)), {2027, 2028});
  });

  test('lembra a obrigação de sete dias antes até trinta dias depois', () {
    bool due(DateTime today, [String status = 'PENDING']) => Obligation.fromJson({
      'obligation': 'DAS',
      'period': '2026-12-01',
      'dueDate': '2027-01-20',
      'doneOn': null,
      'status': status,
    }).isDue(today);
    expect(due(DateTime(2027, 1, 12)), isFalse);
    expect(due(DateTime(2027, 1, 13)), isTrue);
    expect(due(DateTime(2027, 2, 19), 'PAST_DUE'), isTrue);
    expect(due(DateTime(2027, 2, 20), 'PAST_DUE'), isFalse);
    expect(due(DateTime(2027, 1, 20), 'DONE'), isFalse);
  });

  test('calcula a fatura da compra como a web', () {
    // As mesmas datas são testadas em `invoices.spec.ts`.
    for (final (purchase, closingDay, dueDay, expected) in [
      ('2026-12-24', 25, 5, '2027-01-05'),
      ('2026-12-25', 25, 5, '2027-02-05'),
      ('2026-12-02', 3, 10, '2026-12-10'),
      ('2026-12-03', 3, 10, '2027-01-10'),
      ('2027-02-27', 31, 10, '2027-03-10'),
      ('2027-02-28', 31, 10, '2027-04-10'),
      ('2027-01-20', 20, 31, '2027-02-28'),
    ]) {
      final card = CreditCard.fromJson({
        'id': 'k',
        'name': 'Azul',
        'closingDay': closingDay,
        'dueDay': dueDay,
      });
      expect(card.invoiceFor(DateTime.parse(purchase)), expected, reason: purchase);
    }
    final card = CreditCard.fromJson({'id': 'k', 'name': 'Azul', 'closingDay': 20, 'dueDay': 31});
    expect(card.invoicesAround(DateTime(2027, 1, 20)), ['2027-01-31', '2027-02-28', '2027-03-31']);
  });

  test('ingrediente não aparece entre o que se vende', () {
    final products = Product.list([
      {'id': '1', 'name': 'Farinha', 'kind': 'INGREDIENT', 'price': null, 'archived': false},
      {'id': '2', 'name': 'Bolo', 'kind': 'PRODUCT', 'price': '45.90', 'archived': false},
    ]);
    expect(products.map((product) => product.name), ['Bolo']);
  });
}
