import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../vehicles.dart';
import '../widgets/cards.dart';
import '../widgets/message.dart';
import '../widgets/record_actions.dart';
import '../widgets/shortage_notice.dart';
import 'approve_quote_screen.dart';
import 'quote_screen.dart';

/// Um orçamento, para enviar, editar ou dizer o que o cliente respondeu. Depois de gravar algo,
/// fecha com a mensagem de sucesso.
class QuoteDetailsScreen extends StatefulWidget {
  const QuoteDetailsScreen({super.key, required this.workspace, required this.quote});

  final Workspace workspace;
  final Quote quote;

  @override
  State<QuoteDetailsScreen> createState() => _QuoteDetailsScreenState();
}

class _QuoteDetailsScreenState extends State<QuoteDetailsScreen> with RecordActions {
  void _refuse() => confirmAndRecord(
    title: 'O cliente recusou?',
    text: 'O orçamento sai desta lista. Se ele mudar de ideia, reabra no site.',
    action: 'Recusou',
    record: () => widget.workspace.refuseQuote(widget.quote),
    done: 'Orçamento marcado como recusado.',
  );

  /// Sem nenhum custo conhecido, o lucro seria o preço inteiro.
  static bool _hasCost(Quote quote) => switch (quote.result) {
    final result? => result.perKm != null || result.withoutCost.length < quote.items.length,
    null => quote.unsent,
  };

  static Widget _result(Quote quote) {
    final result = quote.result;
    return Section(
      title: 'Custo e lucro',
      note: [
        'Só você vê. Com os custos de hoje, até você vender.',
        if (quote.vehicle case final vehicle?) 'Veículo: ${vehicle.name}.',
      ].join(' '),
      children: [
        if (result == null)
          const Text('O lucro aparece depois que o orçamento for enviado.')
        else ...[
          Amount('Custo', result.cost),
          Amount('Lucro', result.profit, strong: true),
          if (result.perKm case (:final price, :final cost, :final profit)) ...[
            ItemLine('Preço por km', formatUnitCost(price)),
            ItemLine('Custo por km', formatUnitCost(cost)),
            ItemLine('Lucro por km', formatUnitCost(profit)),
          ],
          if (result.withoutCost.isNotEmpty)
            Text(
              'Ainda sem custo, e por isso o lucro pode ser menor: ${result.withoutCost.join(', ')}.',
            ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final Quote(:name, :contact, :issueDate, :validUntil, :items, :discount, :total, :notes) =
        widget.quote;
    return Scaffold(
      appBar: AppBar(title: Text(name)),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 12,
              children: [
                Section(
                  title: contact.name,
                  note: notes,
                  children: [
                    Text(
                      [
                        'Data: ${formatDate(issueDate)}',
                        if (validUntil != null) 'Válido até ${formatDate(validUntil)}',
                        if (widget.quote.unsent) unsentNote,
                      ].join('\n'),
                    ),
                    for (final item in items)
                      Item(
                        title: item.description,
                        detail:
                            '${formatQuantity(item.quantity)} × '
                            '${formatReais(sumAmounts([item.unitPrice]))}',
                        value: formatReais(item.total),
                      ),
                    if (toCents(discount) > BigInt.zero) Amount('Desconto', sumAmounts([discount])),
                    Amount('Total', total, strong: true),
                  ],
                ),
                if (_hasCost(widget.quote)) _result(widget.quote),
                ShortageNotice(
                  sync: widget.workspace.sync,
                  title: 'Para atender, falta no estoque',
                  demands: widget.quote.needs,
                  reason: 'o ${name.toLowerCase()}',
                  note: 'Você pode registrar a venda mesmo assim.',
                ),
                if (error case final error?) FormError(error),
                Builder(
                  builder: (button) => FilledButton.icon(
                    onPressed: sending
                        ? null
                        : () => share(
                            button,
                            subject: name,
                            text: widget.quote.text(widget.workspace.companyName),
                          ),
                    icon: const Icon(Icons.send_outlined),
                    label: const Text('Enviar ao cliente'),
                  ),
                ),
                OutlinedButton(
                  onPressed: sending
                      ? null
                      : () => openAndClose(
                          ApproveQuoteScreen(workspace: widget.workspace, quote: widget.quote),
                        ),
                  child: const Text('Cliente aprovou'),
                ),
                OutlinedButton(
                  onPressed: sending ? null : _refuse,
                  child: Text(sending ? 'Salvando…' : 'Cliente recusou'),
                ),
                TextButton(
                  onPressed: sending
                      ? null
                      : () => openAndClose(
                          QuoteScreen(workspace: widget.workspace, quote: widget.quote),
                        ),
                  child: const Text('Editar orçamento'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
