import 'package:eloide_mobile/api/models.dart';
import 'package:eloide_mobile/forecast.dart';
import 'package:eloide_mobile/stock.dart';
import 'package:flutter_test/flutter_test.dart';

import 'products.dart';

const _json = <String, Object?>{
  'daily': '1.333334',
  'historyDays': 45,
  'isInitial': false,
  'deliveryDays': 7,
  'coverDays': 14,
  'reorderAt': '12',
  'ideal': '22',
};

Product _can({String? stock = '10', String onOrder = '0', Unit unit = Unit.unit}) =>
    product('lata', stock, onOrder: onOrder, unit: unit, forecast: Forecast.fromJson(_json));

/// Sem o espaço que não quebra.
List<String> _reasons(Product product) => [
  for (final reason in reasonsOf(product)) reason.replaceAll('\u00A0', ' '),
];

/// As mesmas contas são testadas na web.
void main() {
  test('diz quanto deve sair e faltar em 7, 15 e 30 dias', () {
    expect(outlookOf(_can()), [
      (days: 7, use: '10', missing: '0'),
      (days: 15, use: '21', missing: '11'),
      (days: 30, use: '41', missing: '31'),
    ]);
    expect(outlookOf(_can(stock: '-1', onOrder: '12'))[1].missing, '10');
    expect(outlookOf(_can(unit: Unit.kilogram)).first.use, '9.334');
    expect(outlookOf(product('lata', '1')), isEmpty);
  });

  test('diz para quantos dias o estoque dá', () {
    expect(
      [
        for (final stock in ['10', '2', '1', '0', '-3']) formatDaysLeft(_can(stock: stock)),
      ],
      ['7 dias', '1 dia', 'Menos de 1 dia', 'Acabou', 'Acabou'],
    );
    expect(formatDaysLeft(_can(stock: null)), isNull);
    expect(formatDaysLeft(product('lata', '1')), isNull);
  });

  test('explica a sugestão', () {
    expect(_reasons(_can()), [
      'Você ainda não informou o prazo do fornecedor, então a conta usa 7 dias.',
      'O ideal dá para cerca de 14 dias, com uma folga para os dias em que sai mais.',
      'O sistema avisa para repor quando chegar a 12 un.',
    ]);
    const offer = Offer(id: 'a', name: 'Atacado', deliveryDays: 0);
    final initial = {..._json, 'deliveryDays': 1, 'historyDays': 1, 'isInitial': true};
    expect(
      _reasons(
        product(
          'lata',
          '10',
          unit: Unit.unit,
          minStock: '5',
          supplier: offer,
          suppliers: [offer],
          forecast: Forecast.fromJson(initial),
        ),
      ),
      [
        'O fornecedor entrega em 1 dia.',
        'O ideal dá para cerca de 14 dias, com uma folga para os dias em que sai mais.',
        'Você escolheu ser avisado em 5 un. Pela previsão, seria em 12 un.',
        'Sugestão inicial: só há 1 dia de uso registrado. Ela melhora conforme você vende e produz.',
      ],
    );
  });
}
