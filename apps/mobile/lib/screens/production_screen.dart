import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../stock.dart';
import '../widgets/form.dart';
import '../widgets/measure_field.dart';
import '../widgets/shortage_notice.dart';

/// Registra o que foi feito. Se faltar ingrediente, avisa antes, mas deixa registrar.
class ProductionScreen extends StatefulWidget {
  const ProductionScreen({super.key, required this.workspace, required this.product});

  final Workspace workspace;

  /// Tem ficha técnica.
  final Product product;

  @override
  State<ProductionScreen> createState() => _ProductionScreenState();
}

class _ProductionScreenState extends State<ProductionScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não produz duas vezes.
  final _id = const Uuid().v4();
  late final _recipe = widget.product.recipe!;
  late final _amount = MeasureInput.of(widget.product.unit, _recipe.makes);
  late final _possible = canMake(widget.workspace.catalog, _recipe);

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final sent = await widget.workspace.produce(
      widget.product,
      id: _id,
      quantity: _amount.quantity!,
    );
    return savedMessage('Produção registrada.', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Registrar produção')),
    body: FormBody(
      submitLabel: 'Registrar',
      onSubmit: _save,
      children: [
        Text(
          widget.product.name,
          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
        ),
        MeasureField(label: 'Quanto você fez?', input: _amount, onChanged: () => setState(() {})),
        if (_possible case final possible?)
          Text(
            isZero(possible)
                ? 'O que você tem no estoque não dá para fazer nada agora.'
                : 'Com o que você tem no estoque, dá para fazer '
                      '${formatStock(possible, widget.product.unit)}.',
          ),
        if (_amount.quantity case final quantity?)
          ShortageNotice(
            sync: widget.workspace.sync,
            title: 'Falta para essa quantidade',
            demands: recipeNeeds(_recipe, quantity),
            reason: 'fazer ${widget.product.name}',
            note: 'Você pode registrar mesmo assim.',
          ),
      ],
    ),
  );
}
