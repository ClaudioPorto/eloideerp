import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../widgets/form.dart';

/// Novo cartão de crédito. Não pede o número: ele não é necessário para acompanhar as faturas.
class CardScreen extends StatefulWidget {
  const CardScreen({super.key, required this.workspace, required this.onCreated});

  final Workspace workspace;
  final ValueChanged<CreditCard> onCreated;

  @override
  State<CardScreen> createState() => _CardScreenState();
}

class _CardScreenState extends State<CardScreen> {
  final _name = TextEditingController();
  final _closingDay = TextEditingController();
  final _dueDay = TextEditingController();

  @override
  void dispose() {
    for (final controller in [_name, _closingDay, _dueDay]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<String> _save() async {
    widget.onCreated(
      await widget.workspace.createCard(
        name: _name.text.trim(),
        closingDay: int.parse(_closingDay.text),
        dueDay: int.parse(_dueDay.text),
      ),
    );
    return 'Cartão salvo.';
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Novo cartão')),
    body: FormBody(
      onSubmit: _save,
      children: [
        NameField(
          controller: _name,
          hint: 'Um apelido, como o nome do banco. Não informe o número.',
        ),
        _DayField(label: 'Dia do fechamento', controller: _closingDay),
        _DayField(label: 'Dia do vencimento', controller: _dueDay),
      ],
    ),
  );
}

class _DayField extends StatelessWidget {
  const _DayField({required this.label, required this.controller});

  final String label;
  final TextEditingController controller;

  @override
  Widget build(BuildContext context) => TextFormField(
    controller: controller,
    decoration: InputDecoration(labelText: label, helperText: 'Está na sua fatura.'),
    keyboardType: TextInputType.number,
    textInputAction: TextInputAction.next,
    maxLength: 2,
    buildCounter: noCounter,
    validator: (value) {
      final day = int.tryParse(value ?? '') ?? 0;
      return day < 1 || day > 31 ? 'Informe um dia de 1 a 31.' : null;
    },
  );
}
