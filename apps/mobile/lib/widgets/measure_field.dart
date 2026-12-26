import 'package:material_ui/material_ui.dart';

import '../stock.dart';
import 'form.dart';

/// Quantidade sendo digitada, com a medida ao lado, como 250 e "g".
class MeasureInput {
  /// `decimals` são as casas que cabem na unidade do cadastro: três no estoque e seis na receita.
  MeasureInput(this.measures, {Measured? start, this.decimals = 3})
    : number = TextEditingController(text: start?.number),
      measure = start?.measure ?? measures.first.label;

  /// Nas medidas da unidade.
  MeasureInput.of(Unit unit, [String? quantity])
    : this(measuresOf(unit), start: quantity == null ? null : toMeasured(quantity, unit));

  final List<Measure> measures;
  final int decimals;
  final TextEditingController number;
  String measure;

  bool get isBlank => number.text.trim().isEmpty;

  /// Na unidade do cadastro. `null` enquanto não dá para entender.
  String? get quantity => parseMeasured(number.text, measures, measure, decimals: decimals);

  /// O mesmo, mas `null` também se é zero.
  String? get positive => switch (quantity) {
    final quantity? when !isZero(quantity) => quantity,
    _ => null,
  };

  void dispose() => number.dispose();
}

/// Os campos ainda estão na tela até ela ser refeita.
void disposeLater(Iterable<MeasureInput> inputs) =>
    WidgetsBinding.instance.addPostFrameCallback((_) {
      for (final input in inputs) {
        input.dispose();
      }
    });

class MeasureField extends StatelessWidget {
  const MeasureField({
    super.key,
    required this.label,
    required this.input,
    required this.onChanged,
    this.allowsZero = false,
    this.optional = false,
    this.hint,
    this.check,
  });

  final String label;
  final MeasureInput input;
  final VoidCallback onChanged;
  final bool allowsZero;

  /// Se pode ficar em branco.
  final bool optional;
  final String? hint;

  /// O que há de errado com uma quantidade que dá para entender, ou `null`.
  final String? Function(String quantity)? check;

  @override
  Widget build(BuildContext context) {
    final measures = input.measures;
    // O nome de uma embalagem não cabe ao lado do número.
    final isLong = measures.any((measure) => measure.label.length > 3);
    final number = TextFormField(
      controller: input.number,
      decoration: InputDecoration(
        labelText: label,
        helperText: hint,
        helperMaxLines: 4,
        errorMaxLines: 4,
        suffixText: measures.length == 1 ? measures.single.label : null,
      ),
      keyboardType: const TextInputType.numberWithOptions(decimal: true),
      textInputAction: TextInputAction.next,
      maxLength: 10,
      buildCounter: noCounter,
      onChanged: (_) => onChanged(),
      validator: (_) => switch (input.quantity) {
        _ when optional && input.isBlank => null,
        _ when optional && input.positive == null =>
          'Informe a quantidade, como 2 ou 1,5, ou deixe em branco.',
        final quantity? when allowsZero || !isZero(quantity) => check?.call(quantity),
        _ when allowsZero => 'Informe a quantidade, como 2 ou 1,5, ou 0 se não tem.',
        _ => 'Informe a quantidade, como 2 ou 1,5.',
      },
    );
    if (measures.length == 1) return number;
    final measure = DropdownButtonFormField<String>(
      key: ValueKey(input),
      initialValue: input.measure,
      isExpanded: true,
      decoration: const InputDecoration(labelText: 'Medida'),
      items: [
        for (final Measure(:label) in measures)
          DropdownMenuItem(
            value: label,
            child: Text(label, overflow: TextOverflow.ellipsis),
          ),
      ],
      onChanged: (measure) {
        input.measure = measure!;
        onChanged();
      },
    );
    if (isLong) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [number, measure],
      );
    }
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 12,
      children: [
        Expanded(child: number),
        SizedBox(
          width: 104 * MediaQuery.textScalerOf(context).scale(1).clamp(1, 1.4),
          child: measure,
        ),
      ],
    );
  }
}
