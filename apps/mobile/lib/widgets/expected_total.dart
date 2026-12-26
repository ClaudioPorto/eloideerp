import 'package:material_ui/material_ui.dart';

import '../format.dart';
import '../purchases.dart';
import 'notice.dart';

/// Quanto a compra deve custar com o frete, e o aviso se não chega ao pedido mínimo do fornecedor.
class ExpectedTotal extends StatelessWidget {
  const ExpectedTotal(this.subtotal, {super.key, this.freight, this.minOrder});

  /// Os itens, sem o frete.
  final String subtotal;
  final String? freight;
  final String? minOrder;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 8,
    children: [
      Text.rich(
        TextSpan(
          text: 'Total previsto: ${formatReais(withFreight(subtotal, freight))}',
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
          children: [
            if (freight case final freight? when toCents(freight) > BigInt.zero)
              TextSpan(
                text: ' com ${formatReais(sumAmounts([freight]))} de frete',
                style: const TextStyle(fontWeight: FontWeight.w400),
              ),
          ],
        ),
      ),
      if (missingToMinimum(subtotal, minOrder) case final missing?)
        Notice(
          'Abaixo do pedido mínimo de ${formatReais(minOrder!)}. Faltam ${formatReais(missing)}.',
        ),
    ],
  );
}
