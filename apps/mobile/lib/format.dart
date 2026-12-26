import 'package:intl/intl.dart';

/// Apresenta um valor da API, "1234.56", como "R$ 1.234,56", sem passar por ponto flutuante.
String formatReais(String value) {
  final negative = value.startsWith('-');
  final [whole, cents] = value.replaceFirst('-', '').split('.');
  final grouped = whole.replaceAllMapped(RegExp(r'\B(?=(\d{3})+$)'), (_) => '.');
  // Espaço sem quebra, para o valor não ficar em linha separada do símbolo.
  return '${negative ? '-' : ''}R\$\u00A0$grouped,$cents';
}

/// Soma valores da API, sem passar por ponto flutuante.
String sumAmounts(Iterable<String> amounts) =>
    fromCents(amounts.fold(BigInt.zero, (total, amount) => total + toCents(amount)));

/// "-1234.5" vira -123450. Aceita até duas casas.
BigInt toCents(String amount) {
  final [whole, ...cents] = amount.split('.');
  return BigInt.parse('$whole${(cents.firstOrNull ?? '').padRight(2, '0')}');
}

/// 123450 vira "1234.50".
String fromCents(BigInt cents) {
  final digits = '${cents.abs()}'.padLeft(3, '0');
  final whole = digits.length - 2;
  return '${cents.isNegative ? '-' : ''}${digits.substring(0, whole)}.${digits.substring(whole)}';
}

/// Lê um valor digitado, como "1.234,56" ou "R$ 50", e devolve "1234.56". Devolve `null` quando
/// não entende: "10.50" é recusado, porque o ponto separa milhares. Mesma regra da web.
String? parseReais(String typed) {
  final text = typed.replaceAll(RegExp(r'\s|R\$'), '');
  if (!RegExp(r'^-?(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$').hasMatch(text)) return null;
  return text.replaceAll('.', '').replaceFirst(',', '.');
}

/// Lê uma quantidade digitada, como "1,5", e devolve "1.5". `null` quando não entende. Mesma regra
/// da web.
String? parseQuantity(String typed) {
  final text = typed.trim();
  return RegExp(r'^\d{1,6}(,\d{1,3})?$').hasMatch(text) ? text.replaceFirst(',', '.') : null;
}

/// "1.500" vira "1,5".
String formatQuantity(String quantity) {
  final [whole, ...decimals] = quantity.split('.');
  final fraction = (decimals.firstOrNull ?? '').replaceFirst(RegExp(r'0+$'), '');
  return fraction.isEmpty ? whole : '$whole,$fraction';
}

/// Quantidade vezes preço, em centavos. Meio centavo vai para o par, como na API.
BigInt lineCents(String quantity, String unitPrice) {
  final [whole, ...decimals] = quantity.split('.');
  final thousandths = BigInt.parse('$whole${(decimals.firstOrNull ?? '').padRight(3, '0')}');
  final product = thousandths * toCents(unitPrice);
  final thousand = BigInt.from(1000);
  final half = BigInt.from(500);
  final cents = product ~/ thousand;
  final rest = product % thousand;
  return rest > half || (rest == half && cents.isOdd) ? cents + BigInt.one : cents;
}

/// Dia corrente no horário de Brasília, mesmo com o aparelho em outro fuso.
DateTime todayInBrazil([DateTime? now]) {
  // O Brasil não tem horário de verão desde 2019.
  final brasilia = (now ?? DateTime.now()).toUtc().subtract(const Duration(hours: 3));
  return DateTime(brasilia.year, brasilia.month, brasilia.day);
}

/// Dia no formato da API, AAAA-MM-DD.
String toApiDate(DateTime date) => DateFormat('yyyy-MM-dd').format(date);

String formatDay(DateTime date) => DateFormat('dd/MM/yyyy').format(date);

/// "25/12/2026, 18:10", no horário do aparelho.
String formatMoment(DateTime moment) => DateFormat('dd/MM/yyyy, HH:mm').format(moment.toLocal());

/// "2026-12-24" vira "24/12/2026".
String formatDate(String date) => date.split('-').reversed.join('/');

/// "Dezembro de 2026".
String formatMonth(DateTime date) {
  final text = DateFormat("MMMM 'de' yyyy", 'pt_BR').format(date);
  return text[0].toUpperCase() + text.substring(1);
}

/// Preço ou desconto digitado, a partir de zero. `null` quando não entende.
String? parsePrice(String typed) => switch (parseReais(typed)) {
  final value? when !value.startsWith('-') => value,
  _ => null,
};

/// Valor da API para voltar ao campo: "1234.5" vira "1234,50".
String typedAmount(String amount) => sumAmounts([amount]).replaceFirst('.', ',');
