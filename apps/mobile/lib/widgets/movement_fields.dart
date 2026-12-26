import 'package:material_ui/material_ui.dart';

import '../format.dart';

int parseInstallments(String text) => int.tryParse(text) ?? 0;

class InstallmentsField extends StatelessWidget {
  const InstallmentsField({
    super.key,
    required this.controller,
    required this.label,
    required this.onChanged,
  });

  final TextEditingController controller;
  final String label;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) => TextFormField(
    controller: controller,
    decoration: InputDecoration(labelText: label, helperText: 'Deixe 1 se não for parcelado.'),
    keyboardType: TextInputType.number,
    onChanged: (_) => onChanged(),
    validator: (value) {
      final count = parseInstallments(value ?? '');
      return count < 1 || count > 60 ? 'Informe de 1 a 60 parcelas.' : null;
    },
  );
}

/// Fatura em que a compra entra. O banco pode registrar a compra em outra; por isso, dá para trocar.
class InvoiceField extends StatelessWidget {
  const InvoiceField({
    super.key,
    required this.first,
    required this.choices,
    required this.value,
    required this.onChanged,
  });

  /// Se é só a primeira de várias parcelas.
  final bool first;

  /// Vencimentos, no formato da API.
  final List<String> choices;
  final String value;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) => DropdownButtonFormField<String>(
    initialValue: value,
    isExpanded: true,
    decoration: InputDecoration(
      labelText: first ? 'Primeira fatura, que vence em' : 'Fatura que vence em',
      helperText: 'Troque se o banco colocou em outra.',
    ),
    items: [
      for (final dueDate in choices)
        DropdownMenuItem(value: dueDate, child: Text(formatDate(dueDate))),
    ],
    onChanged: (dueDate) => onChanged(dueDate!),
  );
}
