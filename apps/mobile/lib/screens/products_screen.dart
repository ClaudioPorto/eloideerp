import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../format.dart';
import '../offline/sync_service.dart';
import '../widgets/cards.dart';

/// O que a empresa vende. Tocar abre a edição.
class ProductsScreen extends StatelessWidget {
  const ProductsScreen({super.key, required this.sync, required this.onOpen});

  final SyncService sync;

  /// `null` cadastra um novo.
  final ValueChanged<Product?> onOpen;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Produtos e serviços')),
    floatingActionButton: FloatingActionButton.extended(
      onPressed: () => onOpen(null),
      icon: const Icon(Icons.add),
      label: const Text('Adicionar'),
    ),
    body: ListenableBuilder(
      listenable: sync,
      builder: (context, _) {
        final products = sync.workspace?.products ?? const [];
        return ListView(
          // O fim da lista passa do botão de adicionar.
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 96),
          children: [
            Section(
              title: 'Sua lista',
              note: products.isEmpty
                  ? 'Nada cadastrado ainda. Cadastre o que você vende e escolha da lista ao montar '
                        'um orçamento.'
                  : 'Toque em um para mudar. O preço novo vale para os próximos orçamentos.',
              children: [
                for (final product in products)
                  Item(
                    title: product.name,
                    detail: [
                      product.isService ? 'Serviço' : 'Produto',
                      if (product.unsent) unsentNote,
                    ].join('\n'),
                    value: switch (product.price) {
                      final price? => formatReais(sumAmounts([price])),
                      null => 'A cada venda',
                    },
                    onTap: () => onOpen(product),
                  ),
              ],
            ),
          ],
        );
      },
    ),
  );
}
