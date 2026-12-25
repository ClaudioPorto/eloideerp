import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../format.dart';
import '../widgets/cards.dart';

/// O que falta pagar e receber, do vencimento mais antigo para o mais novo.
class TitlesView extends StatelessWidget {
  const TitlesView({super.key, required this.summary, required this.today, required this.onOpen});

  final Summary summary;
  final DateTime today;
  final ValueChanged<OpenTitle> onOpen;

  @override
  Widget build(BuildContext context) {
    final titles = summary.titles;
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
          note: titles.isEmpty
              ? 'Nada em aberto.'
              : 'Toque em um item para registrar o pagamento ou o recebimento.',
          children: [
            for (final title in titles) TitleItem(title, today: today, onTap: () => onOpen(title)),
          ],
        ),
      ],
    );
  }
}

class TitleItem extends StatelessWidget {
  const TitleItem(this.title, {super.key, required this.today, this.onTap});

  final OpenTitle title;
  final DateTime today;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final overdue = title.dueDate.compareTo(toApiDate(today)) < 0;
    return Item(
      title: title.description,
      detail: [
        ?title.contact,
        '${overdue ? 'Venceu' : 'Vence'} em ${formatDate(title.dueDate)}',
      ].join('\n'),
      alert: overdue,
      value: formatReais(title.openAmount),
      valueNote: title.kind == Kind.expense ? 'a pagar' : 'a receber',
      onTap: onTap,
    );
  }
}
