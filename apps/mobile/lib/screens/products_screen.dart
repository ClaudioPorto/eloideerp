import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../format.dart';
import '../offline/sync_service.dart';
import '../stock.dart';
import '../theme.dart';
import '../widgets/cards.dart';
import '../widgets/open_form.dart';
import 'product_details_screen.dart';
import 'product_screen.dart';
import 'purchases_screen.dart';

/// Produtos e serviços, os que a empresa vende e os que só usa, com os avisos do estoque.
class ProductsScreen extends StatelessWidget {
  const ProductsScreen({super.key, required this.sync});

  final SyncService sync;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Produtos e estoque')),
    floatingActionButton: FloatingActionButton.extended(
      onPressed: () => _add(context),
      icon: const Icon(Icons.add),
      label: const Text('Adicionar'),
    ),
    body: ListenableBuilder(
      listenable: sync,
      builder: (context, _) {
        final workspace = sync.workspace;
        final sold = workspace?.products ?? const <Product>[];
        final catalog = workspace?.catalog ?? const <Product>[];
        final used = [
          for (final product in catalog)
            if (!product.archived && !product.forSale) product,
        ];
        final alerts = [
          for (final product in workspace?.supplies ?? const <Product>[])
            if (stockAlert(product) != null) product,
        ];
        return ListView(
          // O fim da lista passa do botão de adicionar.
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 96),
          children: [
            if (alerts.isNotEmpty) ...[
              Section(
                title: 'Avisos do estoque',
                color: Brand.alertaClaro,
                children: [
                  for (final product in alerts)
                    ItemLine(product.name, [stockAlert(product), ?onTheWay(product)].join(', ')),
                  OutlinedButton(
                    onPressed: () => openScreen(context, PurchasesScreen(sync: sync)),
                    child: const Text('Ver compras'),
                  ),
                ],
              ),
              const SizedBox(height: 16),
            ],
            Section(
              title: 'O que você vende',
              note: sold.isEmpty
                  ? 'Nada cadastrado ainda. Cadastre o que você vende e escolha da lista ao montar '
                        'um orçamento.'
                  : 'Toque em um para ver o estoque, a ficha técnica ou mudar o cadastro.',
              children: [for (final product in sold) _item(context, product, catalog)],
            ),
            if (used.isNotEmpty) ...[
              const SizedBox(height: 16),
              Section(
                title: 'O que você só usa',
                note: 'Não aparece nos orçamentos.',
                children: [for (final product in used) _item(context, product, catalog)],
              ),
            ],
          ],
        );
      },
    ),
  );

  /// Cadastra e, se a pessoa quiser, já abre o cadastro para completar.
  Future<void> _add(BuildContext context) async {
    Product? toComplete;
    await openForm(
      context,
      sync,
      (workspace) =>
          ProductScreen(workspace: workspace, onComplete: (product) => toComplete = product),
    );
    if (toComplete case Product(:final id) when context.mounted) {
      await openScreen(context, ProductDetailsScreen(sync: sync, productId: id));
    }
  }

  Widget _item(BuildContext context, Product product, List<Product> catalog) => Item(
    title: product.name,
    detail: [
      [product.type.label, if (usersOf(catalog, product.id).isNotEmpty) 'Insumo'].join(', '),
      if (!product.isService)
        if (product.stock case final stock?)
          'Estoque: ${formatStock(stock, product.unit)}'
        else if (product.tracksStock)
          'Estoque não informado',
      if (product.unsent) unsentNote,
    ].join('\n'),
    value: !product.forSale
        ? null
        : switch (product.price) {
            final price? => formatReais(sumAmounts([price])),
            null => 'A cada venda',
          },
    valueNote: product.price != null && product.unit != Unit.unit
        ? 'por ${product.unit.label}'
        : null,
    onTap: () => openScreen(context, ProductDetailsScreen(sync: sync, productId: product.id)),
  );
}
