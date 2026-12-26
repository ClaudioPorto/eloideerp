import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../widgets/choice_list.dart';
import '../widgets/form.dart';
import '../widgets/measure_field.dart';

/// Registra o que chegou, o que saiu ou quanto há de verdade.
class StockScreen extends StatefulWidget {
  const StockScreen({super.key, required this.workspace, required this.product});

  final Workspace workspace;
  final Product product;

  @override
  State<StockScreen> createState() => _StockScreenState();
}

class _StockScreenState extends State<StockScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não conta duas vezes.
  final _id = const Uuid().v4();
  final _note = TextEditingController();
  late final _amount = MeasureInput(widget.product.unit);

  /// Sem saldo ainda, o primeiro passo é dizer quanto tem.
  late StockChange _change = widget.product.stock == null ? StockChange.count : StockChange.entry;

  @override
  void dispose() {
    _note.dispose();
    _amount.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final sent = await widget.workspace.moveStock(
      widget.product,
      _change,
      id: _id,
      quantity: _amount.quantity!,
      note: _note.text.trim(),
    );
    return savedMessage('Estoque atualizado.', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Atualizar estoque')),
    body: FormBody(
      onSubmit: _save,
      children: [
        Text(
          widget.product.name,
          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
        ),
        ChoiceList(
          label: 'O que aconteceu?',
          choices: StockChange.values,
          title: (change) => change.label,
          hint: (change) => change.hint,
          value: _change,
          onChanged: (change) => setState(() => _change = change),
        ),
        MeasureField(
          label: _change.question,
          input: _amount,
          allowsZero: _change == StockChange.count,
          onChanged: () {},
        ),
        TextFormField(
          controller: _note,
          decoration: const InputDecoration(labelText: 'Observação, se quiser'),
          textCapitalization: TextCapitalization.sentences,
          maxLength: 140,
          buildCounter: noCounter,
        ),
      ],
    ),
  );
}
