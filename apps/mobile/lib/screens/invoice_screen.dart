import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/cards.dart';
import '../widgets/choice_fields.dart';
import '../widgets/form.dart';
import 'edit_screen.dart';

/// As compras de uma fatura e o pagamento dela, sempre inteira.
class InvoiceScreen extends StatefulWidget {
  const InvoiceScreen({super.key, required this.workspace, required this.invoice});

  final Workspace workspace;
  final Invoice invoice;

  @override
  State<InvoiceScreen> createState() => _InvoiceScreenState();
}

class _InvoiceScreenState extends State<InvoiceScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não paga duas vezes.
  final _id = const Uuid().v4();
  final _today = todayInBrazil();
  late DateTime _paymentDate = _today;

  late final _choices = Choices(widget.workspace);
  late String? _accountId = _choices.onlyAccount();

  Future<String> _save() async {
    final sent = await widget.workspace.payInvoice(
      widget.invoice,
      id: _id,
      accountId: _accountId!,
      paymentDate: _paymentDate,
    );
    return savedMessage('Fatura paga.', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.invoice.description)),
    body: _fields(),
  );

  /// Depois de editar, os dados desta tela já não valem: volta à lista.
  Future<void> _edit(OpenTitle purchase) async {
    final navigator = Navigator.of(context);
    final saved = await navigator.push<String>(
      MaterialPageRoute(
        builder: (_) => EditTitleScreen(workspace: widget.workspace, title: purchase),
      ),
    );
    if (saved != null && mounted) navigator.pop(saved);
  }

  Widget _fields() {
    final Invoice(:dueDate, :openAmount, :purchases) = widget.invoice;
    return FormBody(
      onSubmit: _save,
      submitLabel: 'Pagar ${formatReais(openAmount)}',
      children: [
        Section(
          title: 'Vencimento em ${formatDate(dueDate)}',
          note: 'Toque em uma compra para trocar a categoria ou o fornecedor.',
          children: [
            Amount('Total', openAmount, strong: true),
            for (final purchase in purchases)
              Item(
                title: purchase.description,
                detail: [
                  '${purchase.category.name}, em ${formatDate(purchase.competenceDate)}',
                  ?purchase.contact?.name,
                ].join('\n'),
                value: formatReais(purchase.openAmount),
                onTap: () => _edit(purchase),
              ),
          ],
        ),
        AccountField(
          choices: _choices,
          label: 'De onde sai o dinheiro?',
          date: _paymentDate,
          value: _accountId,
          onChanged: (id) => setState(() => _accountId = id),
        ),
        DateField(
          label: 'Data do pagamento',
          value: _paymentDate,
          last: _today,
          onChanged: (date) => setState(() => _paymentDate = date),
        ),
        const Text(
          'Paga a fatura inteira, e o saldo só muda agora. O EloideERP só registra: não movimenta '
          'o seu banco. Para cancelar uma compra, use o site.',
        ),
      ],
    );
  }
}
