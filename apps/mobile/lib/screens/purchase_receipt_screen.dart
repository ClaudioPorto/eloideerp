import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../purchases.dart';
import '../widgets/form.dart';
import '../widgets/measure_field.dart';
import '../widgets/message.dart';
import '../widgets/purchase_fields.dart';

/// Soma no estoque o que chegou e, se a pessoa quiser, já registra a despesa.
class PurchaseReceiptScreen extends StatefulWidget {
  const PurchaseReceiptScreen({super.key, required this.workspace, required this.order});

  final Workspace workspace;
  final PurchaseOrder order;

  @override
  State<PurchaseReceiptScreen> createState() => _PurchaseReceiptScreenState();
}

class _PurchaseReceiptScreenState extends State<PurchaseReceiptScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não duplica.
  final _id = const Uuid().v4();
  late final _expected = switch (orderedTotal(widget.order.items)) {
    final total? => withFreight(total, widget.order.freight),
    null => null,
  };
  late final _purchase = PurchaseInput(widget.workspace, amount: _expected);
  late final _arrived = [
    for (final item in widget.order.items)
      MeasureInput(
        orderMeasures(item.unit, item.package),
        start: toOrdered(item.quantity, item.unit, item.package),
      ),
  ];

  bool _pays = true;
  @override
  void dispose() {
    for (final input in _arrived) {
      input.dispose();
    }
    _purchase.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final sent = await widget.workspace.receivePurchaseOrder(
      widget.order,
      id: _id,
      items: [
        for (final (index, item) in widget.order.items.indexed)
          (productId: item.productId, quantity: _arrived[index].quantity!),
      ],
      expense: _pays ? _purchase.expense : null,
    );
    return savedMessage('A compra entrou no estoque.', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('A compra chegou')),
    body: FormBody(
      submitLabel: 'Colocar no estoque',
      onSubmit: _save,
      children: [
        const Text(
          'Quanto chegou? Se algo não veio, escreva 0.',
          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
        ),
        for (final (index, item) in widget.order.items.indexed)
          MeasureField(
            label: item.name,
            input: _arrived[index],
            allowsZero: true,
            onChanged: () => setState(() {}),
          ),
        // A API também recusa, mas sem internet o motivo só chegaria depois.
        FormField<void>(
          validator: (_) => _arrived.every((input) => input.quantity == '0')
              ? 'Se nada chegou, volte e cancele o pedido.'
              : null,
          builder: (field) => switch (field.errorText) {
            final error? => FormError(error),
            null => const SizedBox.shrink(),
          },
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Registrar o valor no Financeiro'),
          value: _pays,
          onChanged: (pays) => setState(() => _pays = pays),
        ),
        if (_pays) ...[
          PaidField(
            controller: _purchase.amount,
            label: r'Valor da compra (R$)',
            hint: _expected == null
                ? null
                : 'É o que o pedido previa, com o frete. Corrija se a nota veio diferente.',
          ),
          PurchaseFields(input: _purchase),
        ],
      ],
    ),
  );
}
