import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/cards.dart';
import '../widgets/form.dart';
import '../widgets/message.dart';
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

class _QuoteDetailsScreenState extends State<QuoteDetailsScreen> {
  bool _sending = false;
  String? _error;

  Future<void> _open(Widget screen) async {
    final saved = await Navigator.of(context)
        .push<String>(MaterialPageRoute(builder: (_) => screen));
    if (saved != null && mounted) Navigator.of(context).pop(saved);
  }

  Future<void> _share(BuildContext button) async {
    // O iPad mostra a lista de aplicativos ao lado do botão.
    final box = button.findRenderObject()! as RenderBox;
    setState(() => _error = null);
    try {
      await SharePlus.instance.share(
        ShareParams(
          text: widget.quote.text(widget.workspace.companyName),
          subject: widget.quote.name,
          sharePositionOrigin: box.localToGlobal(Offset.zero) & box.size,
        ),
      );
    } on Object catch (error) {
      if (mounted) setState(() => _error = errorText(error));
    }
  }

  Future<void> _refuse() async {
    final confirmed = await confirm(
      context,
      title: 'O cliente recusou?',
      text: 'O orçamento sai desta lista. Se ele mudar de ideia, reabra no site.',
      action: 'Recusou',
    );
    if (!confirmed || !mounted) return;
    final route = ModalRoute.of<String>(context)!;
    final navigator = Navigator.of(context);
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      final sent = await widget.workspace.refuseQuote(widget.quote);
      if (!mounted) return;
      final message = savedMessage('Orçamento marcado como recusado.', sent: sent);
      // A trava pode ter coberto a tela durante o envio.
      route.isCurrent ? navigator.pop(message) : navigator.removeRoute(route, message);
    } on Object catch (error) {
      if (mounted) {
        setState(() {
          _sending = false;
          _error = errorText(error);
        });
      }
    }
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
                if (_error case final error?) FormError(error),
                Builder(
                  builder: (button) => FilledButton.icon(
                    onPressed: _sending ? null : () => _share(button),
                    icon: const Icon(Icons.send_outlined),
                    label: const Text('Enviar ao cliente'),
                  ),
                ),
                OutlinedButton(
                  onPressed: _sending
                      ? null
                      : () => _open(
                          ApproveQuoteScreen(workspace: widget.workspace, quote: widget.quote),
                        ),
                  child: const Text('Cliente aprovou'),
                ),
                OutlinedButton(
                  onPressed: _sending ? null : _refuse,
                  child: Text(_sending ? 'Salvando…' : 'Cliente recusou'),
                ),
                TextButton(
                  onPressed: _sending
                      ? null
                      : () => _open(QuoteScreen(workspace: widget.workspace, quote: widget.quote)),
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
