import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../format.dart';
import '../purchases.dart';
import '../theme.dart';
import '../vehicles.dart';
import '../widgets/cards.dart';
import 'entries_screen.dart';
import 'obligations_view.dart';
import 'titles_view.dart';

/// Quantos itens cabem em cada lista, como no painel da web.
const _maxItems = 5;

class SummaryView extends StatelessWidget {
  const SummaryView({
    super.key,
    required this.summary,
    required this.name,
    required this.today,
    required this.catalog,
    required this.vehicles,
    required this.onProducts,
    required this.onPurchases,
    required this.onTransfer,
    required this.onEntry,
    required this.onAllEntries,
  });

  final Summary summary;
  final String name;
  final DateTime today;
  final List<Product> catalog;
  final List<Vehicle> vehicles;
  final VoidCallback onProducts;
  final VoidCallback onPurchases;
  final VoidCallback onTransfer;
  final ValueChanged<Entry> onEntry;
  final VoidCallback onAllEntries;

  @override
  Widget build(BuildContext context) {
    final due = summary.open.where((item) => item.isDue(today)).toList();
    final obligations = summary.obligations?.where((item) => item.isDue(today)).toList() ?? [];
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      // O fim da lista passa do botão de registrar.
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
        _Balance(summary.balance, onTransfer: onTransfer),
        ..._lowStock(),
        const SizedBox(height: 16),
        Section(
          title: formatMonth(summary.month),
          note: 'Pela data da venda ou da compra, mesmo que ainda não paga.',
          children: [
            Amount('Receitas', summary.income, icon: Icons.arrow_outward, color: Brand.sucesso),
            Amount('Despesas', summary.expense, icon: Icons.south_east, color: Brand.acao),
            Amount('Resultado', summary.result, icon: Icons.balance, strong: true),
          ],
        ),
        const SizedBox(height: 16),
        Section(
          title: 'Em aberto',
          note: due.isEmpty ? 'Nada vencido nem a vencer em $dueSoonDays dias.' : null,
          children: [
            Amount('Falta receber', summary.receivable),
            Amount('Falta pagar', summary.payable),
            for (final item in due.take(_maxItems)) OpenItemRow(item, today: today),
            if (due.length > _maxItems) Text('E mais ${due.length - _maxItems} em “Em aberto”.'),
          ],
        ),
        if (obligations.isNotEmpty) ...[
          const SizedBox(height: 16),
          Section(
            title: 'Obrigações do MEI',
            children: [for (final item in obligations) ObligationItem(item)],
          ),
        ],
        if (summary.meiLimit case final limit?) ...[
          const SizedBox(height: 16),
          _Limit(limit: limit, revenue: summary.revenue!, year: summary.month.year),
        ],
        const SizedBox(height: 16),
        Section(
          title: 'Últimas entradas e saídas',
          note: summary.entries.isEmpty
              ? 'Nenhuma entrada ou saída neste mês.'
              : 'Toque em um item para trocar a conta, a categoria ou o cliente.',
          children: [
            for (final entry in summary.entries.take(_maxItems)) EntryRow(entry, onOpen: onEntry),
            if (summary.entries.length > _maxItems)
              TextButton(
                onPressed: onAllEntries,
                child: Text('Ver as ${summary.entries.length} do mês'),
              ),
          ],
        ),
      ],
    );
  }

  /// O que precisa ser comprado ou feito.
  List<Widget> _lowStock() {
    final (:orders, :productions) = replenish(catalog, partNeeds(vehicles));
    final toBuy = [
      for (final order in orders)
        for (final item in order.items) item.product.name,
    ];
    final toMake = [for (final item in productions) item.product.name];
    final names = [...toBuy, ...toMake];
    if (names.isEmpty) return const [];
    final more = names.length - _maxItems;
    return [
      const SizedBox(height: 16),
      Section(
        title: 'Hora de repor ${names.length} ${names.length == 1 ? 'item' : 'itens'}',
        color: Brand.alertaClaro,
        children: [
          Text('${names.take(_maxItems).join(', ')}${more > 0 ? ' e mais $more' : ''}.'),
          OutlinedButton(
            onPressed: toBuy.isEmpty ? onProducts : onPurchases,
            child: Text(toBuy.isEmpty ? 'Ver o que fazer' : 'Ver o que comprar'),
          ),
        ],
      ),
    ];
  }
}

class _Balance extends StatelessWidget {
  const _Balance(this.value, {required this.onTransfer});

  final String value;
  final VoidCallback onTransfer;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
    decoration: BoxDecoration(color: Brand.painel, borderRadius: BorderRadius.circular(16)),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        MergeSemantics(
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
        TextButton.icon(
          onPressed: onTransfer,
          style: TextButton.styleFrom(
            foregroundColor: Colors.white,
            minimumSize: const Size(64, 48),
            padding: EdgeInsets.zero,
          ),
          icon: const Icon(Icons.swap_horiz),
          label: const Text('Transferir entre contas'),
        ),
      ],
    ),
  );
}

class _Limit extends StatelessWidget {
  const _Limit({required this.limit, required this.revenue, required this.year});

  final MeiLimit limit;
  final String revenue;
  final int year;

  @override
  Widget build(BuildContext context) => Section(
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
      Text(
        '${formatReais(revenue)} de ${formatReais(limit.amount)}. Só conta o que já foi enviado. '
        'Veja os detalhes no site.',
      ),
    ],
  );
}
