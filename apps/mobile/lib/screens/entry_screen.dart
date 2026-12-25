import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/form.dart';
import '../widgets/message.dart';

/// Lançamento rápido. Depois de salvar, fecha com a mensagem de sucesso.
class EntryScreen extends StatefulWidget {
  const EntryScreen({super.key, required this.workspace});

  final Workspace workspace;

  @override
  State<EntryScreen> createState() => _EntryScreenState();
}

class _EntryScreenState extends State<EntryScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não duplica.
  final _id = const Uuid().v4();
  final _amount = TextEditingController();
  final _description = TextEditingController();
  final _today = todayInBrazil();

  Kind _kind = Kind.expense;
  String? _categoryId;
  String? _accountId;
  late DateTime _paymentDate = _today;

  /// `null` enquanto a venda ou a compra é do mesmo dia do pagamento.
  DateTime? _competenceDate;

  @override
  void dispose() {
    _amount.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    await widget.workspace.createEntry(
      id: _id,
      accountId: _accountId!,
      categoryId: _categoryId!,
      amount: parseReais(_amount.text)!,
      description: _description.text.trim(),
      paymentDate: _paymentDate,
      competenceDate: _competenceDate ?? _paymentDate,
    );
    return 'Lançamento salvo.';
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Novo lançamento')),
    body: LoadView(
      load: () async {
        final [accounts, categories] = await Future.wait([
          widget.workspace.accounts(),
          widget.workspace.categories(),
        ]);
        // Com uma conta só, não há o que escolher.
        if (accounts.length == 1) _accountId = accounts.single.id;
        return (accounts, categories);
      },
      builder: (options, reload) {
        final (accounts, categories) = options;
        return accounts.isEmpty || categories.isEmpty
            ? FullMessage(
                title: 'Falta uma conta ou uma categoria',
                text: 'Cadastre no site, em Financeiro, Contas e categorias.',
                onAction: reload,
              )
            : _fields(accounts, categories);
      },
    ),
  );

  Widget _fields(List<Option> accounts, List<Option> all) {
    final isExpense = _kind == Kind.expense;
    final categories = all.where((category) => category.kind == _kind).toList();
    return FormBody(
      onSubmit: _save,
      enabled: categories.isNotEmpty,
      children: [
        KindField(
          expense: Kind.expense.label,
          income: Kind.income.label,
          value: _kind,
          onChanged: (kind) => setState(() {
            _kind = kind;
            _categoryId = null;
          }),
        ),
        AmountField(controller: _amount),
        DescriptionField(controller: _description),
        CategoryField(
          kind: _kind,
          categories: categories,
          value: _categoryId,
          onChanged: (id) => _categoryId = id,
        ),
        OptionField(
          label: 'Conta',
          options: accounts,
          value: _accountId,
          onChanged: (id) => _accountId = id,
        ),
        DateField(
          label: isExpense ? 'Pago em' : 'Recebido em',
          value: _paymentDate,
          last: _today,
          onChanged: (date) => setState(() => _paymentDate = date),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text('A ${isExpense ? 'compra' : 'venda'} foi em outro dia'),
          value: _competenceDate != null,
          onChanged: (other) => setState(() => _competenceDate = other ? _paymentDate : null),
        ),
        if (_competenceDate case final date?)
          DateField(
            label: 'Data da ${isExpense ? 'compra' : 'venda'}',
            value: date,
            last: DateTime(_today.year + 1, 12, 31),
            onChanged: (date) => setState(() => _competenceDate = date),
          ),
      ],
    );
  }
}
