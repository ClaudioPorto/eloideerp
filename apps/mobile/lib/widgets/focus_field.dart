import 'package:material_ui/material_ui.dart' hide Focus;

import '../purchases.dart';

/// O que pesa mais ao comprar: preço ou qualidade.
class FocusField extends StatelessWidget {
  const FocusField({
    super.key,
    required this.label,
    required this.value,
    required this.onChanged,
    this.none,
  });

  final String label;
  final Focus? value;
  final ValueChanged<Focus?> onChanged;

  /// Texto da opção de não escolher por preço nem por qualidade. Sem ele, a opção não aparece.
  final String? none;

  @override
  Widget build(BuildContext context) => DropdownButtonFormField<Focus?>(
    initialValue: value,
    isExpanded: true,
    decoration: InputDecoration(labelText: label),
    items: [
      if (none case final none?) DropdownMenuItem(child: Text(none)),
      for (final focus in Focus.values) DropdownMenuItem(value: focus, child: Text(focus.label)),
    ],
    onChanged: onChanged,
  );
}
