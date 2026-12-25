import '../format.dart';

typedef Json = Map<String, dynamic>;

List<T> _list<T>(Object? items, T Function(Json) read) =>
    (items! as List).cast<Json>().map(read).toList();

/// Receita ou despesa. `code` é o valor usado pela API.
enum Kind {
  income('INCOME', 'Receita'),
  expense('EXPENSE', 'Despesa');

  const Kind(this.code, this.label);

  final String code;
  final String label;

  static Kind parse(Object? code) => values.firstWhere((kind) => kind.code == code);
}

/// Conta financeira ou categoria ativa. `kind` só existe nas categorias.
class Option {
  const Option({required this.id, required this.name, this.kind});

  final String id;
  final String name;
  final Kind? kind;

  /// Lê a lista da API, sem os itens arquivados.
  static List<Option> accounts(Object? json) => _active(json, (_) => null);
  static List<Option> categories(Object? json) => _active(json, (item) => Kind.parse(item['kind']));

  static List<Option> contacts(Object? json) => _active(json, (_) => null);

  static List<Option> _active(Object? json, Kind? Function(Json) kind) =>
      _list(json, (item) => item)
          .where((item) => item['archived'] != true)
          .map((item) => Option(id: item['id'], name: item['name'], kind: kind(item)))
          .toList();
}

/// Lançamento, no resumo do mês.
class Entry {
  Entry.fromJson(Json json)
    : kind = Kind.parse(json['kind']),
      amount = json['amount'],
      description = json['description'],
      paymentDate = json['paymentDate'],
      reversed = json['reversal'] != null;

  final Kind kind;
  final String amount;
  final String description;
  final String paymentDate;
  final bool reversed;
}

/// Quantos dias à frente o resumo avisa de um vencimento, e por quantos dias lembra uma obrigação
/// vencida e sem registro. Iguais aos do painel da web.
const dueSoonDays = 7;
const _pastDueDays = 30;

String _shift(DateTime date, int days) =>
    toApiDate(DateTime(date.year, date.month, date.day + days));

/// Valor em aberto, a pagar ou a receber.
class OpenTitle {
  OpenTitle.fromJson(Json json)
    : id = json['id'],
      kind = Kind.parse(json['kind']),
      category = json['category']['name'],
      contact = json['contact']?['name'],
      amount = json['amount'],
      openAmount = json['openAmount'],
      description = json['description'],
      dueDate = json['dueDate'];

  final String id;
  final Kind kind;

  /// Nome da categoria.
  final String category;

  /// Nome do cliente ou fornecedor, se informado.
  final String? contact;
  final String amount;

  /// O que falta, depois dos pagamentos parciais.
  final String openAmount;
  final String description;
  final String dueDate;

  /// Se já venceu ou vence em breve.
  bool isDue(DateTime today) => dueDate.compareTo(_shift(today, dueSoonDays)) <= 0;
}

/// `pastDue` só diz que o prazo passou sem registro: pode ter sido cumprida fora do sistema.
enum ObligationStatus {
  done('DONE'),
  pending('PENDING'),
  pastDue('PAST_DUE');

  const ObligationStatus(this.code);

  final String code;

  static ObligationStatus parse(Object? code) => values.firstWhere((status) => status.code == code);
}

/// Obrigação do MEI: a guia de um mês (DAS) ou a declaração de um ano (DASN-Simei).
class Obligation {
  Obligation.fromJson(Json json)
    : code = json['obligation'],
      period = json['period'],
      dueDate = json['dueDate'],
      doneOn = json['doneOn'],
      status = ObligationStatus.parse(json['status']);

  static List<Obligation> list(Object? json) => _list(json, Obligation.fromJson);

  final String code;

  /// Primeiro dia do mês ou do ano a que se refere.
  final String period;
  final String dueDate;
  final String? doneOn;
  final ObligationStatus status;

  bool get isPayment => code == 'DAS';

  String get name => isPayment
      ? 'DAS de ${formatMonth(DateTime.parse(period)).toLowerCase()}'
      : 'Declaração anual de ${period.substring(0, 4)}';

  /// Se o resumo deve lembrar: está por volta do vencimento e sem registro.
  bool isDue(DateTime today) => status != ObligationStatus.done && isNear(today);

  /// Se venceu há pouco ou vence em breve.
  bool isNear(DateTime today) =>
      dueDate.compareTo(_shift(today, -_pastDueDays)) >= 0 &&
      dueDate.compareTo(_shift(today, dueSoonDays)) <= 0;

  /// Anos de vencimento a consultar para não perder um lembrete na virada do ano.
  static Set<int> yearsToLoad(DateTime today) => {
    for (final days in [-_pastDueDays, 0, dueSoonDays])
      DateTime(today.year, today.month, today.day + days).year,
  };
}

/// Quanto do limite do MEI foi usado no ano.
class MeiLimit {
  MeiLimit.fromJson(Json json)
    : amount = json['amount'],
      usedPercent = json['usedPercent'],
      remaining = json['remaining'],
      exceeded = (json['status'] as String).startsWith('EXCEEDED');

  final String amount;
  final String usedPercent;

  /// Negativo depois do limite.
  final String remaining;
  final bool exceeded;
}

/// Os números do mês, como no painel da web.
class Summary {
  Summary.fromJson({
    required Json result,
    required Json cashFlow,
    required Json titles,
    required Json entries,
    Json? revenue,
    this.obligations,
  }) : income = result['income'],
       expense = result['expense'],
       result = result['result'],
       balance = cashFlow['total']['closing'],
       receivable = titles['receivable'],
       payable = titles['payable'],
       titles = _list(titles['titles'], OpenTitle.fromJson),
       entries = _list(entries['entries'], Entry.fromJson).where((item) => !item.reversed).toList(),
       revenue = revenue?['total'],
       meiLimit = switch (revenue?['meiLimit']) {
         final Json limit => MeiLimit.fromJson(limit),
         _ => null,
       };

  final String income;
  final String expense;
  final String result;
  final String balance;
  final String receivable;
  final String payable;
  final List<OpenTitle> titles;
  final List<Entry> entries;

  /// Receita bruta do ano, se o cliente tem o recurso fiscal.
  final String? revenue;
  final MeiLimit? meiLimit;

  /// As que vencem neste ano e as que estão por volta do vencimento. `null` sem o recurso fiscal.
  final List<Obligation>? obligations;
}
