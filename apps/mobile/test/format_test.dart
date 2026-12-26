import 'package:eloide_mobile/format.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';

void main() {
  test('calcula a linha do orçamento como a API', () {
    // As mesmas contas são testadas em `quote.spec.ts`.
    for (final (quantity, unitPrice, total) in [
      ('1,5', '45.90', '68.85'),
      ('3', '10', '30.00'),
      ('0,5', '0.01', '0.00'),
      ('0,5', '0.03', '0.02'),
      ('1,333', '10', '13.33'),
    ]) {
      expect(fromCents(lineCents(parseQuantity(quantity)!, unitPrice)), total);
    }
    for (final typed in ['', '1.5', '1,2345', '-1']) {
      expect(parseQuantity(typed), isNull);
    }
    expect(formatQuantity('1.500'), '1,5');
    expect(formatQuantity('100'), '100');
  });

  test('apresenta valores em reais sem perder precisão', () {
    String plain(String value) => formatReais(value).replaceAll('\u00A0', ' ');
    expect(plain('0.00'), 'R\$ 0,00');
    expect(plain('999.90'), 'R\$ 999,90');
    expect(plain('-1234.56'), '-R\$ 1.234,56');
    expect(plain('9999999999999.99'), 'R\$ 9.999.999.999.999,99');
  });

  test('lê valores como a web', () {
    expect(parseReais('1.234,56'), '1234.56');
    expect(parseReais('R\$ 50'), '50');
    expect(parseReais('99,9'), '99.9');
    for (final typed in ['', 'abc', '10.50', '1,234.56', '1,234']) {
      expect(parseReais(typed), isNull, reason: typed);
    }
  });

  test('o dia é o de Brasília', () {
    expect(todayInBrazil(DateTime.utc(2027, 1, 1, 2, 59)), DateTime(2026, 12, 31));
    expect(todayInBrazil(DateTime.utc(2027, 1, 1, 3)), DateTime(2027));
  });

  test('apresenta datas em português', () async {
    await initializeDateFormatting('pt_BR');
    expect(formatMonth(DateTime(2027, 3)), 'Março de 2027');
    expect(formatDate('2026-12-24'), '24/12/2026');
    expect(toApiDate(DateTime(2026, 2, 3)), '2026-02-03');
  });

  test('soma valores sem perder centavos', () {
    expect(sumAmounts(['0.10', '0.20']), '0.30');
    expect(sumAmounts(['99999999999999.99', '0.01']), '100000000000000.00');
    expect(sumAmounts([]), '0.00');
  });
}
