import 'package:material_ui/material_ui.dart';

import '../format.dart';
import '../offline/operation.dart';
import '../offline/sync_service.dart';
import '../widgets/cards.dart';
import '../widgets/message.dart';

/// O que está só no aparelho: o que espera a internet e o que a API não aceitou.
class UnsentScreen extends StatelessWidget {
  const UnsentScreen({super.key, required this.sync});

  final SyncService sync;

  Future<void> _discard(BuildContext context, Operation operation) async {
    final confirmed = await confirm(
      context,
      title: 'Apagar este registro?',
      text:
          '“${operation.title}” está só neste aparelho. Depois de apagado, não dá para recuperar.',
      action: 'Apagar',
    );
    if (confirmed) await sync.discard(operation);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Ainda não enviados')),
    body: ListenableBuilder(
      listenable: sync,
      builder: (context, _) {
        final items = sync.unsent;
        if (items.isEmpty) {
          return FullMessage(
            title: 'Tudo enviado',
            actionLabel: 'Voltar',
            onAction: () => Navigator.of(context).pop(),
          );
        }
        final refused = items.where((item) => item.state == OperationState.refused).toList();
        final waiting = items.where((item) => item.state == OperationState.waiting).toList();
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 24),
          children: [
            if (refused.isNotEmpty) ...[
              Section(
                title: 'Não aceitos',
                note:
                    'Se o motivo já foi resolvido no site, tente de novo. Se não, apague e '
                    'registre outra vez.',
                children: [for (final item in refused) _row(context, item)],
              ),
              const SizedBox(height: 16),
            ],
            if (waiting.isNotEmpty) ...[
              Section(
                title: 'Esperando o envio',
                note:
                    'O envio é automático, com o app aberto, assim que houver internet. O que já '
                    'começou a ser enviado só pode ser corrigido depois, no site.',
                children: [for (final item in waiting) _row(context, item)],
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: sync.isSyncing ? null : sync.sync,
                child: Text(sync.isSyncing ? 'Enviando…' : 'Enviar agora'),
              ),
            ],
          ],
        );
      },
    ),
  );

  Widget _row(BuildContext context, Operation operation) {
    final refused = operation.state == OperationState.refused;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Item(
          title: operation.title,
          detail: operation.refusal ?? 'Registrado em ${formatMoment(operation.createdAt)}',
          alert: refused,
          value: switch (operation.amount) {
            final amount? => formatReais(sumAmounts([amount])),
            null => null,
          },
        ),
        Wrap(
          spacing: 8,
          children: [
            if (refused)
              TextButton(
                onPressed: sync.isSyncing ? null : () => sync.retry(operation),
                child: const Text('Tentar de novo'),
              ),
            if (sync.canDiscard(operation))
              TextButton(
                onPressed: () => _discard(context, operation),
                child: const Text('Apagar'),
              ),
          ],
        ),
      ],
    );
  }
}
