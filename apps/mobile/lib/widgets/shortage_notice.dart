import 'package:material_ui/material_ui.dart';

import '../offline/sync_service.dart';
import '../screens/purchases_screen.dart';
import '../stock.dart';
import '../theme.dart';
import 'cards.dart';
import 'open_form.dart';

/// O que falta no estoque para atender `demands`, com o caminho para comprar. Não bloqueia nada.
/// Vazio se não falta.
class ShortageNotice extends StatelessWidget {
  const ShortageNotice({
    super.key,
    required this.sync,
    required this.title,
    required this.demands,
    required this.reason,
    this.note,
  });

  final SyncService sync;
  final String title;
  final List<Need> demands;

  /// Completa "o que você precisa para", na tela de compras.
  final String reason;
  final String? note;

  @override
  Widget build(BuildContext context) {
    final missing = shortages(sync.workspace?.catalog ?? const [], demands);
    if (missing.isEmpty) return const SizedBox.shrink();
    return Section(
      title: title,
      note: note,
      color: Brand.alertaClaro,
      children: [
        for (final (:product, :missing) in missing)
          ItemLine(product.name, formatStock(missing, product.unit)),
        OutlinedButton(
          onPressed: () =>
              openScreen(context, PurchasesScreen(sync: sync, demands: demands, reason: reason)),
          child: const Text('Comprar o que falta'),
        ),
      ],
    );
  }
}
