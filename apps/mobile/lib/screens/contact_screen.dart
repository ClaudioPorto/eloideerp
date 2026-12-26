import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/form.dart';

/// Novo cliente ou fornecedor. Quem confere documento, e-mail e telefone é a API.
class ContactScreen extends StatefulWidget {
  const ContactScreen({
    super.key,
    required this.workspace,
    required this.onCreated,
    this.supplier = false,
  });

  final Workspace workspace;
  final ValueChanged<Contact> onCreated;

  /// Pergunta também o que só um fornecedor tem.
  final bool supplier;

  @override
  State<ContactScreen> createState() => _ContactScreenState();
}

class _ContactScreenState extends State<ContactScreen> {
  final _name = TextEditingController();
  final _document = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _minOrder = TextEditingController();
  final _freight = TextEditingController();

  @override
  void dispose() {
    for (final controller in [_name, _document, _phone, _email, _minOrder, _freight]) {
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
        minOrder: parsePrice(_minOrder.text),
        freight: parsePrice(_freight.text),
      ),
    );
    return 'Cadastro salvo.';
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.supplier ? 'Novo fornecedor' : 'Novo cliente ou fornecedor')),
    body: FormBody(
      onSubmit: _save,
      children: [
        NameField(controller: _name, maxLength: 120),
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
        if (widget.supplier) ...[
          PriceField(
            controller: _minOrder,
            label: 'Pedido mínimo em reais, se tiver',
            hint: 'O menor valor de compra que ele aceita.',
          ),
          PriceField(
            controller: _freight,
            label: 'Frete em reais, se tiver',
            hint: 'Quanto ele cobra para entregar cada compra.',
          ),
        ],
      ],
    ),
  );
}
