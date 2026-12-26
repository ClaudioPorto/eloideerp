import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../screens/product_screen.dart';
import '../stock.dart';
import 'measure_field.dart';

/// O mesmo limite da API.
const _maxRows = 50;

/// Linha de uma ficha técnica ou de um pedido de compra: o que é e quanto.
class SupplyRow {
  SupplyRow([this.product, String? quantity])
    : input = product == null ? null : MeasureInput(product.unit, quantity);

  Product? product;
  MeasureInput? input;

  Need get need => (productId: product!.id, quantity: input!.quantity!);

  void dispose() => input?.dispose();
}

/// Lista de itens, em que cada produto entra uma vez só. Muda `rows` diretamente.
class SupplyRows extends StatefulWidget {
  const SupplyRows({
    super.key,
    required this.workspace,
    required this.options,
    required this.rows,
    required this.itemLabel,
    required this.productLabel,
  });

  final Workspace workspace;
  final List<Product> options;
  final List<SupplyRow> rows;

  /// "Ingrediente" ou "Item".
  final String itemLabel;
  final String productLabel;

  @override
  State<SupplyRows> createState() => _SupplyRowsState();
}

class _SupplyRowsState extends State<SupplyRows> {
  /// Com o que for cadastrado a partir daqui.
  late final _options = [...widget.options];

  @override
  void dispose() {
    for (final row in widget.rows) {
      row.dispose();
    }
    super.dispose();
  }

  void _choose(SupplyRow row, Product product) {
    final old = row.input;
    setState(() {
      row
        ..product = product
        ..input = MeasureInput(product.unit);
    });
    _disposeLater(old);
  }

  /// Os campos ainda estão na tela até ela ser refeita.
  void _disposeLater(MeasureInput? input) =>
      WidgetsBinding.instance.addPostFrameCallback((_) => input?.dispose());

  void _create(SupplyRow row) => Navigator.of(context).push<String>(
    MaterialPageRoute(
      builder: (_) => ProductScreen(
        workspace: widget.workspace,
        type: ProductKind.ingredient,
        onCreated: (product) {
          _options.add(product);
          _choose(row, product);
        },
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final label = widget.itemLabel;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 16,
      children: [
        for (final (index, row) in widget.rows.indexed) _row(index, row),
        if (widget.rows.length < _maxRows)
          OutlinedButton.icon(
            onPressed: () => setState(() => widget.rows.add(SupplyRow())),
            icon: const Icon(Icons.add),
            label: Text('Mais um ${label.toLowerCase()}'),
          ),
      ],
    );
  }

  Widget _row(int index, SupplyRow row) {
    final others = {
      for (final other in widget.rows)
        if (other != row) other.product?.id,
    };
    final options = [
      for (final option in _options)
        if (!others.contains(option.id)) option,
    ];
    final name = '${widget.itemLabel} ${index + 1}';
    return Card(
      // Tirar um item não troca o que foi digitado nos outros.
      key: ObjectKey(row),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 12,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    name,
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                  ),
                ),
                if (widget.rows.length > 1)
                  IconButton(
                    tooltip: 'Tirar ${name.toLowerCase()}',
                    icon: const Icon(Icons.delete_outline),
                    onPressed: () {
                      setState(() => widget.rows.removeAt(index));
                      _disposeLater(row.input);
                    },
                  ),
              ],
            ),
            DropdownButtonFormField<String>(
              // Com outra lista, o campo recomeça com a escolha de agora.
              key: ValueKey(options.map((option) => option.id).join()),
              initialValue: row.product?.id,
              isExpanded: true,
              decoration: InputDecoration(labelText: widget.productLabel),
              items: [
                for (final option in options)
                  DropdownMenuItem(
                    value: option.id,
                    child: Text(option.name, overflow: TextOverflow.ellipsis),
                  ),
              ],
              onChanged: (id) => _choose(row, options.firstWhere((option) => option.id == id)),
              validator: (id) => id == null
                  ? options.isEmpty
                        ? 'Cadastre no botão abaixo.'
                        : 'Escolha uma opção.'
                  : null,
            ),
            if (row.input case final input?)
              MeasureField(
                key: ObjectKey(input),
                label: 'Quantidade',
                input: input,
                onChanged: () {},
              )
            else
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  onPressed: () => _create(row),
                  icon: const Icon(Icons.add),
                  label: const Text('Cadastrar um novo'),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
