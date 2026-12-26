import 'package:eloide_mobile/api/models.dart';
import 'package:eloide_mobile/stock.dart';

/// Insumo para os testes das contas.
Product product(
  String id,
  String? stock, {
  String? makes,
  Map<String, String> recipe = const {},
  Unit unit = Unit.kilogram,
  String? minStock,
  String onOrder = '0',
  Forecast? forecast,
  Option? supplier,
  List<Offer> suppliers = const [],
  Content? content,
  String? literWeight,
  bool archived = false,
  ProductKind type = ProductKind.product,
}) => Product(
  id: id,
  name: id,
  type: type,
  forSale: false,
  unit: unit,
  stock: stock,
  minStock: minStock,
  onOrder: onOrder,
  forecast: forecast,
  supplier: supplier,
  suppliers: suppliers,
  content: content,
  literWeight: literWeight,
  archived: archived,
  recipe: makes == null
      ? null
      : (
          makes: makes,
          items: [
            for (final MapEntry(:key, :value) in recipe.entries) (productId: key, quantity: value),
          ],
        ),
);
