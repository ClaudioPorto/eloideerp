import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/form.dart';
import '../widgets/message.dart';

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
  final _today = todayInBrazil();
  late DateTime _paymentDate = _today;
  String? _accountId;

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  bool get _isExpense => widget.title.kind == Kind.expense;

  Future<String> _save() async {
    await widget.workspace.settle(
      widget.title,
      id: _id,
      accountId: _accountId!,
      amount: parseReais(_amount.text)!,
      paymentDate: _paymentDate,
    );
    return _isExpense ? 'Pagamento registrado.' : 'Recebimento registrado.';
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(_isExpense ? 'Registrar pagamento' : 'Registrar recebimento')),
    body: LoadView(
      load: () async {
        final accounts = await widget.workspace.accounts();
        // Com uma conta só, não há o que escolher.
        if (accounts.length == 1) _accountId = accounts.single.id;
        return accounts;
      },
      builder: (accounts, reload) => accounts.isEmpty
          ? FullMessage(
              title: 'Falta uma conta',
              text: 'Cadastre no site, em Financeiro, Contas e categorias.',
              onAction: reload,
            )
          : _fields(accounts),
    ),
  );

  Widget _fields(List<Option> accounts) {
    final OpenTitle(:description, :category, :dueDate, :amount, :openAmount) = widget.title;
    return FormBody(
      onSubmit: _save,
      submitLabel: 'Confirmar',
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(description, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600)),
            Text('$category, vencimento em ${formatDate(dueDate)}'),
            if (amount != openAmount)
              Text('Em aberto: ${formatReais(openAmount)} de ${formatReais(amount)}'),
          ],
        ),
        AmountField(
          controller: _amount,
          hint: 'Pode ser só uma parte. O resto continua em aberto.',
        ),
        OptionField(
          label: 'Conta',
          options: accounts,
          value: _accountId,
          onChanged: (id) => _accountId = id,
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
