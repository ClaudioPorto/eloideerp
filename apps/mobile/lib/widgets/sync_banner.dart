import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../format.dart';
import '../offline/sync_service.dart';
import '../theme.dart';

/// Diz se os números são antigos e se há registros só no aparelho. Some quando está tudo em dia.
class SyncBanner extends StatelessWidget {
  const SyncBanner({super.key, required this.sync, required this.onOpen});

  final SyncService sync;

  /// Abre a lista do que não foi enviado.
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final SyncService(:refusedCount, :waitingCount, :savedAt, :error) = sync;
    final lines = [
      if (sync.lostData) 'Não foi possível ler o que estava guardado neste aparelho. Confira se falta algum registro.',
      if (refusedCount > 0)
        refusedCount == 1
            ? 'Um registro não foi aceito. Toque para resolver.'
            : '$refusedCount registros não foram aceitos. Toque para resolver.',
      if (error != null && savedAt != null)
        '${error is Unreachable ? 'Sem internet.' : 'Não foi possível atualizar.'} '
            'Dados de ${formatMoment(savedAt)}.',
      if (waitingCount > 0)
        waitingCount == 1
            ? 'Um registro guardado no aparelho, esperando o envio.'
            : '$waitingCount registros guardados no aparelho, esperando o envio.',
    ];
    if (lines.isEmpty) return const SizedBox.shrink();
    final alert = refusedCount > 0 || sync.lostData;
    final canOpen = refusedCount + waitingCount > 0;
    return Material(
      color: alert ? Brand.acaoClaro : Brand.areia,
      child: InkWell(
        onTap: canOpen ? onOpen : null,
        child: Container(
          constraints: const BoxConstraints(minHeight: 48),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Row(
            spacing: 12,
            children: [
              Icon(
                alert
                    ? Icons.error_outline
                    : error != null
                    ? Icons.cloud_off_outlined
                    : Icons.cloud_upload_outlined,
                size: 22,
                color: alert ? Brand.acao : Brand.painel,
              ),
              Expanded(child: Semantics(liveRegion: true, child: Text(lines.join('\n')))),
              if (canOpen) const Icon(Icons.chevron_right, color: Brand.primaria),
            ],
          ),
        ),
      ),
    );
  }
}
