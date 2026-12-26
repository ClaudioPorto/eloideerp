import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/choice_fields.dart';
import '../widgets/form.dart';

/// Troca a conta, a categoria e o cliente ou fornecedor de uma entrada ou saída. No pagamento de
/// uma fatura, só a conta.
class EditEntryScreen extends StatefulWidget {
  const EditEntryScreen({super.key, required this.workspace, required this.entry});

  final Workspace workspace;
  final Entry entry;

  @override
  State<EditEntryScreen> createState() => _EditEntryScreenState();
}

class _EditEntryScreenState extends State<EditEntryScreen> {
  late final _choices = Choices(widget.workspace);
  late String _accountId = widget.entry.account.id;
  late String? _categoryId = widget.entry.category?.id;
  late String? _contactId = widget.entry.contact?.id;

  @override
  void initState() {
    super.initState();
    final Entry(:account, :category, :contact) = widget.entry;
    _keep(_choices.accounts, account);
    if (category != null) _keep(_choices.categories, category);
    if (contact != null) _keep(_choices.contacts, contact);
  }

  Future<String> _save() async {
    final sent = await widget.workspace.editEntry(
      widget.entry,
      accountId: _accountId,
      categoryId: _categoryId,
      contactId: _contactId,
    );
    return savedMessage('Alteração salva.', sent: sent);
  }

  @override
  Widget build(BuildContext context) {
    final Entry(:kind, :description, :amount, :paymentDate, :isInvoice, :isSettlement) =
        widget.entry;
    return Scaffold(
      appBar: AppBar(title: Text(kind == Kind.expense ? 'Editar saída' : 'Editar entrada')),
      body: FormBody(
        onSubmit: _save,
        children: [
          _Record(description, '${formatReais(amount)}, em ${formatDate(paymentDate)}'),
          AccountField(
            choices: _choices,
            label: 'Caixa ou banco',
            date: DateTime.parse(paymentDate),
            value: _accountId,
            onChanged: (id) => setState(() => _accountId = id!),
          ),
          if (isInvoice)
            const Text('Para trocar a categoria de uma compra desta fatura, use o site.')
          else ...[
            CategoryField(
              choices: _choices,
              kind: kind,
              value: _categoryId,
              onChanged: (id) => setState(() => _categoryId = id),
            ),
            ContactField(
              choices: _choices,
              value: _contactId,
              onChanged: (id) => setState(() => _contactId = id),
            ),
            if (isSettlement)
              const Text(
                'A categoria e o cliente ou fornecedor também mudam nas parcelas e nos outros '
                'pagamentos deste valor.',
              ),
          ],
          const Text('O valor e a data não mudam. Para corrigi-los, use o site.'),
        ],
      ),
    );
  }
}

/// Troca a categoria e o cliente ou fornecedor de um valor em aberto.
class EditTitleScreen extends StatefulWidget {
  const EditTitleScreen({super.key, required this.workspace, required this.title});

  final Workspace workspace;
  final OpenTitle title;

  @override
  State<EditTitleScreen> createState() => _EditTitleScreenState();
}

class _EditTitleScreenState extends State<EditTitleScreen> {
  late final _choices = Choices(widget.workspace);
  late String _categoryId = widget.title.category.id;
  late String? _contactId = widget.title.contact?.id;

  @override
  void initState() {
    super.initState();
    _keep(_choices.categories, widget.title.category);
    if (widget.title.contact case final contact?) _keep(_choices.contacts, contact);
  }

  Future<String> _save() async {
    final sent = await widget.workspace.editTitle(
      widget.title,
      categoryId: _categoryId,
      contactId: _contactId,
    );
    return savedMessage('Alteração salva.', sent: sent);
  }

  @override
  Widget build(BuildContext context) {
    final OpenTitle(:kind, :description, :amount, :dueDate, :isInstallment) = widget.title;
    return Scaffold(
      appBar: AppBar(title: const Text('Editar')),
      body: FormBody(
        onSubmit: _save,
        children: [
          _Record(description, '${formatReais(amount)}, vencimento em ${formatDate(dueDate)}'),
          CategoryField(
            choices: _choices,
            kind: kind,
            value: _categoryId,
            onChanged: (id) => setState(() => _categoryId = id!),
          ),
          ContactField(
            choices: _choices,
            value: _contactId,
            onChanged: (id) => setState(() => _contactId = id),
          ),
          if (isInstallment) const Text('Vale para todas as parcelas.'),
        ],
      ),
    );
  }
}

/// O que está no registro continua na lista, mesmo arquivado depois.
void _keep<T extends Option>(List<T> options, T current) {
  if (options.every((option) => option.id != current.id)) options.insert(0, current);
}

class _Record extends StatelessWidget {
  const _Record(this.description, this.detail);

  final String description;
  final String detail;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(description, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600)),
      Text(detail),
    ],
  );
}
