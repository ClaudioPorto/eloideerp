import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/form.dart';

/// Os tipos da API, com os nomes da web.
const _kinds = {
  'CASH': 'Caixa (dinheiro)',
  'CHECKING': 'Banco (conta-corrente)',
  'SAVINGS': 'Banco (poupança)',
  'OTHER': 'Outra, como carteira digital',
};

/// Novo caixa ou banco. `cash` diz qual dos dois o formulário de origem pede, se só servir um.
class AccountFormScreen extends StatefulWidget {
  const AccountFormScreen({super.key, required this.workspace, required this.onCreated, this.cash});

  final Workspace workspace;
  final ValueChanged<Account> onCreated;
  final bool? cash;

  @override
  State<AccountFormScreen> createState() => _AccountFormScreenState();
}

class _AccountFormScreenState extends State<AccountFormScreen> {
  final _name = TextEditingController();
  final _balance = TextEditingController();
  final _today = todayInBrazil();
  late DateTime _openingDate = _today;
  late String _kind = widget.cash == true ? 'CASH' : 'CHECKING';

  @override
  void dispose() {
    _name.dispose();
    _balance.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    widget.onCreated(
      await widget.workspace.createAccount(
        name: _name.text.trim(),
        kind: _kind,
        openingBalance: parseReais(_balance.text) ?? '0',
        openingDate: _openingDate,
      ),
    );
    return 'Cadastro salvo.';
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(switch (widget.cash) {
        true => 'Novo caixa',
        false => 'Novo banco',
        null => 'Novo caixa ou banco',
      }),
    ),
    body: FormBody(
      onSubmit: _save,
      children: [
        NameField(
          controller: _name,
          hint: widget.cash == true
              ? 'Por exemplo, Caixa da loja.'
              : 'Por exemplo, o nome do banco.',
        ),
        if (widget.cash != true)
          OptionField(
            label: 'Tipo',
            options: [
              for (final MapEntry(:key, :value) in _kinds.entries)
                if (widget.cash == null || key != 'CASH') Option(id: key, name: value),
            ],
            value: _kind,
            onChanged: (kind) => _kind = kind!,
          ),
        AmountField(
          controller: _balance,
          label: 'Saldo inicial (R\$)',
          hint: 'Quanto havia no começo do dia abaixo. Em branco, vale zero.',
          optional: true,
        ),
        DateField(
          label: 'Data do saldo inicial',
          value: _openingDate,
          last: _today,
          onChanged: (date) => setState(() => _openingDate = date),
        ),
        const Text(
          'Só dá para registrar entradas e saídas a partir desta data. O saldo inicial não pode '
          'ser alterado depois.',
        ),
      ],
    ),
  );
}
