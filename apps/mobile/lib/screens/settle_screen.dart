import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/choice_fields.dart';
import '../widgets/form.dart';
import 'edit_screen.dart';

/// Pagamento ou recebimento, total ou parcial, de um valor em aberto.
class SettleScreen extends StatefulWidget {
  const SettleScreen({super.key, required this.workspace, required this.title});

  final Workspace workspace;
  final OpenTitle title;

  @override
  State<SettleScreen> createState() => _SettleScreenState();
}

class _SettleScreenState extends State<SettleScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não paga duas vezes.
  final _id = const Uuid().v4();
  late final _amount = TextEditingController(text: widget.title.openAmount.replaceFirst('.', ','));
  final _lateFee = TextEditingController();
  final _discount = TextEditingController();
  final _today = todayInBrazil();
  late DateTime _paymentDate = _today;

  late final _choices = Choices(widget.workspace);
  late String? _accountId = _choices.onlyAccount();

  @override
  void dispose() {
    _amount.dispose();
    _lateFee.dispose();
    _discount.dispose();
    super.dispose();
  }

  bool get _isExpense => widget.title.kind == Kind.expense;

  Future<String> _save() async {
    final sent = await widget.workspace.settle(
      widget.title,
      id: _id,
      accountId: _accountId!,
      amount: parseReais(_amount.text)!,
      lateFee: parseReais(_lateFee.text) ?? '0',
      discount: parseReais(_discount.text) ?? '0',
      paymentDate: _paymentDate,
    );
    return savedMessage(
      _isExpense ? 'Pagamento registrado.' : 'Recebimento registrado.',
      sent: sent,
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(_isExpense ? 'Registrar pagamento' : 'Registrar recebimento')),
    body: _fields(),
  );

  /// Depois de editar, os dados desta tela já não valem: volta à lista.
  Future<void> _edit() async {
    final navigator = Navigator.of(context);
    final saved = await navigator.push<String>(
      MaterialPageRoute(
        builder: (_) => EditTitleScreen(workspace: widget.workspace, title: widget.title),
      ),
    );
    if (saved != null && mounted) navigator.pop(saved);
  }

  Widget _fields() {
    final OpenTitle(:description, :category, :contact, :dueDate, :amount, :openAmount) =
        widget.title;
    return FormBody(
      onSubmit: _save,
      submitLabel: 'Confirmar',
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(description, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600)),
            Text(
              '${[category.name, ?contact?.name].join(', ')}, vencimento em ${formatDate(dueDate)}',
            ),
            if (amount != openAmount)
              Text('Em aberto: ${formatReais(openAmount)} de ${formatReais(amount)}'),
            TextButton.icon(
              onPressed: _edit,
              icon: const Icon(Icons.edit_outlined),
              label: const Text('Editar categoria e cliente ou fornecedor'),
            ),
          ],
        ),
        AmountField(
          controller: _amount,
          label: _isExpense ? 'Valor pago (R\$)' : 'Valor recebido (R\$)',
          hint: 'Pode ser só uma parte. O resto continua em aberto.',
        ),
        AmountField(
          controller: _lateFee,
          label: 'Juros e multa (R\$), se houver',
          hint: 'Quanto do valor acima é juros e multa.',
          optional: true,
        ),
        AmountField(
          controller: _discount,
          label: 'Desconto (R\$), se houver',
          hint: 'Quanto foi abatido da dívida, além do valor acima.',
          optional: true,
        ),
        AccountField(
          choices: _choices,
          label: 'Caixa ou banco',
          date: _paymentDate,
          value: _accountId,
          onChanged: (id) => setState(() => _accountId = id),
        ),
        DateField(
          label: _isExpense ? 'Pago em' : 'Recebido em',
          value: _paymentDate,
          last: _today,
          onChanged: (date) => setState(() => _paymentDate = date),
        ),
        const Text('Para estornar um pagamento ou cancelar o registro, use o site.'),
      ],
    );
  }
}
