import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../format.dart';
import '../widgets/cards.dart';

/// O que falta pagar e receber, do vencimento mais antigo para o mais novo.
class TitlesView extends StatelessWidget {
  const TitlesView({super.key, required this.summary, required this.today, required this.onOpen});

  final Summary summary;
  final DateTime today;
  final ValueChanged<OpenItem> onOpen;

  @override
  Widget build(BuildContext context) {
    final items = summary.open;
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      // O fim da lista passa do botão de adicionar.
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 96),
      children: [
        Section(
          title: 'Em aberto',
          children: [
            Amount('Falta receber', summary.receivable),
            Amount('Falta pagar', summary.payable),
          ],
        ),
        const SizedBox(height: 16),
        Section(
          title: 'Vencimentos',
          note: items.isEmpty
              ? 'Nada em aberto.'
              : 'Toque em um item para ver, editar e registrar o pagamento ou o recebimento.',
          children: [
            for (final item in items)
              OpenItemRow(item, today: today, onTap: item.unsent ? null : () => onOpen(item)),
          ],
        ),
      ],
    );
  }
}

class OpenItemRow extends StatelessWidget {
  const OpenItemRow(this.item, {super.key, required this.today, this.onTap});

  final OpenItem item;
  final DateTime today;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final overdue = item.dueDate.compareTo(toApiDate(today)) < 0;
    return Item(
      title: item.description,
      detail: [
        ?switch (item) {
          OpenTitle(:final contact) => contact?.name,
          Invoice(:final purchases) =>
            '${purchases.length} ${purchases.length == 1 ? 'compra' : 'compras'}',
        },
        '${overdue ? 'Venceu' : 'Vence'} em ${formatDate(item.dueDate)}',
        if (item.unsent) unsentNote,
      ].join('\n'),
      alert: overdue,
      value: formatReais(item.openAmount),
      valueNote: item.kind == Kind.expense ? 'a pagar' : 'a receber',
      onTap: onTap,
    );
  }
}
