import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../format.dart';
import 'choice_list.dart';

/// De onde o dinheiro saiu ou para onde foi, com as mesmas opções da web.
enum Origin {
  cash('Caixa', 'Dinheiro', 'Dinheiro'),
  bank('Banco', 'Pix, débito ou transferência', 'Pix, transferência ou depósito'),
  card('Cartão de crédito', 'Paga na fatura', ''),
  later('Ainda não paguei', 'Boleto, conta fixa ou fiado', 'Fiado, a prazo ou todo mês');

  const Origin(this._label, this._expenseHint, this._incomeHint);

  final String _label;
  final String _expenseHint;
  final String _incomeHint;

  static List<Origin> of(Kind kind) =>
      kind == Kind.expense ? values : values.where((origin) => origin != card).toList();

  String label(Kind kind) => this == later && kind == Kind.income ? 'Ainda não recebi' : _label;

  String hint(Kind kind) => kind == Kind.expense ? _expenseHint : _incomeHint;
}

class OriginField extends StatelessWidget {
  const OriginField({super.key, required this.kind, required this.value, required this.onChanged});

  final Kind kind;
  final Origin value;
  final ValueChanged<Origin> onChanged;

  @override
  Widget build(BuildContext context) => ChoiceList(
    label: kind == Kind.expense ? 'De onde sai o dinheiro?' : 'Onde entra o dinheiro?',
    choices: Origin.of(kind),
    title: (origin) => origin.label(kind),
    hint: (origin) => origin.hint(kind),
    value: value,
    onChanged: onChanged,
  );
}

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
