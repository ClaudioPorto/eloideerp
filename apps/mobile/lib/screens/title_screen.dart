import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/form.dart';
import '../widgets/message.dart';
import 'contact_screen.dart';

/// Novo valor a pagar ou a receber. Depois de salvar, fecha com a mensagem de sucesso.
class TitleScreen extends StatefulWidget {
  const TitleScreen({super.key, required this.workspace});

  final Workspace workspace;

  @override
  State<TitleScreen> createState() => _TitleScreenState();
}

class _TitleScreenState extends State<TitleScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não duplica.
  final _id = const Uuid().v4();
  final _amount = TextEditingController();
  final _description = TextEditingController();
  final _installments = TextEditingController(text: '1');
  final _today = todayInBrazil();

  Kind _kind = Kind.expense;
  String? _categoryId;
  String? _contactId;

  /// Cadastrados nesta tela, ainda fora da lista carregada.
  final List<Option> _newContacts = [];
  DateTime? _dueDate;
  late DateTime _competenceDate = _today;

  @override
  void dispose() {
    _amount.dispose();
    _description.dispose();
    _installments.dispose();
    super.dispose();
  }

  int get _count => int.tryParse(_installments.text) ?? 0;

  Future<String> _save() async {
    await widget.workspace.createTitle(
      id: _id,
      categoryId: _categoryId!,
      amount: parseReais(_amount.text)!,
      description: _description.text.trim(),
      dueDate: _dueDate!,
      competenceDate: _competenceDate,
      contactId: _contactId,
      installments: _count,
    );
    return _count > 1 ? 'Parcelas salvas.' : 'Valor salvo.';
  }

  Future<(List<Option>, List<Option>)> _load() async {
    final [categories, contacts] = await Future.wait([
      widget.workspace.categories(),
      widget.workspace.contacts(),
    ]);
    return (categories, contacts);
  }

  Future<void> _addContact() => Navigator.of(context).push<String>(
    MaterialPageRoute(
      builder: (_) => ContactScreen(
        workspace: widget.workspace,
        onCreated: (contact) => setState(() {
          _newContacts.add(contact);
          _contactId = contact.id;
        }),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Novo valor em aberto')),
    body: LoadView(
      load: _load,
      builder: (data, reload) => data.$1.isEmpty
          ? FullMessage(
              title: 'Falta uma categoria',
              text: 'Cadastre no site, em Financeiro, Contas e categorias.',
              onAction: reload,
            )
          : _fields(data.$1, data.$2),
    ),
  );

  Widget _fields(List<Option> all, List<Option> contacts) {
    final categories = all.where((category) => category.kind == _kind).toList();
    return FormBody(
      onSubmit: _save,
      enabled: categories.isNotEmpty,
      children: [
        KindField(
          expense: 'A pagar',
          income: 'A receber',
          value: _kind,
          onChanged: (kind) => setState(() {
            _kind = kind;
            _categoryId = null;
          }),
        ),
        AmountField(controller: _amount, label: 'Valor total (R\$)'),
        DescriptionField(controller: _description),
        CategoryField(
          kind: _kind,
          categories: categories,
          value: _categoryId,
          onChanged: (id) => _categoryId = id,
        ),
        ContactField(
          contacts: [...contacts, ..._newContacts],
          value: _contactId,
          onChanged: (id) => _contactId = id,
          onAdd: _addContact,
        ),
        TextFormField(
          controller: _installments,
          decoration: const InputDecoration(
            labelText: 'Número de parcelas',
            helperText: 'Deixe 1 se não for parcelado.',
          ),
          keyboardType: TextInputType.number,
          onChanged: (_) => setState(() {}),
          validator: (_) => _count < 1 || _count > 60 ? 'Informe de 1 a 60 parcelas.' : null,
        ),
        DateField(
          label: _count > 1 ? 'Vencimento da primeira parcela' : 'Vencimento',
          value: _dueDate,
          last: DateTime(2099, 12, 31),
          onChanged: (date) => setState(() => _dueDate = date),
        ),
        if (_count > 1) const Text('As outras vencem uma por mês, no mesmo dia.'),
        DateField(
          label: 'Data da ${_kind == Kind.expense ? 'compra' : 'venda'}',
          value: _competenceDate,
          last: DateTime(_today.year + 1, 12, 31),
          onChanged: (date) => setState(() => _competenceDate = date),
        ),
      ],
    );
  }
}
