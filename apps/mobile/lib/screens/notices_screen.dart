import 'package:material_ui/material_ui.dart';

import '../format.dart';
import '../notices.dart';
import '../offline/sync_service.dart';
import '../widgets/cards.dart';
import '../widgets/open_form.dart';
import 'product_details_screen.dart';
import 'purchase_order_details_screen.dart';
import 'purchase_order_screen.dart';
import 'vehicle_details_screen.dart';
import 'vehicle_log_screen.dart';

/// O que precisa da atenção da pessoa, com a tela que resolve cada um.
class NoticesScreen extends StatelessWidget {
  const NoticesScreen({super.key, required this.sync});

  final SyncService sync;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Avisos')),
    body: ListenableBuilder(
      listenable: sync,
      builder: (context, _) {
        final notices = switch (sync.workspace) {
          final workspace? => noticesOf(workspace, todayInBrazil()),
          null => const <Notice>[],
        };
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(
              notices.isEmpty
                  ? 'Tudo em dia. Nenhum aviso agora.'
                  : 'Toque em um aviso para resolver. Ele some sozinho depois.',
            ),
            for (final group in NoticeGroup.values)
              if (notices.where((notice) => notice.group == group).toList() case final items
                  when items.isNotEmpty) ...[
                const SizedBox(height: 16),
                Section(
                  title: '${group.title} (${items.length})',
                  children: [
                    for (final notice in items)
                      Item(
                        title: notice.title,
                        detail: notice.text,
                        onTap: () => _open(context, notice),
                      ),
                  ],
                ),
              ],
          ],
        );
      },
    ),
  );

  Future<void> _open(BuildContext context, Notice notice) => switch (notice) {
    Notice(:final product?) => openScreen(
      context,
      ProductDetailsScreen(sync: sync, productId: product.id),
    ),
    Notice(:final vehicle?, :final part?) => openForm(
      context,
      sync,
      (workspace) => VehicleLogScreen(workspace: workspace, vehicle: vehicle, part: part),
    ),
    Notice(:final vehicle?) => openScreen(
      context,
      VehicleDetailsScreen(sync: sync, vehicleId: vehicle.id),
    ),
    Notice(:final order?) => openForm(
      context,
      sync,
      (workspace) => PurchaseOrderDetailsScreen(workspace: workspace, order: order),
    ),
    _ => openForm(
      context,
      sync,
      (workspace) => PurchaseOrderScreen(workspace: workspace, suggested: notice.suggested),
    ),
  };
}
