import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/form.dart';
import '../widgets/message.dart';

/// Registra dinheiro que passou de uma conta para outra. Não é receita nem despesa.
class TransferScreen extends StatefulWidget {
  const TransferScreen({super.key, required this.workspace});

  final Workspace workspace;

  @override
  State<TransferScreen> createState() => _TransferScreenState();
}

class _TransferScreenState extends State<TransferScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não duplica.
  final _id = const Uuid().v4();
  final _amount = TextEditingController();
  final _today = todayInBrazil();
  late DateTime _date = _today;
  String? _fromId;
  String? _toId;

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final sent = await widget.workspace.transfer(
      id: _id,
      fromAccountId: _fromId!,
      toAccountId: _toId!,
      amount: parseReais(_amount.text)!,
      date: _date,
    );
    return savedMessage('Transferência salva.', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Transferir entre contas')),
    body: widget.workspace.accounts.length < 2
        ? FullMessage(
            title: 'Faltam contas',
            text:
                'Para transferir, tenha pelo menos duas contas ativas. Cadastre no site, em '
                'Financeiro, Contas e categorias, e abra esta tela de novo.',
            actionLabel: 'Voltar',
            onAction: () => Navigator.of(context).pop(),
          )
        : _fields(widget.workspace.accounts),
  );

  Widget _fields(List<Option> accounts) => FormBody(
    onSubmit: _save,
    children: [
      const Text(
        'Não conta como receita, despesa nem faturamento. O EloideERP só registra: não movimenta o '
        'seu banco.',
      ),
      AmountField(controller: _amount),
      OptionField(
        label: 'Conta de origem',
        options: accounts,
        value: _fromId,
        onChanged: (id) => _fromId = id,
      ),
      OptionField(
        label: 'Conta de destino',
        options: accounts,
        value: _toId,
        onChanged: (id) => _toId = id,
        validator: (id) => id == _fromId ? 'Escolha duas contas diferentes.' : null,
      ),
      DateField(
        label: 'Data',
        value: _date,
        last: _today,
        onChanged: (date) => setState(() => _date = date),
      ),
      const Text('Para estornar uma transferência, use o site.'),
    ],
  );
}
