import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../format.dart';
import '../offline/sync_service.dart';
import '../widgets/cards.dart';

/// Uma entrada ou saída. Tocar abre a edição; o que não foi enviado ainda não pode ser editado.
class EntryRow extends StatelessWidget {
  const EntryRow(this.entry, {super.key, required this.onOpen});

  final Entry entry;
  final ValueChanged<Entry> onOpen;

  @override
  Widget build(BuildContext context) {
    final Entry(:description, :paymentDate, :account, :category, :contact, :unsent) = entry;
    return Item(
      title: description,
      detail: [
        '${formatDate(paymentDate)}, ${account.name}',
        [?category?.name, ?contact?.name].join(', '),
        if (unsent) unsentNote,
      ].where((line) => line.isNotEmpty).join('\n'),
      value: formatReais('${entry.kind == Kind.expense ? '-' : ''}${entry.amount}'),
      onTap: unsent ? null : () => onOpen(entry),
    );
  }
}

/// Todas as entradas e saídas do mês.
class EntriesScreen extends StatelessWidget {
  const EntriesScreen({super.key, required this.sync, required this.onOpen});

  final SyncService sync;
  final ValueChanged<Entry> onOpen;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Entradas e saídas')),
    body: ListenableBuilder(
      listenable: sync,
      builder: (context, _) {
        final summary = sync.workspace?.summary;
        if (summary == null) return const SizedBox();
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 24),
          children: [
            Section(
              title: formatMonth(summary.month),
              note: 'Toque em um item para trocar a conta, a categoria ou o cliente.',
              children: [for (final entry in summary.entries) EntryRow(entry, onOpen: onOpen)],
            ),
          ],
        );
      },
    ),
  );
}
