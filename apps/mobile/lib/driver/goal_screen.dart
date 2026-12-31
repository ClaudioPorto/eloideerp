import 'package:material_ui/material_ui.dart';

import '../api/workspace.dart';
import '../format.dart';
import '../widgets/form.dart';
import 'shift.dart';

/// Quanto a pessoa quer ganhar e em quantos dias. As contas vêm do que já está cadastrado.
class GoalScreen extends StatefulWidget {
  const GoalScreen({super.key, required this.workspace, required this.goal});

  final Workspace workspace;
  final Goal goal;

  @override
  State<GoalScreen> createState() => _GoalScreenState();
}

class _GoalScreenState extends State<GoalScreen> {
  late final _income = TextEditingController(
    text: switch (widget.goal.monthlyIncome) {
      final income? => typedAmount(income),
      null => '',
    },
  );
  late final _days = TextEditingController(text: '${widget.goal.daysPerMonth ?? ''}');

  @override
  void dispose() {
    _income.dispose();
    _days.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final sent = await widget.workspace.setGoal(
      monthlyIncome: parsePrice(_income.text)!,
      daysPerMonth: int.parse(_days.text.trim()),
    );
    return savedMessage('Meta salva.', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Meta do dia')),
    body: FormBody(
      onSubmit: _save,
      children: [
        Text(
          'Suas contas somam ${formatReais(widget.goal.monthlyBills)} por mês. São as contas fixas, '
          'os custos do ano do veículo e os encargos do seu salário, cadastrados no EloideERP.',
        ),
        TextFormField(
          controller: _income,
          autofocus: true,
          decoration: const InputDecoration(
            labelText: r'Quanto quer ganhar por mês (R$)',
            helperText: 'O que sobra para você, depois das contas.',
          ),
          style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w600),
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          textInputAction: TextInputAction.next,
          maxLength: 24,
          buildCounter: noCounter,
          validator: (value) => parsePrice(value ?? '') == null
              ? 'Informe o valor com vírgula nos centavos, por exemplo 4.000,00.'
              : null,
        ),
        TextFormField(
          controller: _days,
          decoration: const InputDecoration(labelText: 'Quantos dias trabalha por mês'),
          keyboardType: TextInputType.number,
          maxLength: 2,
          buildCounter: noCounter,
          validator: (value) => switch (int.tryParse((value ?? '').trim())) {
            final days? when days >= 1 && days <= 31 => null,
            _ => 'Informe de 1 a 31 dias.',
          },
        ),
      ],
    ),
  );
}
