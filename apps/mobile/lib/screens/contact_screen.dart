import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../widgets/form.dart';

/// Novo cliente ou fornecedor. Quem confere documento, e-mail e telefone é a API.
class ContactScreen extends StatefulWidget {
  const ContactScreen({super.key, required this.workspace, required this.onCreated});

  final Workspace workspace;
  final ValueChanged<Option> onCreated;

  @override
  State<ContactScreen> createState() => _ContactScreenState();
}

class _ContactScreenState extends State<ContactScreen> {
  final _name = TextEditingController();
  final _document = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();

  @override
  void dispose() {
    for (final controller in [_name, _document, _phone, _email]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<String> _save() async {
    widget.onCreated(
      await widget.workspace.createContact(
        name: _name.text.trim(),
        document: _document.text,
        phone: _phone.text,
        email: _email.text,
      ),
    );
    return 'Cadastro salvo.';
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Novo cliente ou fornecedor')),
    body: FormBody(
      onSubmit: _save,
      children: [
        TextFormField(
          controller: _name,
          autofocus: true,
          decoration: const InputDecoration(labelText: 'Nome'),
          textCapitalization: TextCapitalization.words,
          textInputAction: TextInputAction.next,
          maxLength: 120,
          buildCounter: noCounter,
          validator: (value) => (value ?? '').trim().isEmpty ? 'Informe o nome.' : null,
        ),
        TextFormField(
          controller: _document,
          // O CNPJ pode ter letras.
          decoration: const InputDecoration(labelText: 'CPF ou CNPJ, se tiver'),
          textCapitalization: TextCapitalization.characters,
          textInputAction: TextInputAction.next,
          autocorrect: false,
          maxLength: 24,
          buildCounter: noCounter,
        ),
        TextFormField(
          controller: _phone,
          decoration: const InputDecoration(labelText: 'Telefone com DDD, se tiver'),
          keyboardType: TextInputType.phone,
          textInputAction: TextInputAction.next,
          maxLength: 24,
          buildCounter: noCounter,
        ),
        TextFormField(
          controller: _email,
          decoration: const InputDecoration(labelText: 'E-mail, se tiver'),
          keyboardType: TextInputType.emailAddress,
          autocorrect: false,
          maxLength: 254,
          buildCounter: noCounter,
        ),
      ],
    ),
  );
}
