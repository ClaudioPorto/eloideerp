import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../screens/contact_screen.dart';

/// Cliente ou fornecedor, opcional, com a opção de cadastrar um novo.
class ContactField extends StatefulWidget {
  const ContactField({
    super.key,
    required this.workspace,
    required this.contacts,
    required this.onChanged,
  });

  final Workspace workspace;
  final List<Option> contacts;
  final ValueChanged<String?> onChanged;

  @override
  State<ContactField> createState() => _ContactFieldState();
}

class _ContactFieldState extends State<ContactField> {
  late final _contacts = [...widget.contacts];
  String? _value;

  void _add() => Navigator.of(context).push<String>(
    MaterialPageRoute(
      builder: (_) => ContactScreen(
        workspace: widget.workspace,
        onCreated: (contact) {
          setState(() {
            _contacts.add(contact);
            _value = contact.id;
          });
          widget.onChanged(contact.id);
        },
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      if (_contacts.isNotEmpty)
        DropdownButtonFormField<String>(
          // Um cadastro novo já entra escolhido.
          key: ValueKey(_contacts.length),
          initialValue: _value,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Cliente ou fornecedor, se quiser'),
          items: [
            const DropdownMenuItem(child: Text('Não informar')),
            for (final contact in _contacts)
              DropdownMenuItem(
                value: contact.id,
                child: Text(contact.name, overflow: TextOverflow.ellipsis),
              ),
          ],
          onChanged: (id) {
            _value = id;
            widget.onChanged(id);
          },
        ),
      TextButton.icon(
        onPressed: _add,
        icon: const Icon(Icons.person_add_alt),
        label: const Text('Novo cliente ou fornecedor'),
      ),
    ],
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
