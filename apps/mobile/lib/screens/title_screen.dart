import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/form.dart';
import '../widgets/message.dart';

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
  final _today = todayInBrazil();

  Kind _kind = Kind.expense;
  String? _categoryId;
  DateTime? _dueDate;
  late DateTime _competenceDate = _today;

  @override
  void dispose() {
    _amount.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    await widget.workspace.createTitle(
      id: _id,
      categoryId: _categoryId!,
      amount: parseReais(_amount.text)!,
      description: _description.text.trim(),
      dueDate: _dueDate!,
      competenceDate: _competenceDate,
    );
    return 'Valor salvo.';
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Novo valor em aberto')),
    body: LoadView(
      load: widget.workspace.categories,
      builder: (categories, reload) => categories.isEmpty
          ? FullMessage(
              title: 'Falta uma categoria',
              text: 'Cadastre no site, em Financeiro, Contas e categorias.',
              onAction: reload,
            )
          : _fields(categories),
    ),
  );

  Widget _fields(List<Option> all) {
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
        AmountField(controller: _amount),
        DescriptionField(controller: _description),
        CategoryField(
          kind: _kind,
          categories: categories,
          value: _categoryId,
          onChanged: (id) => _categoryId = id,
        ),
        DateField(
          label: 'Vencimento',
          value: _dueDate,
          last: DateTime(2099, 12, 31),
          onChanged: (date) => setState(() => _dueDate = date),
        ),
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
