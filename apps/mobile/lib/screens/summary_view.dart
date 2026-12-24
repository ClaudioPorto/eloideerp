import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../format.dart';
import '../theme.dart';

/// Quantos dias à frente o resumo avisa de um vencimento, e quantos itens cabem em cada lista.
/// Iguais aos do painel da web.
const _dueSoon = Duration(days: 7);
const _maxItems = 5;

class SummaryView extends StatelessWidget {
  const SummaryView({super.key, required this.summary, required this.name, required this.today});

  final Summary summary;
  final String name;
  final DateTime today;

  @override
  Widget build(BuildContext context) {
    final now = toApiDate(today);
    final soon = toApiDate(DateTime(today.year, today.month, today.day + _dueSoon.inDays));
    final due = summary.titles.where((title) => title.dueDate.compareTo(soon) <= 0).toList();
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      // O fim da lista passa do botão de lançar.
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 96),
      children: [
        Semantics(
          header: true,
          child: Text(
            'Olá, $name',
            style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
          ),
        ),
        const SizedBox(height: 16),
        _Balance(summary.balance),
        const SizedBox(height: 16),
        _Section(
          title: formatMonth(today),
          note: 'Pela data da venda ou da compra, mesmo que ainda não paga.',
          children: [
            _Amount('Receitas', summary.income, icon: Icons.arrow_outward, color: Brand.sucesso),
            _Amount('Despesas', summary.expense, icon: Icons.south_east, color: Brand.acao),
            _Amount('Resultado', summary.result, icon: Icons.balance, strong: true),
          ],
        ),
        const SizedBox(height: 16),
        _Section(
          title: 'Em aberto',
          note: due.isEmpty ? 'Nada vencido nem a vencer em ${_dueSoon.inDays} dias.' : null,
          children: [
            _Amount('Falta receber', summary.receivable),
            _Amount('Falta pagar', summary.payable),
            for (final title in due.take(_maxItems))
              _Item(
                title: title.description,
                detail:
                    '${title.dueDate.compareTo(now) < 0 ? 'Venceu' : 'Vence'} em ${formatDate(title.dueDate)}',
                alert: title.dueDate.compareTo(now) < 0,
                value: formatReais(title.openAmount),
                valueNote: title.kind == Kind.expense ? 'a pagar' : 'a receber',
              ),
            if (due.length > _maxItems) Text('E mais ${due.length - _maxItems} no site.'),
          ],
        ),
        if (summary.meiLimit case final limit?) ...[
          const SizedBox(height: 16),
          _Limit(limit: limit, revenue: summary.revenue!, year: today.year),
        ],
        const SizedBox(height: 16),
        _Section(
          title: 'Últimos lançamentos',
          note: summary.entries.isEmpty ? 'Nenhum lançamento neste mês.' : null,
          children: [
            for (final entry in summary.entries.take(_maxItems))
              _Item(
                title: entry.description,
                detail: formatDate(entry.paymentDate),
                value: formatReais('${entry.kind == Kind.expense ? '-' : ''}${entry.amount}'),
              ),
          ],
        ),
      ],
    );
  }
}

class _Balance extends StatelessWidget {
  const _Balance(this.value);

  final String value;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(color: Brand.painel, borderRadius: BorderRadius.circular(16)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Saldo das contas', style: TextStyle(color: Colors.white)),
          // Um saldo grande diminui em vez de quebrar no meio do número.
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              formatReais(value),
              style: const TextStyle(
                color: Colors.white,
                fontSize: 32,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
        ],
      ),
    ),
  );
}

class _Section extends StatelessWidget {
  const _Section({required this.title, required this.children, this.note});

  final String title;
  final List<Widget> children;
  final String? note;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 14,
        children: [
          Semantics(
            header: true,
            child: Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
          ),
          ...children,
          if (note case final note?) Text(note, style: const TextStyle(fontSize: 13)),
        ],
      ),
    ),
  );
}

class _Amount extends StatelessWidget {
  const _Amount(this.label, this.value, {this.icon, this.color, this.strong = false});

  final String label;
  final String value;
  final IconData? icon;
  final Color? color;
  final bool strong;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Row(
      spacing: 12,
      children: [
        if (icon case final icon?) Icon(icon, size: 22, color: color ?? Brand.primaria),
        Expanded(
          child: _Pair(
            Text(label, style: const TextStyle(fontSize: 16)),
            Text(
              formatReais(value),
              style: TextStyle(
                fontSize: strong ? 18 : 16,
                fontWeight: strong ? FontWeight.w700 : FontWeight.w600,
              ),
            ),
          ),
        ),
      ],
    ),
  );
}

class _Item extends StatelessWidget {
  const _Item({
    required this.title,
    required this.detail,
    required this.value,
    this.valueNote,
    this.alert = false,
  });

  final String title;
  final String detail;
  final String value;

  /// O que o valor é, quando a lista mistura os dois.
  final String? valueNote;
  final bool alert;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Container(
      padding: const EdgeInsets.only(top: 12),
      decoration: const BoxDecoration(
        border: Border(top: BorderSide(color: Brand.areia)),
      ),
      child: _Pair(
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: const TextStyle(fontSize: 16)),
            Text(detail, style: TextStyle(fontSize: 13, color: alert ? Brand.acao : null)),
          ],
        ),
        Text.rich(
          TextSpan(
            text: value,
            children: [
              if (valueNote case final note?)
                TextSpan(
                  text: '\n$note',
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w400),
                ),
            ],
          ),
          textAlign: TextAlign.end,
          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500),
        ),
      ),
    ),
  );
}

/// Rótulo e valor nas pontas da linha. Com o texto ampliado, o valor desce para a linha de baixo.
class _Pair extends StatelessWidget {
  const _Pair(this.label, this.value);

  final Widget label;
  final Widget value;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: double.infinity,
    child: Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 12,
      children: [label, value],
    ),
  );
}

class _Limit extends StatelessWidget {
  const _Limit({required this.limit, required this.revenue, required this.year});

  final MeiLimit limit;
  final String revenue;
  final int year;

  @override
  Widget build(BuildContext context) => _Section(
    title: 'Limite do MEI em $year',
    children: [
      Text(
        limit.exceeded
            ? 'Você passou do limite em ${formatReais(limit.remaining.replaceFirst('-', ''))}'
            : 'Você usou ${limit.usedPercent.replaceFirst('.', ',')}% do limite',
        style: const TextStyle(fontWeight: FontWeight.w600),
      ),
      ExcludeSemantics(
        child: LinearProgressIndicator(
          // O número só define o tamanho da barra.
          value: (double.parse(limit.usedPercent) / 100).clamp(0, 1),
          minHeight: 10,
          borderRadius: BorderRadius.circular(5),
          color: limit.exceeded ? Brand.acao : Brand.primaria,
          backgroundColor: Brand.primariaClaro,
        ),
      ),
      Text('${formatReais(revenue)} de ${formatReais(limit.amount)}. Veja os detalhes no site.'),
    ],
  );
}
