import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/form.dart';

/// Registra que a pessoa já pagou ou entregou, ou desfaz. Não paga nem transmite nada.
class ObligationScreen extends StatefulWidget {
  const ObligationScreen({super.key, required this.workspace, required this.obligation});

  final Workspace workspace;
  final Obligation obligation;

  @override
  State<ObligationScreen> createState() => _ObligationScreenState();
}

class _ObligationScreenState extends State<ObligationScreen> {
  final _today = todayInBrazil();
  late DateTime _doneOn = _today;

  Future<String> _save(DateTime? doneOn) async {
    final sent = await widget.workspace.mark(widget.obligation, doneOn);
    return savedMessage(doneOn == null ? 'Registro desfeito.' : 'Registro salvo.', sent: sent);
  }

  @override
  Widget build(BuildContext context) {
    final Obligation(:name, :isPayment, :dueDate, :doneOn) = widget.obligation;
    final heading = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(name, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600)),
        Text('Vencimento em ${formatDate(dueDate)}'),
      ],
    );
    return Scaffold(
      appBar: AppBar(title: Text(isPayment ? 'Registrar pagamento' : 'Registrar entrega')),
      body: doneOn == null
          ? FormBody(
              onSubmit: () => _save(_doneOn),
              children: [
                heading,
                Text(
                  isPayment
                      ? 'Use depois de pagar a guia. O EloideERP não emite a guia nem faz o '
                            'pagamento: isso é feito nos sites do governo e no seu banco.'
                      : 'Use depois de enviar a declaração. O EloideERP não envia a declaração: '
                            'isso é feito no site do governo.',
                ),
                DateField(
                  label: isPayment ? 'Dia do pagamento' : 'Dia da entrega',
                  value: _doneOn,
                  last: _today,
                  onChanged: (date) => setState(() => _doneOn = date),
                ),
              ],
            )
          : FormBody(
              onSubmit: () => _save(null),
              submitLabel: 'Desfazer registro',
              children: [
                heading,
                Text('${isPayment ? 'Pago' : 'Entregue'} em ${formatDate(doneOn)}'),
                const Text('Desfazer volta a deixar em aberto aqui. Nada muda na Receita Federal.'),
              ],
            ),
    );
  }
}
