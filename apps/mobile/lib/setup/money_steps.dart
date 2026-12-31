import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../format.dart';
import '../widgets/cards.dart';
import '../widgets/form.dart';
import 'setup.dart';
import 'step_form.dart';

/// Dinheiro em mãos, bancos e cartão.
class MoneyStep extends StatefulWidget {
  const MoneyStep({super.key, required this.scope});

  final StepScope scope;

  @override
  State<MoneyStep> createState() => _MoneyStepState();
}

class _MoneyStepState extends State<MoneyStep> with StepRows {
  static const _cash = 'caixa';
  static const _card = 'cartao';

  late DateTime _openingDate = widget.scope.today;
  final _kinds = <String, String>{};

  SetupData get _data => widget.scope.data;
  bool get _showCash => !_data.hasCash && isPending(_cash);
  bool get _showCard => _data.cards.isEmpty && isPending(_card);

  /// Quem ainda não tem um banco já vê uma linha para ele.
  late final int _firstBanks = _data.hasBank ? 0 : 1;
  List<String> get _banks => extraRows('banco', _firstBanks);

  Future<void> _submit() async {
    final store = widget.scope.store;
    final rows = <FilledRow>[];
    for (final key in [if (_showCash) _cash, ..._banks]) {
      final isCash = key == _cash;
      final typed = fields.text('balance-$key');
      final name = fields.text('name-$key');
      // Um campo só preenchido mostra que a pessoa quer cadastrar.
      if (typed.isEmpty && (isCash || name.isEmpty)) continue;
      if (name.isEmpty) problem('Informe o nome do banco que tem saldo e está sem nome.');
      final balance =
          parseReais(typed) ??
          problem('$name: informe quanto tem hoje em reais, como 1.234,56 ou 0.');
      rows.add((
        key: key,
        name: name,
        send: (id) => store.createAccount({
          ...{'id': id, 'name': name, 'openingBalance': balance},
          'kind': isCash ? 'CASH' : _kinds[key] ?? 'CHECKING',
          'openingDate': toApiDate(_openingDate),
        }),
      ));
    }
    if (rows.isEmpty && _data.accounts.isEmpty) {
      problem('Preencha o dinheiro em mãos ou um banco. Se não há nada hoje, informe 0.');
    }
    final card = [
      for (final field in ['name-$_card', 'closingDay', 'dueDay']) fields.text(field),
    ];
    if (_showCard && card.any((text) => text.isNotEmpty)) {
      final [name, typedClosing, typedDue] = card;
      final (closing, due) = (_day(typedClosing), _day(typedDue));
      if (name.isEmpty || closing == null || due == null) {
        problem('Complete o nome, o fechamento e o vencimento do cartão. Os dias vão de 1 a 31.');
      }
      rows.add((
        key: _card,
        name: name,
        send: (id) =>
            store.createCard({'id': id, 'name': name, 'closingDay': closing, 'dueDay': due}),
      ));
    }
    await saveRows(widget.scope, rows);
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 16,
    children: [
      if (_data.accounts.isNotEmpty || _data.cards.isNotEmpty)
        DoneList([..._data.accounts, ..._data.cards], onRemove: widget.scope.onRemove),
      StepForm(
        scope: widget.scope,
        onSubmit: _submit,
        children: [
          DateField(
            label: 'Saldos de que dia?',
            value: _openingDate,
            last: widget.scope.today,
            onChanged: (date) => setState(() => _openingDate = date),
          ),
          const Text(
            'Vale o que havia no começo deste dia. O sistema conta as entradas e saídas a partir '
            'dele, e a data não pode ser mudada depois.',
            style: TextStyle(fontSize: 13),
          ),
          if (_showCash)
            Section(
              title: 'Dinheiro em mãos',
              children: [
                StepField('Nome', fields.of('name-$_cash', 'Dinheiro')),
                _balance(_cash, hint: 'Deixe em branco se não usa dinheiro.'),
              ],
            ),
          for (final (index, key) in _banks.indexed)
            Section(
              key: ValueKey(key),
              title: index == 0 ? 'Banco' : 'Outro banco $index',
              children: [
                StepField(
                  'Nome do banco',
                  fields.of('name-$key'),
                  capitalization: TextCapitalization.words,
                  hint: 'Onde você recebe por Pix ou dos aplicativos.',
                ),
                StepSelect(
                  'Tipo',
                  options: {...accountKinds}..remove('CASH'),
                  value: _kinds[key] ?? 'CHECKING',
                  onChanged: (kind) => _kinds[key] = kind,
                ),
                _balance(key),
              ],
            ),
          addRowButton('banco', 'Adicionar outro banco', _firstBanks),
          if (_showCard)
            Section(
              title: 'Cartão de crédito, se usa um',
              children: [
                StepField(
                  'Nome do cartão',
                  fields.of('name-$_card'),
                  hint: 'Um apelido, como o nome do banco. Não informe o número.',
                ),
                _dayField('Dia do fechamento', fields.of('closingDay')),
                _dayField('Dia do vencimento', fields.of('dueDay')),
              ],
            ),
        ],
      ),
    ],
  );

  Widget _balance(String key, {String? hint}) =>
      StepField('Quanto tem (R\$)', fields.of('balance-$key'), kind: FieldKind.amount, hint: hint);
}

Widget _dayField(String label, TextEditingController controller) =>
    StepField(label, controller, kind: FieldKind.number, maxLength: 2);

int? _day(String typed) => switch (int.tryParse(typed)) {
  final day? when day >= 1 && day <= 31 => day,
  _ => null,
};

class CategoriesStep extends StatefulWidget {
  const CategoriesStep({super.key, required this.scope});

  final StepScope scope;

  @override
  State<CategoriesStep> createState() => _CategoriesStepState();
}

class _CategoriesStepState extends State<CategoriesStep> with StepRows {
  static const _kinds = {
    Kind.income: (title: 'De onde vem o dinheiro', other: 'Outra receita', prefix: 'receita'),
    Kind.expense: (title: 'Com o que você gasta', other: 'Outra despesa', prefix: 'despesa'),
  };

  /// As sugestões que a pessoa desmarcou.
  final _off = <String>{};

  /// Como cada receita conta no limite do MEI.
  final _uses = <String, String>{};

  SetupData get _data => widget.scope.data;

  List<CategorySuggestion> _suggestions(Kind kind) => [
    for (final item in suggestedCategories(_data))
      if (item.kind == kind && isPending(item.name)) item,
  ];

  Future<void> _submit() async {
    final store = widget.scope.store;
    final rows = <FilledRow>[];
    final kinds = {for (final item in _data.categories) item.kind};
    Json use(String key, String name, [String? suggested]) => {
      'fromYear': widget.scope.today.year,
      'activity':
          _uses[key] ?? suggested ?? problem('Escolha como “$name” conta no limite do MEI.'),
    };
    for (final SetupItem(:id, :name) in _data.unclassified) {
      final chosen = use(id, name);
      rows.add((key: id, name: name, send: (_) => store.classifyCategory(id, chosen)));
    }
    for (final kind in Kind.values) {
      for (final (:key, :name, :activity) in [
        for (final item in _suggestions(kind))
          if (!_off.contains(item.name)) (key: item.name, name: item.name, activity: item.activity),
        for (final key in extraRows(_kinds[kind]!.prefix))
          if (fields.text('name-$key') case final name when name.isNotEmpty)
            (key: key, name: name, activity: 'SERVICE'),
      ]) {
        kinds.add(kind);
        final chosen = kind == Kind.income && _data.hasFiscal ? use(key, name, activity) : null;
        rows.add((
          key: key,
          name: name,
          send: (id) async {
            await store.createCategory({
              ...{'id': id, 'name': name, 'kind': kind.code, 'parentId': null},
            });
            if (chosen != null) await store.classifyCategory(id, chosen);
          },
        ));
      }
    }
    if (!kinds.contains(Kind.income)) problem('Escolha ou escreva pelo menos uma receita.');
    if (!kinds.contains(Kind.expense)) problem('Escolha ou escreva pelo menos uma despesa.');
    await saveRows(widget.scope, rows);
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 16,
    children: [
      if (_data.categories.isNotEmpty) DoneList(_data.categories, onRemove: widget.scope.onRemove),
      StepForm(
        scope: widget.scope,
        onSubmit: _submit,
        children: [for (final kind in Kind.values) _section(kind)],
      ),
    ],
  );

  Widget _section(Kind kind) {
    final (:title, :other, :prefix) = _kinds[kind]!;
    final asksUse = kind == Kind.income && _data.hasFiscal;
    return Section(
      title: title,
      children: [
        if (kind == Kind.income)
          for (final SetupItem(:id, :name) in _data.unclassified) _use(id, name, null),
        for (final (:name, kind: _, :activity) in _suggestions(kind)) ...[
          StepCheckbox(
            name,
            value: !_off.contains(name),
            onChanged: (on) => setState(() => on ? _off.remove(name) : _off.add(name)),
          ),
          if (asksUse && !_off.contains(name)) _use(name, name, activity),
        ],
        for (final (index, key) in extraRows(prefix).indexed) ...[
          StepField('$other ${index + 1}', fields.of('name-$key')),
          if (asksUse) _use(key, 'esta receita', 'SERVICE'),
        ],
        addRowButton(prefix, 'Adicionar ${other.toLowerCase()}'),
      ],
    );
  }

  Widget _use(String key, String name, String? suggested) => StepSelect(
    'No limite do MEI, $name conta como',
    key: ValueKey('uso-$key'),
    options: revenueActivities,
    value: _uses[key] ?? suggested,
    onChanged: (use) => _uses[key] = use,
    hint: 'Serve para acompanhar o limite do ano. Dá para mudar no site, em Fiscal.',
  );
}

class BillsStep extends StatefulWidget {
  const BillsStep({super.key, required this.scope});

  final StepScope scope;

  @override
  State<BillsStep> createState() => _BillsStepState();
}

class _BillsStepState extends State<BillsStep> with StepRows {
  final _categories = <String, String>{};

  SetupData get _data => widget.scope.data;

  List<BillSuggestion> get _suggestions => [
    for (final bill in suggestedBills(_data))
      if (isPending(bill.name)) bill,
  ];

  Future<void> _submit() async {
    final rows = <FilledRow>[];
    for (final (:key, :name, :category) in [
      for (final bill in _suggestions) (key: bill.name, name: bill.name, category: bill.category),
      for (final key in extraRows('outra'))
        (key: key, name: fields.text('name-$key'), category: ''),
    ]) {
      final typed = fields.text('amount-$key');
      final typedDay = fields.text('day-$key');
      if (typed.isEmpty && typedDay.isEmpty) {
        if (name.isNotEmpty && name != key) problem('$name: informe o valor.');
        continue;
      }
      if (name.isEmpty) problem('Diga que conta é a que tem valor e está sem nome.');
      final amount = parsePrice(typed) ?? problem('$name: informe o valor em reais, como 120,00.');
      final day = _day(typedDay) ?? problem('$name: informe o dia do vencimento, de 1 a 31.');
      final bill = {
        ...{'description': name, 'amount': amount, 'contactId': null, 'cardId': null},
        'startDate': toApiDate(nextDueDate(widget.scope.today, day)),
        'categoryId': _categories[key] ?? expenseCategoryFor(category, _data.categories)!.id,
      };
      rows.add((
        key: key,
        name: name,
        send: (id) => widget.scope.store.createBill({'id': id, ...bill}),
      ));
    }
    await saveRows(widget.scope, rows);
  }

  @override
  Widget build(BuildContext context) {
    final expenses = {
      for (final item in _data.categories)
        if (item.kind == Kind.expense) item.id: item.name,
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 16,
      children: [
        if (_data.bills.isNotEmpty) DoneList(_data.bills, onRemove: widget.scope.onRemove),
        if (expenses.isEmpty) ...[
          const Text('Para cadastrar contas, escolha antes as categorias de despesa.'),
          FilledButton(onPressed: widget.scope.next, child: const Text('Pular esta etapa')),
        ] else
          StepForm(
            scope: widget.scope,
            onSubmit: _submit,
            skip: 'Pular esta etapa',
            children: [
              const Text(
                'Preencha só as que você paga todo mês. O sistema cria uma conta a pagar em cada mês '
                'e avisa do vencimento.',
              ),
              for (final (:name, :category) in _suggestions)
                Section(
                  key: ValueKey(name),
                  title: name,
                  note: 'Entra em ${expenseCategoryFor(category, _data.categories)!.name}.',
                  children: _billFields(name),
                ),
              for (final (index, key) in extraRows('outra').indexed)
                Section(
                  key: ValueKey(key),
                  title: 'Outra conta ${index + 1}',
                  children: [
                    StepField('Que conta é?', fields.of('name-$key')),
                    StepSelect(
                      'Categoria',
                      options: expenses,
                      value: _categories[key] ??= expenses.keys.first,
                      onChanged: (id) => _categories[key] = id,
                    ),
                    ..._billFields(key),
                  ],
                ),
              addRowButton('outra', 'Adicionar outra conta'),
            ],
          ),
      ],
    );
  }

  List<Widget> _billFields(String key) => [
    StepField('Valor por mês (R\$)', fields.of('amount-$key'), kind: FieldKind.amount),
    _dayField('Vence no dia', fields.of('day-$key')),
  ];
}
