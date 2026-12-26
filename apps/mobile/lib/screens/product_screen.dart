import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/form.dart';

/// Cadastra um produto ou serviço ou, com `product`, muda um que já existe.
class ProductScreen extends StatefulWidget {
  const ProductScreen({
    super.key,
    required this.workspace,
    this.product,
    this.name = '',
    this.price = '',
    this.onCreated,
  });

  final Workspace workspace;
  final Product? product;

  /// O que já foi digitado no orçamento.
  final String name;
  final String price;
  final ValueChanged<Product>? onCreated;

  @override
  State<ProductScreen> createState() => _ProductScreenState();
}

class _ProductScreenState extends State<ProductScreen> {
  late final _name = TextEditingController(text: widget.product?.name ?? widget.name);
  late final _price = TextEditingController(
    text: switch (widget.product) {
      null => widget.price,
      Product(:final price?) => typedAmount(price),
      _ => '',
    },
  );
  late bool _isService = widget.product?.isService ?? false;
  bool _archived = false;

  @override
  void dispose() {
    _name.dispose();
    _price.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final name = _name.text.trim();
    final price = parsePrice(_price.text);
    if (widget.product case final product?) {
      final sent = await widget.workspace.editProduct(
        product,
        name: name,
        isService: _isService,
        price: price,
        archived: _archived,
      );
      return savedMessage('Cadastro salvo.', sent: sent);
    }
    final (product, sent) = await widget.workspace.createProduct(
      name: name,
      isService: _isService,
      price: price,
    );
    widget.onCreated?.call(product);
    return savedMessage('Cadastro salvo.', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(widget.product == null ? 'Novo produto ou serviço' : 'Editar produto ou serviço'),
    ),
    body: FormBody(
      onSubmit: _save,
      children: [
        SegmentedButton(
          segments: const [
            ButtonSegment(value: false, label: Text('Produto')),
            ButtonSegment(value: true, label: Text('Serviço')),
          ],
          selected: {_isService},
          onSelectionChanged: (chosen) => setState(() => _isService = chosen.single),
        ),
        NameField(
          controller: _name,
          hint: 'Como aparece no orçamento para o cliente.',
          maxLength: 140,
          capitalization: TextCapitalization.sentences,
        ),
        TextFormField(
          controller: _price,
          decoration: const InputDecoration(
            labelText: 'Preço em reais, se tiver',
            helperText: 'Deixe em branco se o preço muda a cada venda.',
            helperMaxLines: 2,
          ),
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          maxLength: 24,
          buildCounter: noCounter,
          validator: (value) => (value ?? '').trim().isNotEmpty && parsePrice(value!) == null
              ? 'Informe o preço com vírgula nos centavos, por exemplo 45,90.'
              : null,
        ),
        if (widget.product != null)
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Não vendo mais'),
            subtitle: const Text('Sai da lista. Para voltar a vender, reative no site.'),
            value: _archived,
            onChanged: (archived) => setState(() => _archived = archived),
          ),
      ],
    ),
  );
}
