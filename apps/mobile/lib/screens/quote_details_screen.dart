import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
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
