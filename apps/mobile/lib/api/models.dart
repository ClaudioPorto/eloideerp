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

/// Valor em aberto, a pagar ou a receber.
class Title {
  Title.fromJson(Json json)
    : kind = Kind.parse(json['kind']),
      openAmount = json['openAmount'],
      description = json['description'],
      dueDate = json['dueDate'];

  final Kind kind;
  final String openAmount;
  final String description;
  final String dueDate;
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
  }) : income = result['income'],
       expense = result['expense'],
       result = result['result'],
       balance = cashFlow['total']['closing'],
       receivable = titles['receivable'],
       payable = titles['payable'],
       titles = _list(titles['titles'], Title.fromJson),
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
  final List<Title> titles;
  final List<Entry> entries;

  /// Receita bruta do ano, se o cliente tem o recurso fiscal.
  final String? revenue;
  final MeiLimit? meiLimit;
}
