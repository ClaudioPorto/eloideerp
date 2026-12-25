import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/message.dart';

/// Lançamento rápido. Fecha com `true` depois de salvar.
class EntryScreen extends StatefulWidget {
  const EntryScreen({super.key, required this.workspace});

  final Workspace workspace;

  @override
  State<EntryScreen> createState() => _EntryScreenState();
}

class _EntryScreenState extends State<EntryScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não duplica.
  final _id = const Uuid().v4();
  final _form = GlobalKey<FormState>();
  final _amount = TextEditingController();
  final _description = TextEditingController();
  final _today = todayInBrazil();

  (List<Option>, List<Option>)? _options;
  Object? _loadError;
  Kind _kind = Kind.expense;
  String? _categoryId;
  String? _accountId;
  late DateTime _paymentDate = _today;

  /// `null` enquanto a venda ou a compra é do mesmo dia do pagamento.
  DateTime? _competenceDate;
  bool _sending = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _amount.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    if (_loadError != null) setState(() => _loadError = null);
    try {
      final options = await widget.workspace.entryOptions();
      if (!mounted) return;
      setState(() {
        _options = options;
        // Com uma conta só, não há o que escolher.
        if (options.$1.length == 1) _accountId = options.$1.single.id;
      });
    } on SessionEnded {
      // O app já voltou para a entrada.
    } on Object catch (error) {
      if (mounted) setState(() => _loadError = error);
    }
  }

  Future<void> _submit() async {
    if (_sending || !_form.currentState!.validate()) return;
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await widget.workspace.createEntry(
        id: _id,
        accountId: _accountId!,
        categoryId: _categoryId!,
        amount: parseReais(_amount.text)!,
        description: _description.text.trim(),
        paymentDate: _paymentDate,
        competenceDate: _competenceDate ?? _paymentDate,
      );
      if (mounted) Navigator.of(context).pop(true);
    } on Object catch (error) {
      if (mounted) {
        setState(() {
          _error = errorText(error);
          _sending = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Novo lançamento')),
    body: switch (_options) {
      _ when _loadError != null => FullMessage(title: errorText(_loadError), onAction: _load),
      null => const Center(child: CircularProgressIndicator(semanticsLabel: 'Carregando')),
      (final accounts, final categories) when accounts.isEmpty || categories.isEmpty => FullMessage(
        title: 'Falta uma conta ou uma categoria',
        text: 'Cadastre no site, em Financeiro, Contas e categorias.',
        onAction: _load,
      ),
      (final accounts, final categories) => _fields(accounts, categories),
    },
  );

  Widget _fields(List<Option> accounts, List<Option> categories) {
    final isExpense = _kind == Kind.expense;
    final options = categories.where((category) => category.kind == _kind).toList();
    return Form(
      key: _form,
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 16,
              children: [
                SegmentedButton(
                  segments: [
                    for (final kind in [Kind.expense, Kind.income])
                      ButtonSegment(value: kind, label: Text(kind.label)),
                  ],
                  selected: {_kind},
                  onSelectionChanged: (kinds) => setState(() {
                    _kind = kinds.single;
                    _categoryId = null;
                  }),
                ),
                TextFormField(
                  controller: _amount,
                  autofocus: true,
                  decoration: const InputDecoration(labelText: 'Valor (R\$)'),
                  style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w600),
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  textInputAction: TextInputAction.next,
                  maxLength: 24,
                  buildCounter: _noCounter,
                  validator: (value) => parseReais(value ?? '') == null
                      ? 'Informe o valor com vírgula nos centavos, por exemplo 1.234,56.'
                      : null,
                ),
                TextFormField(
                  controller: _description,
                  decoration: const InputDecoration(labelText: 'Descrição'),
                  textCapitalization: TextCapitalization.sentences,
                  maxLength: 140,
                  buildCounter: _noCounter,
                  validator: (value) =>
                      value == null || value.trim().isEmpty ? 'Informe a descrição.' : null,
                ),
                if (options.isEmpty)
                  Text(
                    'Não há categoria de ${_kind.label.toLowerCase()}. Cadastre no site, em '
                    'Financeiro, Contas e categorias.',
                  )
                else
                  _select(
                    // A lista muda com o tipo; a escolha anterior não vale mais.
                    key: ValueKey(_kind),
                    label: 'Categoria',
                    options: options,
                    value: _categoryId,
                    onChanged: (id) => _categoryId = id,
                  ),
                _select(
                  label: 'Conta',
                  options: accounts,
                  value: _accountId,
                  onChanged: (id) => _accountId = id,
                ),
                _DateField(
                  label: isExpense ? 'Pago em' : 'Recebido em',
                  value: _paymentDate,
                  last: _today,
                  onChanged: (date) => setState(() => _paymentDate = date),
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('A ${isExpense ? 'compra' : 'venda'} foi em outro dia'),
                  value: _competenceDate != null,
                  onChanged: (other) =>
                      setState(() => _competenceDate = other ? _paymentDate : null),
                ),
                if (_competenceDate case final date?)
                  _DateField(
                    label: 'Data da ${isExpense ? 'compra' : 'venda'}',
                    value: date,
                    last: DateTime(_today.year + 1, 12, 31),
                    onChanged: (date) => setState(() => _competenceDate = date),
                  ),
                if (_error case final error?) FormError(error),
                FilledButton(
                  onPressed: _sending || options.isEmpty ? null : _submit,
                  child: Text(_sending ? 'Salvando…' : 'Salvar'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// O limite de tamanho vale sem mostrar a contagem.
  static Widget? _noCounter(
    BuildContext context, {
    required int currentLength,
    required int? maxLength,
    required bool isFocused,
  }) => null;

  static Widget _select({
    Key? key,
    required String label,
    required List<Option> options,
    required String? value,
    required ValueChanged<String?> onChanged,
  }) => DropdownButtonFormField<String>(
    key: key,
    initialValue: value,
    isExpanded: true,
    decoration: InputDecoration(labelText: label),
    items: [
      for (final option in options)
        DropdownMenuItem(
          value: option.id,
          child: Text(option.name, overflow: TextOverflow.ellipsis),
        ),
    ],
    onChanged: onChanged,
    validator: (value) => value == null ? 'Escolha a ${label.toLowerCase()}.' : null,
  );
}

class _DateField extends StatelessWidget {
  const _DateField({
    required this.label,
    required this.value,
    required this.last,
    required this.onChanged,
  });

  final String label;
  final DateTime value;
  final DateTime last;
  final ValueChanged<DateTime> onChanged;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    child: InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: () async {
        final date = await showDatePicker(
          context: context,
          initialDate: value,
          firstDate: DateTime(2000),
          lastDate: last,
        );
        if (date != null) onChanged(date);
      },
      child: InputDecorator(
        decoration: InputDecoration(
          labelText: label,
          suffixIcon: const Icon(Icons.calendar_today_outlined),
        ),
        child: Text(formatDay(value)),
      ),
    ),
  );
}
