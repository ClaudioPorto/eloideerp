import 'api/models.dart';
import 'purchases.dart';
import 'stock.dart';

/// As visões da previsão, em dias.
const forecastDays = [7, 15, 30];

/// O que se conta aparece inteiro, sempre para cima.
String _roundUp(BigInt parts, Unit unit) => toBuy(fromParts(parts), unit, null);

/// Quanto deve sair em um prazo e quanto falta, com o que tem e o que está a caminho.
typedef Outlook = ({int days, String use, String missing});

/// As mesmas contas da web (`forecast.ts`). Vazio sem previsão.
List<Outlook> outlookOf(Product product) {
  final Product(:forecast, :unit) = product;
  if (forecast == null) return const [];
  final has = toParts(product.stock ?? '0') + toParts(product.onOrder);
  return [
    for (final days in forecastDays)
      if (toParts(forecast.daily) * BigInt.from(days) case final use)
        (
          days: days,
          use: _roundUp(use, unit),
          missing: use > has ? _roundUp(use - has, unit) : '0',
        ),
  ];
}

/// Para quanto tempo o estoque dá, sem o que está a caminho. `null` se não há como saber.
String? formatDaysLeft(Product product) {
  final Product(:forecast, :stock) = product;
  if (forecast == null || stock == null) return null;
  final parts = toParts(stock);
  if (parts <= BigInt.zero) return 'Acabou';
  final days = (parts ~/ toParts(forecast.daily)).toInt();
  return days == 0 ? 'Menos de 1 dia' : _formatDays(days);
}

String _formatDays(int days) => days == 1 ? '1 dia' : '$days dias';

/// Por que o sistema sugere esses valores, em frases curtas.
List<String> reasonsOf(Product product) {
  final Product(:forecast, :unit, :minStock) = product;
  if (forecast == null) return const [];
  final Forecast(:deliveryDays, :reorderAt) = forecast;
  final informed = offerOf(product, product.supplier?.id)?.deliveryDays;
  return [
    if (product.recipe != null)
      'Você faz este item, então a conta é para repor de um dia para o outro.'
    else if (informed == null)
      'Você ainda não informou o prazo do fornecedor, então a conta usa ${_formatDays(deliveryDays)}.'
    else
      'O fornecedor entrega em ${_formatDays(deliveryDays)}.',
    'O ideal dá para cerca de ${_formatDays(forecast.coverDays)}, com uma folga para os dias em que '
        'sai mais.',
    if (minStock == null)
      'O sistema avisa para repor quando chegar a ${formatStock(reorderAt, unit)}.'
    else
      'Você escolheu ser avisado em ${formatStock(minStock, unit)}. Pela previsão, seria em '
          '${formatStock(reorderAt, unit)}.',
    if (forecast.isInitial)
      'Sugestão inicial: só há ${_formatDays(forecast.historyDays)} de uso registrado. Ela melhora '
          'conforme você vende e produz.',
  ];
}
