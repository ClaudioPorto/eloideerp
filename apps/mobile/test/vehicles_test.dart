import 'package:eloide_mobile/vehicles.dart';
import 'package:flutter_test/flutter_test.dart';

/// Os casos são os mesmos da web, em `vehicles.spec.ts`.
void main() {
  test('mostra o custo por km sem esconder os décimos de centavo', () {
    expect(['0.008', '0.0324', '2.5', '-0.172', '1234.56789'].map(formatUnitCost), [
      'R\$\u00A00,008',
      'R\$\u00A00,0324',
      'R\$\u00A02,50',
      '-R\$\u00A00,172',
      'R\$\u00A01.234,5679',
    ]);
  });

  test('lê o km do painel', () {
    expect(['52300', ' 52.300 ', '0'].map(parseKm), [52300, 52300, 0]);
    expect(['', '52,3', '5.23', '-1', '99999999'].map(parseKm), everyElement(isNull));
  });

  test('põe o traço só na placa antiga', () {
    expect(['ABC1234', 'ABC1D23'].map(formatPlate), ['ABC-1234', 'ABC1D23']);
  });
}
