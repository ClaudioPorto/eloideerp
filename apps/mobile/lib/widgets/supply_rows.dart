import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../screens/product_screen.dart';
import 'measure_field.dart';

/// O mesmo limite da API.
const _maxRows = 50;

/// Linha de uma ficha técnica ou de um pedido de compra: o que é e quanto.
class SupplyRow {
  SupplyRow([this.product, this.input]) : assert((product == null) == (input == null));

  Product? product;
  MeasureInput? input;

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
    required this.start,
    this.newType,
    this.onChanged,
    this.hint,
    this.check,
    this.notes,
  });

  final Workspace workspace;
  final List<Product> options;
  final List<SupplyRow> rows;

  /// "Insumo" ou "Item".
  final String itemLabel;
  final String productLabel;

  /// O campo de quantidade, vazio, de um produto que acabou de ser escolhido.
  final MeasureInput Function(Product product) start;

  /// O tipo de um cadastro novo. Sem ele, a pessoa escolhe.
  final ProductKind? newType;
  final VoidCallback? onChanged;

  /// Dica da quantidade.
  final String? Function(Product product)? hint;

  /// O que há de errado com a quantidade de uma linha.
  final String? Function(SupplyRow row, String quantity)? check;

  /// O que a quantidade digitada quer dizer, abaixo dela.
  final List<Widget> Function(SupplyRow row)? notes;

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
        ..input = widget.start(product);
    });
    widget.onChanged?.call();
    _disposeLater(old);
  }

  void _disposeLater(MeasureInput? input) => disposeLater([?input]);

  void _changed(VoidCallback change) {
    setState(change);
    widget.onChanged?.call();
  }

  void _create(SupplyRow row) => Navigator.of(context).push<String>(
    MaterialPageRoute(
      builder: (_) => ProductScreen(
        workspace: widget.workspace,
        type: widget.newType,
        forSale: false,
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
            onPressed: () => _changed(() => widget.rows.add(SupplyRow())),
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
                      _changed(() => widget.rows.removeAt(index));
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
            if (row.input case final input?) ...[
              MeasureField(
                key: ObjectKey(input),
                label: 'Quantidade',
                input: input,
                hint: widget.hint?.call(row.product!),
                check: (quantity) => widget.check?.call(row, quantity),
                onChanged: () => _changed(() {}),
              ),
              ...?widget.notes?.call(row),
            ] else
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
