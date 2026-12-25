import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../format.dart';
import '../widgets/cards.dart';

/// Obrigações do MEI no ano, separadas pelo que falta fazer.
class ObligationsView extends StatelessWidget {
  const ObligationsView({
    super.key,
    required this.obligations,
    required this.today,
    required this.onOpen,
  });

  final List<Obligation> obligations;
  final DateTime today;
  final ValueChanged<Obligation> onOpen;

  @override
  Widget build(BuildContext context) {
    final groups = [
      ('Vencidas e sem registro', ObligationStatus.pastDue),
      ('A vencer', ObligationStatus.pending),
      ('Registradas', ObligationStatus.done),
    ];
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 24),
      children: [
        const Text(
          'Acompanhe aqui o que você já pagou e entregou. O EloideERP não emite a guia, não paga '
          'e não envia a declaração: isso é feito nos sites do governo.',
        ),
        if (obligations.isEmpty) ...const [
          SizedBox(height: 16),
          Text('Nenhuma obrigação do MEI para mostrar neste ano.'),
        ],
        for (final (title, status) in groups)
          if (obligations.where((item) => item.status == status).toList() case final items
              when items.isNotEmpty) ...[
            const SizedBox(height: 16),
            Section(
              title: title,
              children: [for (final item in items) ObligationItem(item, onTap: () => onOpen(item))],
            ),
          ],
        const SizedBox(height: 16),
        const Text(
          'Feriados e prorrogações do governo não são considerados: confira a data na guia. '
          'Obrigações de quem tem empregado não aparecem aqui. As regras ainda não passaram pela '
          'revisão de um contador. Os outros anos e as fontes estão no site.',
          style: TextStyle(fontSize: 13),
        ),
      ],
    );
  }
}

class ObligationItem extends StatelessWidget {
  const ObligationItem(this.item, {super.key, this.onTap});

  final Obligation item;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Item(
    title: item.name,
    detail: switch (item.status) {
      ObligationStatus.done =>
        '${item.isPayment ? 'Pago' : 'Entregue'} em ${formatDate(item.doneOn!)}',
      ObligationStatus.pending => 'Vence em ${formatDate(item.dueDate)}',
      ObligationStatus.pastDue => 'Venceu em ${formatDate(item.dueDate)}',
    },
    alert: item.status == ObligationStatus.pastDue,
    onTap: onTap,
  );
}
