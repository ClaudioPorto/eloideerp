import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../stock.dart';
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

  /// Sem saldo ainda, o primeiro passo é dizer quanto tem.
  late StockChange _change = widget.product.stock == null ? StockChange.count : StockChange.entry;
  late MeasureInput _amount = _input();

  /// O que chega pode ser contado em caixas; o que se conta ou se perde, não.
  MeasureInput _input() => MeasureInput(
    _change == StockChange.entry ? entryMeasures(widget.product) : measuresOf(widget.product.unit),
  );

  void _choose(StockChange change) {
    disposeLater([_amount]);
    setState(() {
      _change = change;
      _amount = _input();
    });
  }

  /// Quanto entra, quando a medida não é a do estoque.
  String? get _converted =>
      measuresOf(widget.product.unit).any((measure) => measure.label == _amount.measure)
      ? null
      : _amount.positive;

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
          onChanged: _choose,
        ),
        MeasureField(
          key: ObjectKey(_amount),
          label: _change.question,
          input: _amount,
          allowsZero: _change == StockChange.count,
          onChanged: () => setState(() {}),
        ),
        if (_converted case final converted?)
          Text('Entra no estoque: ${formatStock(converted, widget.product.unit)}.'),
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
