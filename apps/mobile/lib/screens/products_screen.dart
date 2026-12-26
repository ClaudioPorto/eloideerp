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

/// O que a empresa vende e o que usa para fazer, com os avisos do estoque.
class ProductsScreen extends StatelessWidget {
  const ProductsScreen({super.key, required this.sync});

  final SyncService sync;

  /// Um serviço não tem estoque nem ficha técnica: abre direto a edição.
  void _open(BuildContext context, Product product) => product.isService
      ? openForm(
          context,
          sync,
          (workspace) => ProductScreen(workspace: workspace, product: product),
        )
      : openScreen(context, ProductDetailsScreen(sync: sync, productId: product.id));

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Produtos e estoque')),
    floatingActionButton: FloatingActionButton.extended(
      onPressed: () => openForm(context, sync, (workspace) => ProductScreen(workspace: workspace)),
      icon: const Icon(Icons.add),
      label: const Text('Adicionar'),
    ),
    body: ListenableBuilder(
      listenable: sync,
      builder: (context, _) {
        final workspace = sync.workspace;
        final sold = workspace?.products ?? const <Product>[];
        final used = [
          for (final product in workspace?.supplies ?? const <Product>[])
            if (product.isIngredient) product,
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
              children: [for (final product in sold) _item(context, product)],
            ),
            if (used.isNotEmpty) ...[
              const SizedBox(height: 16),
              Section(
                title: 'Ingredientes e materiais',
                note: 'O que você usa para fazer. Não aparece nos orçamentos.',
                children: [for (final product in used) _item(context, product)],
              ),
            ],
          ],
        );
      },
    ),
  );

  Widget _item(BuildContext context, Product product) => Item(
    title: product.name,
    detail: [
      if (product.isService)
        'Serviço'
      else if (product.stock case final stock?)
        'Estoque: ${formatStock(stock, product.unit)}'
      else
        'Estoque não informado',
      if (product.unsent) unsentNote,
    ].join('\n'),
    value: product.isIngredient
        ? null
        : switch (product.price) {
            final price? => formatReais(sumAmounts([price])),
            null => 'A cada venda',
          },
    valueNote: product.price != null && product.unit != Unit.unit
        ? 'por ${product.unit.measures.first.label}'
        : null,
    onTap: () => _open(context, product),
  );
}

/// "5 kg a caminho" ou `null`, se não há pedido ao fornecedor.
String? onTheWay(Product product) =>
    isZero(product.onOrder) ? null : '${formatStock(product.onOrder, product.unit)} a caminho';
