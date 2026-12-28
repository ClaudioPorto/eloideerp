import 'package:material_ui/material_ui.dart' hide Focus;

import '../api/models.dart';
import '../format.dart';
import '../offline/sync_service.dart';
import '../purchases.dart';
import '../stock.dart';
import '../vehicles.dart';
import '../widgets/cards.dart';
import '../widgets/expected_total.dart';
import '../widgets/focus_field.dart';
import '../widgets/open_form.dart';
import 'purchase_order_details_screen.dart';
import 'purchase_order_screen.dart';

/// O que o sistema sugere comprar, um pedido por fornecedor, e o que ainda vai chegar.
class PurchasesScreen extends StatefulWidget {
  const PurchasesScreen({super.key, required this.sync, this.demands = const [], this.reason});

  final SyncService sync;

  /// O que um orçamento ou uma produção ainda vai gastar.
  final List<Need> demands;

  /// Completa "o que você precisa para".
  final String? reason;

  @override
  State<PurchasesScreen> createState() => _PurchasesScreenState();
}

class _PurchasesScreenState extends State<PurchasesScreen> {
  /// Sem ele, cada item vai para o fornecedor principal.
  Focus? _focus;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Compras')),
    body: ListenableBuilder(
      listenable: widget.sync,
      builder: (context, _) {
        final PurchasesScreen(:sync, :demands, :reason) = widget;
        final workspace = sync.workspace;
        final (orders: suggested, :productions) = replenish(
          workspace?.catalog ?? const [],
          [
            ...demands,
            // As trocas que estão perto também tiram do estoque.
            ...partNeeds(workspace?.vehicles ?? const []),
          ],
          _focus,
          {for (final contact in workspace?.contacts ?? const <Contact>[]) contact.id},
        );
        final open = workspace?.purchaseOrders ?? const <PurchaseOrder>[];
        Contact? contactOf(SuggestedOrder order) =>
            workspace?.contacts.where((contact) => contact.id == order.supplier?.id).firstOrNull;
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const Text(
              'O sistema monta os pedidos com o que falta e com o que a previsão pede. Você confere, '
              'muda o que quiser e envia ao fornecedor.',
            ),
            if (reason case final reason?) ...[
              const SizedBox(height: 12),
              Text('Já conta o que você precisa para $reason.'),
            ],
            if (productions.isNotEmpty) ...[
              const SizedBox(height: 12),
              Text(
                'Já conta o que você vai gastar para fazer ${[for (final (:product, :quantity) in productions) quantity == null ? product.name : '${product.name} (${formatStock(quantity, product.unit)})'].join(', ')}.',
              ),
            ],
            const SizedBox(height: 16),
            if (suggested.isNotEmpty) ...[
              FocusField(
                label: 'De quem comprar cada item?',
                none: 'Do fornecedor principal',
                value: _focus,
                onChanged: (focus) => setState(() => _focus = focus),
              ),
              const SizedBox(height: 16),
            ],
            if (suggested.isEmpty)
              const Section(
                title: 'Para comprar agora',
                children: [
                  Text(
                    'Nada faltando. Os avisos usam o estoque que você informou em “Produtos e '
                    'estoque”.',
                  ),
                ],
              ),
            for (final order in suggested) ...[
              Section(
                title: order.supplier?.name ?? 'Sem fornecedor definido',
                children: [
                  for (final (:product, :offer, :quantity) in order.items)
                    ItemLine(
                      product.name,
                      quantity == null
                          ? 'Diga quanto'
                          : formatOrdered(quantity, product.unit, offer?.package),
                    ),
                  if (suggestedTotal(order.items) case final total?)
                    ExpectedTotal(
                      total,
                      freight: contactOf(order)?.freight,
                      minOrder: contactOf(order)?.minOrder,
                    ),
                  FilledButton(
                    onPressed: () => openForm(
                      context,
                      sync,
                      (workspace) => PurchaseOrderScreen(workspace: workspace, suggested: order),
                    ),
                    child: const Text('Conferir o pedido'),
                  ),
                ],
              ),
              const SizedBox(height: 16),
            ],
            OutlinedButton.icon(
              onPressed: () =>
                  openForm(context, sync, (workspace) => PurchaseOrderScreen(workspace: workspace)),
              icon: const Icon(Icons.add),
              label: const Text('Fazer outro pedido'),
            ),
            const SizedBox(height: 16),
            Section(
              title: 'Esperando chegar',
              note: open.isEmpty
                  ? 'Nenhum pedido em aberto.'
                  : 'Toque em um para enviar ao fornecedor ou dizer que chegou.',
              children: [
                for (final order in open)
                  Item(
                    title: [order.name, ?order.supplier?.name].join(', '),
                    detail: [
                      order.items.map((item) => item.name).join(', '),
                      'Feito em ${formatDate(order.date)}',
                      if (order.unsent) unsentNote,
                    ].join('\n'),
                    onTap: () => openForm(
                      context,
                      sync,
                      (workspace) => PurchaseOrderDetailsScreen(workspace: workspace, order: order),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 16),
            const Text(
              'Os que já chegaram e os cancelados ficam no site, onde também dá para imprimir ou '
              'salvar em PDF.',
              style: TextStyle(fontSize: 13),
            ),
          ],
        );
      },
    ),
  );
}
