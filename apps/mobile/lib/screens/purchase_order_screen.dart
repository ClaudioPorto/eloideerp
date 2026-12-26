import 'dart:math';

import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../purchases.dart';
import '../stock.dart';
import '../widgets/choice_fields.dart';
import '../widgets/expected_total.dart';
import '../widgets/form.dart';
import '../widgets/measure_field.dart';
import '../widgets/notice.dart';
import '../widgets/supply_rows.dart';

/// Pedido de compra, que pode começar com o que o sistema sugere. Depois de salvo, não muda.
class PurchaseOrderScreen extends StatefulWidget {
  const PurchaseOrderScreen({super.key, required this.workspace, this.suggested});

  final Workspace workspace;
  final SuggestedOrder? suggested;

  @override
  State<PurchaseOrderScreen> createState() => _PurchaseOrderScreenState();
}

class _PurchaseOrderScreenState extends State<PurchaseOrderScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não pede duas vezes.
  final _id = const Uuid().v4();
  final _notes = TextEditingController();
  late final _choices = Choices(widget.workspace);

  /// O fornecedor principal pode ter sido arquivado depois.
  late String? _supplierId = _choices.contacts
      .where((contact) => contact.id == widget.suggested?.supplier?.id)
      .firstOrNull
      ?.id;
  late final _rows = switch (widget.suggested) {
    final order? => [
      for (final item in order.items) SupplyRow(item.product, _input(item.product, item.quantity)),
    ],
    null => [SupplyRow()],
  };
  late final _freight = TextEditingController(text: _usualFreight);

  Contact? get _supplier => _choices.contacts
      .whereType<Contact>()
      .where((contact) => contact.id == _supplierId)
      .firstOrNull;

  String get _usualFreight => switch (_supplier?.freight) {
    final freight? => typedAmount(freight),
    null => '',
  };

  /// O campo de quantidade, na embalagem do fornecedor.
  MeasureInput _input(Product product, [String? quantity]) {
    final pack = offerOf(product, _supplierId)?.package;
    return MeasureInput(
      orderMeasures(product.unit, pack),
      start: quantity == null ? null : toOrdered(quantity, product.unit, pack),
    );
  }

  /// O que a linha pede, com a embalagem e o preço do fornecedor. `null` enquanto falta algo.
  OrderLine? _read(SupplyRow row) {
    final SupplyRow(:product, :input) = row;
    final quantity = input?.positive;
    if (product == null || input == null || quantity == null) return null;
    final offer = offerOf(product, _supplierId);
    final pack = offer?.package;
    final packed = pack != null && input.measure == input.measures.first.label;
    return (
      productId: product.id,
      quantity: quantity,
      package: packed ? pack : null,
      // O preço da caixa não vale para a unidade solta.
      price: packed || pack == null ? offer?.price : null,
    );
  }

  /// Outro fornecedor vende em outra embalagem: a mesma necessidade é refeita para ele.
  void _changeSupplier(String? id) {
    final needs = [for (final row in _rows) row.input?.positive];
    disposeLater([for (final row in _rows) ?row.input]);
    setState(() {
      _supplierId = id;
      _freight.text = _usualFreight;
      for (final (index, row) in _rows.indexed) {
        if (row.product case final product?) {
          final need = needs[index];
          final offer = offerOf(product, id);
          row.input = _input(product, need == null ? null : toBuy(need, product.unit, offer));
        }
      }
    });
  }

  @override
  void dispose() {
    _notes.dispose();
    _freight.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final sent = await widget.workspace.createPurchaseOrder(
      id: _id,
      supplierId: _supplierId,
      notes: _notes.text.trim(),
      items: [for (final row in _rows) _read(row)!],
      freight: parsePrice(_freight.text),
    );
    return savedMessage(
      'Pedido salvo. Toque nele em “Esperando chegar” para enviar ao fornecedor.',
      sent: sent,
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Novo pedido de compra')),
    body: FormBody(
      submitLabel: 'Salvar pedido',
      onSubmit: _save,
      children: [
        const Text('Confira e salve. Nada é enviado sozinho: depois você manda ao fornecedor.'),
        ContactField(
          choices: _choices,
          role: ContactRole.supplier,
          value: _supplierId,
          onChanged: _changeSupplier,
        ),
        if (widget.suggested?.supplier == null)
          const Text(
            'O fornecedor que você escolher vira o principal dos itens que não têm um, e os '
            'próximos pedidos já vêm com ele.',
            style: TextStyle(fontSize: 13),
          ),
        SupplyRows(
          workspace: widget.workspace,
          options: widget.workspace.supplies,
          newType: ProductKind.product,
          rows: _rows,
          itemLabel: 'Item',
          productLabel: 'O que comprar',
          start: _input,
          onChanged: () => setState(() {}),
          check: _checkPackages,
          notes: _notesOf,
        ),
        PriceField(
          controller: _freight,
          label: 'Frete em reais, se tiver',
          onChanged: () => setState(() {}),
        ),
        ..._summary(),
        TextFormField(
          controller: _notes,
          decoration: const InputDecoration(
            labelText: 'Observações, se quiser',
            helperText: 'Vão junto no pedido. Por exemplo, a marca ou o dia da entrega.',
          ),
          textCapitalization: TextCapitalization.sentences,
          minLines: 2,
          maxLines: 6,
          maxLength: 1000,
          buildCounter: noCounter,
        ),
      ],
    ),
  );

  String? _checkPackages(SupplyRow row, String quantity) => switch (_read(row)?.package) {
    final pack? when !isWholePackages(quantity, pack) => 'Peça ${pack.name} inteira, sem dividir.',
    _ => null,
  };

  /// O que a embalagem vira no estoque, o valor e o mínimo do fornecedor.
  List<Widget> _notesOf(SupplyRow row) {
    final line = _read(row);
    if (line == null) return const [];
    final (productId: _, :quantity, :package, :price) = line;
    final product = row.product!;
    final offer = offerOf(product, _supplierId);
    return [
      if ([
            if (package != null) 'Entra no estoque: ${formatStock(quantity, product.unit)}.',
            if (itemTotal(quantity, package, price) case final total?)
              'Valor: ${formatReais(total)}.',
          ]
          case final lines when lines.isNotEmpty)
        Text(lines.join('\n')),
      if (offer != null && isBelowMinimum(quantity, offer))
        Notice(
          'O mínimo deste fornecedor é '
          '${formatOrdered(toBuy('0', product.unit, offer), product.unit, offer.package)}.',
        ),
    ];
  }

  /// Total e prazo previstos. Sem o preço de algum item, não há como somar.
  List<Widget> _summary() {
    final lines = [for (final row in _rows) _read(row)];
    final total = lines.isEmpty || lines.contains(null) ? null : linesTotal(lines.nonNulls);
    final days = [
      for (final row in _rows)
        if (row.product case final product?) ?offerOf(product, _supplierId)?.deliveryDays,
    ];
    return [
      if (total != null)
        ExpectedTotal(total, freight: parsePrice(_freight.text), minOrder: _supplier?.minOrder),
      if (days.isNotEmpty) Text('Entrega prevista ${formatDelivery(days.reduce(max))}.'),
    ];
  }
}
