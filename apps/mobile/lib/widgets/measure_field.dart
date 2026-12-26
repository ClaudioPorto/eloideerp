import 'package:material_ui/material_ui.dart';

import '../stock.dart';
import 'form.dart';

/// Quantidade sendo digitada, com a medida ao lado, como 250 e "g".
class MeasureInput {
  MeasureInput(this.unit, [String? quantity]) : number = TextEditingController() {
    final start = quantity == null ? null : toMeasured(quantity, unit);
    number.text = start?.number ?? '';
    measure = start?.measure ?? unit.measures.first.label;
  }

  final Unit unit;
  final TextEditingController number;
  late String measure;

  /// Na unidade do cadastro. `null` enquanto não dá para entender.
  String? get quantity => parseMeasured(number.text, unit, measure);

  void dispose() => number.dispose();
}

class MeasureField extends StatelessWidget {
  const MeasureField({
    super.key,
    required this.label,
    required this.input,
    required this.onChanged,
    this.allowsZero = false,
  });

  final String label;
  final MeasureInput input;
  final VoidCallback onChanged;
  final bool allowsZero;

  @override
  Widget build(BuildContext context) {
    final measures = input.unit.measures;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 12,
      children: [
        Expanded(
          child: TextFormField(
            controller: input.number,
            decoration: InputDecoration(
              labelText: label,
              suffixText: measures.length == 1 ? measures.single.label : null,
            ),
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            textInputAction: TextInputAction.next,
            maxLength: 10,
            buildCounter: noCounter,
            onChanged: (_) => onChanged(),
            validator: (_) => switch (input.quantity) {
              final quantity? when allowsZero || !isZero(quantity) => null,
              _ when allowsZero => 'Informe a quantidade, como 2 ou 1,5, ou 0 se não tem.',
              _ => 'Informe a quantidade, como 2 ou 1,5.',
            },
          ),
        ),
        if (measures.length > 1)
          SizedBox(
            width: 104 * MediaQuery.textScalerOf(context).scale(1).clamp(1, 1.4),
            child: DropdownButtonFormField<String>(
              key: ValueKey(input),
              initialValue: input.measure,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Medida'),
              items: [
                for (final Measure(:label) in measures)
                  DropdownMenuItem(value: label, child: Text(label)),
              ],
              onChanged: (measure) {
                input.measure = measure!;
                onChanged();
              },
            ),
          ),
      ],
    );
  }
}
