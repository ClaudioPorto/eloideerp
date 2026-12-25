import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/cards.dart';
import '../widgets/form.dart';
import '../widgets/message.dart';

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

  /// Com uma opção só, não há o que escolher.
  late String? _accountId = switch (widget.workspace.accounts) {
    [final account] => account.id,
    _ => null,
  };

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
    body: widget.workspace.accounts.isEmpty
        ? FullMessage(
            title: 'Falta o caixa ou o banco',
            text: 'Cadastre no site, em Financeiro, Contas e categorias, e abra esta tela de novo.',
            actionLabel: 'Voltar',
            onAction: () => Navigator.of(context).pop(),
          )
        : _fields(widget.workspace.accounts),
  );

  Widget _fields(List<Account> accounts) {
    final Invoice(:dueDate, :openAmount, :purchases) = widget.invoice;
    return FormBody(
      onSubmit: _save,
      submitLabel: 'Pagar ${formatReais(openAmount)}',
      children: [
        Section(
          title: 'Vencimento em ${formatDate(dueDate)}',
          children: [
            Amount('Total', openAmount, strong: true),
            for (final purchase in purchases)
              Item(
                title: purchase.description,
                detail: '${purchase.category}, em ${formatDate(purchase.competenceDate)}',
                value: formatReais(purchase.openAmount),
              ),
          ],
        ),
        OptionField(
          label: 'De onde sai o dinheiro?',
          options: accounts,
          value: _accountId,
          onChanged: (id) => _accountId = id,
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
