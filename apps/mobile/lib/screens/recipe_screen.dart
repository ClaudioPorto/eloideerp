import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../stock.dart';
import '../widgets/form.dart';
import '../widgets/measure_field.dart';
import '../widgets/message.dart';
import '../widgets/record_actions.dart';
import '../widgets/supply_rows.dart';

/// Monta ou muda a ficha técnica: o que um produto ou serviço leva e quanto.
class RecipeScreen extends StatefulWidget {
  const RecipeScreen({super.key, required this.workspace, required this.product});

  final Workspace workspace;
  final Product product;

  @override
  State<RecipeScreen> createState() => _RecipeScreenState();
}

class _RecipeScreenState extends State<RecipeScreen> with RecordActions {
  late final _recipe = widget.product.recipe;
  late final _makes = MeasureInput.of(widget.product.unit, _recipe?.makes ?? '1');

  /// O que já está na ficha continua nela, mesmo arquivado depois.
  late final _options = [
    for (final option in widget.workspace.catalog)
      if (option.id != widget.product.id &&
          (!option.archived ||
              (_recipe?.items.any((item) => item.productId == option.id) ?? false)))
        option,
  ];
  late final _rows = [
    for (final item in _recipe?.items ?? const <Need>[])
      if (_options.where((option) => option.id == item.productId).firstOrNull case final option?)
        SupplyRow(option, _input(option, item.quantity))
      else
        SupplyRow(),
    if (_recipe == null) SupplyRow(),
  ];

  static MeasureInput _input(Product product, [String? quantity]) => MeasureInput(
    recipeMeasures(product),
    start: quantity == null ? null : toRecipeMeasured(quantity, product),
    decimals: 6,
  );

  @override
  void dispose() {
    _makes.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final sent = await widget.workspace.saveRecipe(widget.product, (
      makes: _makes.quantity!,
      items: [
        for (final row in _rows) (productId: row.product!.id, quantity: row.input!.quantity!),
      ],
    ));
    return savedMessage('Ficha técnica salva.', sent: sent);
  }

  void _remove() => confirmAndRecord(
    title: 'Apagar a ficha técnica?',
    text: '${widget.product.name} continua no cadastro, e o estoque não muda.',
    action: 'Apagar',
    record: () => widget.workspace.removeRecipe(widget.product),
    done: 'Ficha técnica apagada.',
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Ficha técnica'),
      actions: [
        if (_recipe != null)
          IconButton(
            tooltip: 'Apagar ficha técnica',
            icon: const Icon(Icons.delete_outline),
            onPressed: sending ? null : _remove,
          ),
      ],
    ),
    body: FormBody(
      enabled: !sending,
      onSubmit: _save,
      children: [
        if (error case final error?) FormError(error),
        Text(
          widget.product.name,
          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
        ),
        MeasureField(
          label: switch (widget.product) {
            Product(type: ProductKind.product) => 'Quanto esta ficha faz?',
            Product(unit: Unit.unit) => 'Para quantos serviços?',
            _ => 'Esta ficha é para quanto?',
          },
          input: _makes,
          onChanged: () {},
        ),
        SupplyRows(
          workspace: widget.workspace,
          options: _options,
          rows: _rows,
          itemLabel: 'Insumo',
          productLabel: 'O que ela leva',
          start: _input,
          hint: (product) => product.unit.isWhole && !product.isService
              ? 'Do estoque sai a unidade inteira, mesmo que a ficha use só uma parte.'
              : null,
        ),
      ],
    ),
  );
}
