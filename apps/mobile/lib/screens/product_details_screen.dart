import 'package:material_ui/material_ui.dart' hide Focus;

import '../api/models.dart';
import '../forecast.dart';
import '../format.dart';
import '../offline/sync_service.dart';
import '../purchases.dart';
import '../stock.dart';
import '../theme.dart';
import '../vehicles.dart';
import '../widgets/cards.dart';
import '../widgets/focus_field.dart';
import '../widgets/open_form.dart';
import 'product_screen.dart';
import 'production_screen.dart';
import 'recipe_screen.dart';
import 'stock_screen.dart';
import 'supplier_screen.dart';

/// Estoque, ficha técnica e fornecedores. Um serviço só tem ficha técnica.
class ProductDetailsScreen extends StatelessWidget {
  const ProductDetailsScreen({super.key, required this.sync, required this.productId});

  final SyncService sync;
  final String productId;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: sync,
    builder: (context, _) {
      final catalog = sync.workspace?.catalog ?? const <Product>[];
      final product = catalog.where((product) => product.id == productId).firstOrNull;
      return Scaffold(
        appBar: AppBar(title: Text(product?.name ?? 'Produto')),
        body: product == null || product.archived
            // Arquivado agora, aqui ou no site.
            ? const Padding(
                padding: EdgeInsets.all(24),
                child: Text('Este cadastro não está mais na sua lista.'),
              )
            : SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 16,
                  children: [
                    if (usersOf(catalog, product.id) case final users when users.isNotEmpty)
                      Text('É insumo de: ${users.map((user) => user.name).join(', ')}.'),
                    if (product.isService)
                      _recipe(context, product, catalog)
                    else ...[
                      _stock(context, product),
                      if (product.tracksStock) _forecast(product),
                      // O que só se usa mais se compra do que se faz.
                      ...product.forSale
                          ? [_recipe(context, product, catalog), _suppliers(context, product)]
                          : [_suppliers(context, product), _recipe(context, product, catalog)],
                    ],
                    _cost(product),
                    OutlinedButton(
                      onPressed: () => openForm(
                        context,
                        sync,
                        (workspace) => ProductScreen(workspace: workspace, product: product),
                      ),
                      child: const Text('Editar cadastro'),
                    ),
                    if (!product.isService)
                      const Text(
                        'O que entrou e saiu, e como desfazer uma produção, ficam no site.',
                        style: TextStyle(fontSize: 13),
                      ),
                  ],
                ),
              ),
      );
    },
  );

  static Widget _cost(Product product) {
    final per = product.unit == Unit.unit ? '' : ' por ${product.unit.label}';
    final cost = product.unitCost;
    return Section(
      title: 'Custo e lucro',
      note: product.unit == Unit.kilometer
          ? 'Nas viagens, vale o custo por km do veículo escolhido.'
          : null,
      children: [
        if (cost == null)
          Text(
            product.unsent
                ? 'O custo aparece depois que este cadastro for enviado.'
                : product.recipe != null
                ? 'Falta o custo de algum item da ficha técnica. Informe-o no cadastro dele ou no '
                      'preço do fornecedor.'
                : 'Informe quanto custa para você no cadastro, ou o preço do fornecedor principal.',
          )
        else ...[
          ItemLine('Custo$per', formatUnitCost(cost)),
          if (product.price case final price? when product.forSale) ...[
            ItemLine('Preço$per', formatUnitCost(price)),
            ItemLine('Sobra$per', formatUnitCost(subtractQuantities(price, cost))),
          ],
        ],
      ],
    );
  }

  Widget _stock(BuildContext context, Product product) {
    final Product(:stock, :unit) = product;
    if (!product.tracksStock) {
      return const Section(
        title: 'Estoque',
        children: [
          Text('Você escolheu não controlar o estoque deste item. Para mudar, edite o cadastro.'),
        ],
      );
    }
    return Section(
      title: 'Estoque',
      children: [
        if (stock == null)
          const Text(
            'Você ainda não informou quanto tem. Sem isso, este item não entra nos avisos de '
            'falta.',
          )
        else
          Text(
            formatStock(stock, unit),
            style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
          ),
        if (stockAlert(product) case final alert?)
          Text(
            alert,
            style: const TextStyle(color: Brand.alerta, fontWeight: FontWeight.w600),
          ),
        if ([
              if (onTheWay(product) case final coming?) '$coming.',
              if (product.unsent) '$unsentNote.',
            ]
            case final notes when notes.isNotEmpty)
          Text(notes.join('\n')),
        FilledButton(
          onPressed: () => openForm(
            context,
            sync,
            (workspace) => StockScreen(workspace: workspace, product: product),
          ),
          child: const Text('Atualizar estoque'),
        ),
      ],
    );
  }

  /// O estoque ideal, por que é esse e o que deve sair nos próximos dias.
  static Widget _forecast(Product product) {
    final unit = product.unit;
    final levels = levelsOf(product);
    if (product.forecast == null || levels == null) {
      return const Section(
        title: 'Previsão',
        children: [
          Text(
            'Ainda é cedo para calcular. Quando este item sair em pelo menos três dias diferentes, '
            'por venda ou por uso, o sistema sugere o estoque ideal.',
          ),
        ],
      );
    }
    return Section(
      title: 'Previsão',
      note: reasonsOf(product).join('\n'),
      children: [
        ItemLine('Estoque ideal', formatStock(fromParts(levels.ideal), unit)),
        if (formatDaysLeft(product) case final left?) ItemLine('O que você tem dá para', left),
        for (final (:days, :use, :missing) in outlookOf(product))
          ItemLine(
            'Próximos $days dias',
            'Deve sair ${formatStock(use, unit)}\n'
                '${isZero(missing) ? 'Não falta nada' : 'Faltam ${formatStock(missing, unit)}'}',
          ),
      ],
    );
  }

  Widget _suppliers(BuildContext context, Product product) =>
      _Suppliers(sync: sync, product: product);

  Widget _recipe(BuildContext context, Product product, List<Product> catalog) {
    final recipe = product.recipe;
    return Section(
      title: 'Ficha técnica',
      children: [
        if (recipe == null)
          Text(
            '${product.isService ? 'Se este serviço gasta algo' : 'Se você faz este item'}, diga o '
            'que ele leva e quanto. Assim o sistema baixa os insumos e avisa o que falta comprar.',
          )
        else ...[
          Text(
            '${switch (recipe.makes) {
              '1' when product.isService && product.unit == Unit.unit => 'Para cada serviço',
              final makes when product.isService && product.unit == Unit.unit => 'Para ${formatQuantity(makes)} serviços',
              final makes when product.isService => 'Para ${formatStock(makes, product.unit)}',
              final makes => 'Para fazer ${formatStock(makes, product.unit)}',
            }}, você usa:',
          ),
          ..._ingredients(recipeNeeds(recipe, recipe.makes), catalog, 0),
          if (product.isService)
            const Text('Quando você vende, isto sai do estoque.')
          else if (product.tracksStock)
            FilledButton(
              onPressed: () => openForm(
                context,
                sync,
                (workspace) => ProductionScreen(workspace: workspace, product: product),
              ),
              child: const Text('Registrar produção'),
            ),
        ],
        OutlinedButton(
          onPressed: () => openForm(
            context,
            sync,
            (workspace) => RecipeScreen(workspace: workspace, product: product),
          ),
          child: Text(recipe == null ? 'Montar ficha técnica' : 'Mudar ficha técnica'),
        ),
      ],
    );
  }

  /// O que a ficha leva e, dentro de cada item que também é feito, o que ele leva.
  static Iterable<Widget> _ingredients(List<Need> needs, List<Product> catalog, int depth) sync* {
    for (final need in needs) {
      final product = catalog.where((product) => product.id == need.productId).firstOrNull;
      if (product == null) continue;
      yield Padding(
        padding: EdgeInsets.only(left: 16.0 * depth.clamp(0, 4)),
        child: ItemLine(product.name, formatRecipe(need.quantity, product)),
      );
      if (product.recipe case final recipe?) {
        yield* _ingredients(recipeNeeds(recipe, need.quantity), catalog, depth + 1);
      }
    }
  }
}

/// Quem vende o item, do melhor para o pior no que pesa mais.
class _Suppliers extends StatefulWidget {
  const _Suppliers({required this.sync, required this.product});

  final SyncService sync;
  final Product product;

  @override
  State<_Suppliers> createState() => _SuppliersState();
}

class _SuppliersState extends State<_Suppliers> {
  Focus _focus = Focus.price;

  /// Só os ativos.
  Contact? _contactOf(Offer offer) =>
      widget.sync.workspace?.contacts.where((contact) => contact.id == offer.id).firstOrNull;

  @override
  Widget build(BuildContext context) {
    final Product(:suppliers, :unit) = widget.product;
    void open([Offer? offer]) => openForm(
      context,
      widget.sync,
      (workspace) => SupplierScreen(workspace: workspace, product: widget.product, offer: offer),
    );
    final active = suppliers.where((offer) => _contactOf(offer) != null).toList();
    final reference = bestOffer(active, Focus.price);
    final cheapest = winner(active, Focus.price);
    final finest = winner(active, Focus.quality);
    return Section(
      title: 'Fornecedores',
      note: suppliers.isEmpty ? null : 'Toque em um para mudar o preço, a nota ou a embalagem.',
      children: [
        Text(
          'Diga por quanto cada um vende e que nota você dá ao produto dele. O estoque recebe em '
          '${unit.plural}.',
        ),
        if (active.length > 1)
          FocusField(
            label: 'O que pesa mais para você?',
            value: _focus,
            onChanged: (focus) => setState(() => _focus = focus!),
          ),
        for (final offer in [
          ...rankOffers(active, _focus),
          ...suppliers.where((offer) => !active.contains(offer)),
        ])
          Item(
            title: [
              offer.name,
              if (offer.id == widget.product.supplier?.id) 'principal',
              if (offer == cheapest) 'menor preço',
              if (offer == finest) 'melhor qualidade',
              if (!active.contains(offer)) 'inativo',
            ].join(', '),
            detail: _terms(offer, unit, reference).join('\n'),
            onTap: () => open(offer),
          ),
        OutlinedButton.icon(
          onPressed: open,
          icon: const Icon(Icons.add),
          label: const Text('Adicionar fornecedor'),
        ),
      ],
    );
  }

  List<String> _terms(Offer offer, Unit unit, Offer? cheapest) {
    final Offer(:package, :price, :quality, :deliveryDays) = offer;
    final contact = _contactOf(offer);
    final measure = unit.label;
    final extra = cheapest == null ? null : extraPrice(offer, cheapest);
    return [
      package == null
          ? 'Vende por $measure'
          : 'Vende em ${package.name} (${formatStock(package.quantity, unit)})',
      if (price != null)
        package == null
            ? '${formatReais(price)} por $measure'
            : '${formatReais(price)}, ou ${formatReais(unitPrice(offer)!)} por $measure',
      if (extra != null) '${formatReais(extra)} a mais por $measure',
      if (quality != null) 'Qualidade: ${qualities[quality]!.toLowerCase()} ($quality de 5)',
      if (formatMinimum(offer, unit) case final minimum?) 'Mínimo: $minimum',
      if (deliveryDays != null) 'Entrega ${formatDelivery(deliveryDays)}',
      if (contact?.minOrder case final minOrder?) 'Pedido mínimo: ${formatReais(minOrder)}',
      if (contact?.freight case final freight?) 'Frete: ${formatReais(freight)}',
    ];
  }
}
