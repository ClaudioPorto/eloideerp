import 'package:material_ui/material_ui.dart';

import '../vehicles.dart';
import '../widgets/form.dart';

/// Km do painel.
class OdometerField extends StatelessWidget {
  const OdometerField({
    super.key,
    required this.controller,
    required this.label,
    required this.minimum,
    this.hint,
    this.autofocus = false,
    this.validator,
  });

  final TextEditingController controller;
  final String label;
  final String? hint;

  /// O painel só anda para a frente. A API também recusa, mas sem internet o motivo só chegaria
  /// depois.
  final int minimum;
  final bool autofocus;

  /// Outra conferência, com o km já lido.
  final String? Function(int km)? validator;

  @override
  Widget build(BuildContext context) => TextFormField(
    controller: controller,
    autofocus: autofocus,
    decoration: InputDecoration(labelText: label, helperText: hint),
    style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w600),
    keyboardType: TextInputType.number,
    textInputAction: TextInputAction.next,
    maxLength: 9,
    buildCounter: noCounter,
    validator: (value) => switch (parseKm(value ?? '')) {
      null => 'Informe o km do painel, como 52.300.',
      final km when km < minimum => 'O painel já marcava ${formatKm(minimum)}.',
      final km => validator?.call(km),
    },
  );
}
