import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../format.dart';
import '../widgets/cards.dart';

/// Orçamentos que esperam a resposta do cliente.
class QuotesView extends StatelessWidget {
  const QuotesView({
    super.key,
    required this.quotes,
    required this.today,
    required this.onOpen,
    required this.onProducts,
    required this.onPurchases,
    required this.onVehicles,
  });

  final List<Quote> quotes;
  final DateTime today;
  final ValueChanged<Quote> onOpen;
  final VoidCallback onProducts;

  /// Nulos se a empresa não usa.
  final VoidCallback? onPurchases;
  final VoidCallback? onVehicles;

  @override
  Widget build(BuildContext context) => ListView(
    physics: const AlwaysScrollableScrollPhysics(),
    // O fim da lista passa do botão de adicionar.
    padding: const EdgeInsets.fromLTRB(16, 20, 16, 96),
    children: [
      OutlinedButton.icon(
        onPressed: onProducts,
        icon: const Icon(Icons.inventory_2_outlined),
        label: const Text('Produtos e estoque'),
      ),
      if (onPurchases != null) ...[
        const SizedBox(height: 8),
        OutlinedButton.icon(
          onPressed: onPurchases,
          icon: const Icon(Icons.shopping_cart_outlined),
          label: const Text('Compras'),
        ),
      ],
      if (onVehicles != null) ...[
        const SizedBox(height: 8),
        OutlinedButton.icon(
          onPressed: onVehicles,
          icon: const Icon(Icons.directions_car_outlined),
          label: const Text('Veículos'),
        ),
      ],
      const SizedBox(height: 16),
      Section(
        title: 'Orçamentos esperando resposta',
        note: quotes.isEmpty
            ? 'Nenhum por enquanto. Monte o orçamento, envie ao cliente e, quando ele aprovar, a '
                  'venda é registrada sozinha.'
            : 'Toque em um para enviar, editar ou dizer o que o cliente respondeu.',
        children: [
          for (final quote in quotes)
            Item(
              title: quote.name,
              detail: [
                quote.contact.name,
                if (quote.validUntil case final date?)
                  '${quote.isExpired(today) ? 'Valeu' : 'Vale'} até ${formatDate(date)}',
                if (quote.unsent) unsentNote,
              ].join('\n'),
              alert: quote.isExpired(today),
              value: formatReais(quote.total),
              onTap: () => onOpen(quote),
            ),
        ],
      ),
      const SizedBox(height: 16),
      const Text(
        'Os aprovados e os recusados ficam no site, onde também dá para imprimir ou salvar em PDF.',
        style: TextStyle(fontSize: 13),
      ),
    ],
  );
}
