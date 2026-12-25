import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/form.dart';
import '../widgets/message.dart';
import '../widgets/title_fields.dart';

/// Lançamento rápido. O que é a prazo ou parcelado fica em aberto, como em `TitleScreen`. Depois de salvar, fecha com a mensagem de sucesso.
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
  final _installments = TextEditingController(text: '1');
  final _today = todayInBrazil();

  Kind _kind = Kind.expense;
  String? _categoryId;
  String? _accountId;
  String? _contactId;

  /// A prazo ou parcelado: ainda não houve pagamento.
  bool _later = false;
  DateTime? _dueDate;
  late DateTime _paymentDate = _today;

  /// `null` enquanto a venda ou a compra é do mesmo dia do pagamento.
  DateTime? _competenceDate;

  @override
  void dispose() {
    _amount.dispose();
    _description.dispose();
    _installments.dispose();
    super.dispose();
  }

  int get _count => parseInstallments(_installments.text);

  Future<String> _save() async {
    if (_later) {
      await widget.workspace.createTitle(
        id: _id,
        categoryId: _categoryId!,
        amount: parseReais(_amount.text)!,
        description: _description.text.trim(),
        dueDate: _dueDate!,
        competenceDate: _competenceDate ?? _today,
        contactId: _contactId,
        installments: _count,
      );
      return _count > 1 ? 'Parcelas salvas em “Em aberto”.' : 'Valor salvo em “Em aberto”.';
    }
    await widget.workspace.createEntry(
      id: _id,
      accountId: _accountId!,
      categoryId: _categoryId!,
      amount: parseReais(_amount.text)!,
      description: _description.text.trim(),
      paymentDate: _paymentDate,
      competenceDate: _competenceDate ?? _paymentDate,
      contactId: _contactId,
    );
    return 'Lançamento salvo.';
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Novo lançamento')),
    body: LoadView(
      load: () async {
        final [accounts, categories, contacts] = await Future.wait([
          widget.workspace.accounts(),
          widget.workspace.categories(),
          widget.workspace.contacts(),
        ]);
        // Com uma conta só, não há o que escolher.
        if (accounts.length == 1) _accountId = accounts.single.id;
        return (accounts, categories, contacts);
      },
      builder: (options, reload) {
        final (accounts, categories, contacts) = options;
        return accounts.isEmpty || categories.isEmpty
            ? FullMessage(
                title: 'Falta uma conta ou uma categoria',
                text: 'Cadastre no site, em Financeiro, Contas e categorias.',
                onAction: reload,
              )
            : _fields(accounts, categories, contacts);
      },
    ),
  );

  Widget _fields(List<Option> accounts, List<Option> all, List<Option> contacts) {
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
        AmountField(controller: _amount, label: _later ? 'Valor total (R\$)' : 'Valor (R\$)'),
        DescriptionField(controller: _description),
        CategoryField(
          kind: _kind,
          categories: categories,
          value: _categoryId,
          onChanged: (id) => _categoryId = id,
        ),
        ContactField(
          workspace: widget.workspace,
          contacts: contacts,
          onChanged: (id) => _contactId = id,
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('A prazo ou parcelado'),
          subtitle: _later ? const Text('Fica em “Em aberto”. Registre lá cada pagamento.') : null,
          value: _later,
          onChanged: (later) => setState(() => _later = later),
        ),
        if (_later) ...[
          InstallmentsField(controller: _installments, onChanged: () => setState(() {})),
          DateField(
            label: _count > 1 ? 'Vencimento da primeira parcela' : 'Vencimento',
            value: _dueDate,
            last: DateTime(2099, 12, 31),
            onChanged: (date) => setState(() => _dueDate = date),
          ),
          if (_count > 1) const Text('As outras vencem uma por mês, no mesmo dia.'),
        ] else ...[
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
        ],
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text('A ${isExpense ? 'compra' : 'venda'} foi em outro dia'),
          value: _competenceDate != null,
          onChanged: (other) =>
              setState(() => _competenceDate = other ? (_later ? _today : _paymentDate) : null),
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
