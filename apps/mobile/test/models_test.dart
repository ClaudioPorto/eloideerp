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
}
