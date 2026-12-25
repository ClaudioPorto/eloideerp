import 'package:intl/intl.dart';

/// Apresenta um valor da API, "1234.56", como "R$ 1.234,56", sem passar por ponto flutuante.
String formatReais(String value) {
  final negative = value.startsWith('-');
  final [whole, cents] = value.replaceFirst('-', '').split('.');
  final grouped = whole.replaceAllMapped(RegExp(r'\B(?=(\d{3})+$)'), (_) => '.');
  // Espaço sem quebra, para o valor não ficar em linha separada do símbolo.
  return '${negative ? '-' : ''}R\$\u00A0$grouped,$cents';
}

/// Soma valores da API, sem passar por ponto flutuante. Só para valores a partir de zero.
String sumAmounts(Iterable<String> amounts) {
  final cents = amounts.fold(
    BigInt.zero,
    (total, amount) => total + BigInt.parse(amount.replaceFirst('.', '')),
  );
  final digits = '$cents'.padLeft(3, '0');
  final whole = digits.length - 2;
  return '${digits.substring(0, whole)}.${digits.substring(whole)}';
}

/// Lê um valor digitado, como "1.234,56" ou "R$ 50", e devolve "1234.56". Devolve `null` quando
/// não entende: "10.50" é recusado, porque o ponto separa milhares. Mesma regra da web.
String? parseReais(String typed) {
  final text = typed.replaceAll(RegExp(r'\s|R\$'), '');
  if (!RegExp(r'^-?(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$').hasMatch(text)) return null;
  return text.replaceAll('.', '').replaceFirst(',', '.');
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

/// "2026-12-24" vira "24/12/2026".
String formatDate(String date) => date.split('-').reversed.join('/');

/// "Dezembro de 2026".
String formatMonth(DateTime date) {
  final text = DateFormat("MMMM 'de' yyyy", 'pt_BR').format(date);
  return text[0].toUpperCase() + text.substring(1);
}
