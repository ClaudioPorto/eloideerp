import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/workspace.dart';
import '../stock.dart';
import '../widgets/choice_fields.dart';
import '../widgets/form.dart';
import '../widgets/supply_rows.dart';

/// Pedido de compra, que pode começar com o que o sistema sugere. Depois de salvo, não muda.
class PurchaseOrderScreen extends StatefulWidget {
  const PurchaseOrderScreen({super.key, required this.workspace, this.suggested});

  final Workspace workspace;
  final SuggestedOrder? suggested;

  @override
  State<PurchaseOrderScreen> createState() => _PurchaseOrderScreenState();
}

class _PurchaseOrderScreenState extends State<PurchaseOrderScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não pede duas vezes.
  final _id = const Uuid().v4();
  final _notes = TextEditingController();
  late final _choices = Choices(widget.workspace);

  /// O fornecedor principal pode ter sido arquivado depois.
  late String? _supplierId = _choices.contacts
      .where((contact) => contact.id == widget.suggested?.supplier?.id)
      .firstOrNull
      ?.id;
  late final _rows = switch (widget.suggested) {
    final order? => [for (final item in order.items) SupplyRow(item.product, item.quantity)],
    null => [SupplyRow()],
  };

  @override
  void dispose() {
    _notes.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final sent = await widget.workspace.createPurchaseOrder(
      id: _id,
      supplierId: _supplierId,
      notes: _notes.text.trim(),
      items: [for (final row in _rows) row.need],
    );
    return savedMessage(
      'Pedido salvo. Toque nele em “Esperando chegar” para enviar ao fornecedor.',
      sent: sent,
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Novo pedido de compra')),
    body: FormBody(
      submitLabel: 'Salvar pedido',
      onSubmit: _save,
      children: [
        const Text('Confira e salve. Nada é enviado sozinho: depois você manda ao fornecedor.'),
        ContactField(
          choices: _choices,
          role: ContactRole.supplier,
          value: _supplierId,
          onChanged: (id) => setState(() => _supplierId = id),
        ),
        if (widget.suggested?.supplier == null)
          const Text(
            'O fornecedor que você escolher vira o principal dos itens que não têm um, e os '
            'próximos pedidos já vêm com ele.',
            style: TextStyle(fontSize: 13),
          ),
        SupplyRows(
          workspace: widget.workspace,
          options: widget.workspace.supplies,
          rows: _rows,
          itemLabel: 'Item',
          productLabel: 'O que comprar',
        ),
        TextFormField(
          controller: _notes,
          decoration: const InputDecoration(
            labelText: 'Observações, se quiser',
            helperText: 'Vão junto no pedido. Por exemplo, a marca ou o dia da entrega.',
          ),
          textCapitalization: TextCapitalization.sentences,
          minLines: 2,
          maxLines: 6,
          maxLength: 1000,
          buildCounter: noCounter,
        ),
      ],
    ),
  );
}
