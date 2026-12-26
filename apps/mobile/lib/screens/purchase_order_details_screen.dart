import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../purchases.dart';
import '../widgets/cards.dart';
import '../widgets/expected_total.dart';
import '../widgets/message.dart';
import '../widgets/record_actions.dart';
import 'purchase_receipt_screen.dart';

/// Um pedido de compra que ainda não chegou.
class PurchaseOrderDetailsScreen extends StatefulWidget {
  const PurchaseOrderDetailsScreen({super.key, required this.workspace, required this.order});

  final Workspace workspace;
  final PurchaseOrder order;

  @override
  State<PurchaseOrderDetailsScreen> createState() => _PurchaseOrderDetailsScreenState();
}

class _PurchaseOrderDetailsScreenState extends State<PurchaseOrderDetailsScreen>
    with RecordActions {
  void _cancel() => confirmAndRecord(
    title: 'Cancelar o pedido?',
    text: 'O estoque não muda. Se você já enviou ao fornecedor, avise-o também.',
    action: 'Cancelar pedido',
    record: () => widget.workspace.cancelPurchaseOrder(widget.order),
    done: 'Pedido cancelado.',
  );

  @override
  Widget build(BuildContext context) {
    final PurchaseOrder(:name, :supplier, :items, :notes, :date, :freight) = widget.order;
    final total = orderedTotal(items);
    return Scaffold(
      appBar: AppBar(title: Text(name)),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 12,
              children: [
                Section(
                  title: supplier?.name ?? 'Sem fornecedor definido',
                  note: notes,
                  children: [
                    Text(
                      ['Data: ${formatDate(date)}', if (widget.order.unsent) unsentNote].join('\n'),
                    ),
                    for (final item in items)
                      ItemLine(item.name, formatOrdered(item.quantity, item.unit, item.package)),
                  ],
                ),
                // É só para a pessoa: não vai no pedido do fornecedor.
                if (total != null) ExpectedTotal(total, freight: freight),
                if (error case final error?) FormError(error),
                Builder(
                  builder: (button) => FilledButton.icon(
                    onPressed: sending
                        ? null
                        : () => share(
                            button,
                            subject: name,
                            text: widget.order.text(widget.workspace.companyName),
                          ),
                    icon: const Icon(Icons.send_outlined),
                    label: const Text('Enviar ao fornecedor'),
                  ),
                ),
                OutlinedButton(
                  onPressed: sending
                      ? null
                      : () => openAndClose(
                          PurchaseReceiptScreen(workspace: widget.workspace, order: widget.order),
                        ),
                  child: const Text('A compra chegou'),
                ),
                TextButton(
                  onPressed: sending ? null : _cancel,
                  child: Text(sending ? 'Salvando…' : 'Cancelar o pedido'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
