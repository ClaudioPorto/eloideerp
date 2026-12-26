import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../stock.dart';
import '../widgets/choice_fields.dart';
import '../widgets/choice_list.dart';
import '../widgets/form.dart';

/// Cadastra um produto, serviço ou ingrediente ou, com `product`, muda um que já existe.
class ProductScreen extends StatefulWidget {
  const ProductScreen({
    super.key,
    required this.workspace,
    this.product,
    this.type,
    this.name = '',
    this.price = '',
    this.onCreated,
  });

  final Workspace workspace;
  final Product? product;

  /// O que cadastrar. Sem ele, a pessoa escolhe.
  final ProductKind? type;

  /// O que já foi digitado no orçamento.
  final String name;
  final String price;
  final ValueChanged<Product>? onCreated;

  @override
  State<ProductScreen> createState() => _ProductScreenState();
}

class _ProductScreenState extends State<ProductScreen> {
  late final _choices = Choices(widget.workspace);
  late final _name = TextEditingController(text: widget.product?.name ?? widget.name);
  late final _price = TextEditingController(
    text: switch (widget.product) {
      null => widget.price,
      Product(:final price?) => typedAmount(price),
      _ => '',
    },
  );
  late final _minStock = TextEditingController(
    text: switch (widget.product?.minStock) {
      final minStock? => formatQuantity(minStock),
      null => '',
    },
  );
  late ProductKind _type = widget.product?.type ?? widget.type ?? ProductKind.product;
  late Unit _unit = widget.product?.unit ?? Unit.unit;
  late String? _supplierId = widget.product?.supplier?.id;
  bool _archived = false;

  @override
  void initState() {
    super.initState();
    if (widget.product?.supplier case final supplier?) Choices.keep(_choices.contacts, supplier);
  }

  @override
  void dispose() {
    _name.dispose();
    _price.dispose();
    _minStock.dispose();
    super.dispose();
  }

  bool get _isService => _type == ProductKind.service;
  bool get _isIngredient => _type == ProductKind.ingredient;
  String get _measure => _unit.measures.first.label;

  Future<String> _save() async {
    final ProductData data = (
      name: _name.text.trim(),
      type: _type,
      price: _isIngredient ? null : parsePrice(_price.text),
      unit: _isService ? Unit.unit : _unit,
      minStock: _isService ? null : parseQuantity(_minStock.text),
      supplierId: _isService ? null : _supplierId,
    );
    if (widget.product case final product?) {
      final sent = await widget.workspace.editProduct(product, data, archived: _archived);
      return savedMessage('Cadastro salvo.', sent: sent);
    }
    final (product, sent) = await widget.workspace.createProduct(data);
    widget.onCreated?.call(product);
    return savedMessage('Cadastro salvo.', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(switch (widget) {
        ProductScreen(product: _?) => 'Editar cadastro',
        ProductScreen(type: ProductKind.ingredient) => 'Novo ingrediente ou material',
        _ => 'Novo cadastro',
      }),
    ),
    body: FormBody(
      onSubmit: _save,
      children: [
        if (widget.type == null)
          ChoiceList(
            label: 'O que é?',
            choices: ProductKind.values,
            title: (type) =>
                type == ProductKind.ingredient ? 'Ingrediente ou material' : type.label,
            hint: (type) => type == ProductKind.ingredient ? 'Você usa para fazer' : null,
            value: _type,
            onChanged: (type) => setState(() => _type = type),
          ),
        NameField(
          controller: _name,
          hint: _isIngredient ? null : 'Como aparece no orçamento para o cliente.',
          maxLength: 140,
          capitalization: TextCapitalization.sentences,
        ),
        if (!_isService)
          DropdownButtonFormField<Unit>(
            initialValue: _unit,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: _isIngredient ? 'Medido em' : 'Vendido por',
              helperText: 'Não muda depois que tiver estoque ou receita.',
            ),
            items: [
              for (final unit in Unit.values) DropdownMenuItem(value: unit, child: Text(unit.name)),
            ],
            onChanged: (unit) => setState(() => _unit = unit!),
          ),
        if (!_isIngredient)
          TextFormField(
            controller: _price,
            decoration: InputDecoration(
              labelText: _isService || _unit == Unit.unit
                  ? 'Preço em reais, se tiver'
                  : 'Preço em reais por $_measure, se tiver',
              helperText: 'Deixe em branco se o preço muda a cada venda.',
            ),
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            textInputAction: TextInputAction.next,
            maxLength: 24,
            buildCounter: noCounter,
            validator: (value) => (value ?? '').trim().isNotEmpty && parsePrice(value!) == null
                ? 'Informe o preço com vírgula nos centavos, por exemplo 45,90.'
                : null,
          ),
        if (!_isService) ...[
          TextFormField(
            controller: _minStock,
            decoration: InputDecoration(
              labelText: 'Quantidade do aviso, se quiser',
              helperText: 'Avisa quando o estoque chegar a ela.',
              suffixText: _measure,
            ),
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            maxLength: 10,
            buildCounter: noCounter,
            validator: (value) => (value ?? '').trim().isNotEmpty && parseQuantity(value!) == null
                ? 'Informe a quantidade, como 2 ou 1,5, ou deixe em branco.'
                : null,
          ),
          ContactField(
            choices: _choices,
            role: ContactRole.supplier,
            value: _supplierId,
            onChanged: (id) => setState(() => _supplierId = id),
          ),
        ],
        if (widget.product != null)
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(_isIngredient ? 'Não uso mais' : 'Não vendo mais'),
            subtitle: const Text('Sai da lista. Para voltar, reative no site.'),
            value: _archived,
            onChanged: (archived) => setState(() => _archived = archived),
          ),
      ],
    ),
  );
}
