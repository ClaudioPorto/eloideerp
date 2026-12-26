import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/choice_fields.dart';
import '../widgets/form.dart';
import '../widgets/movement_fields.dart';

/// Transforma o orçamento em venda. O valor e o cliente já vêm dele.
class ApproveQuoteScreen extends StatefulWidget {
  const ApproveQuoteScreen({super.key, required this.workspace, required this.quote});

  final Workspace workspace;
  final Quote quote;

  @override
  State<ApproveQuoteScreen> createState() => _ApproveQuoteScreenState();
}

class _ApproveQuoteScreenState extends State<ApproveQuoteScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não vende duas vezes.
  final _id = const Uuid().v4();
  final _installments = TextEditingController(text: '1');
  final _today = todayInBrazil();
  late final _choices = Choices(widget.workspace);
  late String? _accountId = _choices.onlyAccount();
  late String? _categoryId = switch (_choices.categories
      .where((category) => category.kind == Kind.income)
      .toList()) {
    [final category] => category.id,
    _ => null,
  };
  late DateTime _saleDate = _today;
  bool _received = true;
  DateTime? _dueDate;

  @override
  void dispose() {
    _installments.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final sent = await widget.workspace.approveQuote(
      widget.quote,
      id: _id,
      categoryId: _categoryId!,
      saleDate: _saleDate,
      accountId: _received ? _accountId : null,
      dueDate: _received ? null : _dueDate,
      installments: _received ? 1 : parseInstallments(_installments.text),
    );
    return savedMessage(
      _received ? 'Venda registrada.' : 'Venda registrada em “Em aberto”.',
      sent: sent,
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Nova venda')),
    body: FormBody(
      submitLabel: 'Registrar venda',
      onSubmit: _save,
      children: [
        Text(
          '${widget.quote.name}, ${widget.quote.contact.name}\n${formatReais(widget.quote.total)}',
          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
        ),
        const Text('Você já recebeu?', style: TextStyle(fontWeight: FontWeight.w600)),
        SegmentedButton(
          segments: const [
            ButtonSegment(value: true, label: Text('Já recebi')),
            ButtonSegment(value: false, label: Text('Ainda não')),
          ],
          selected: {_received},
          onSelectionChanged: (received) => setState(() {
            _received = received.single;
            // O dinheiro não pode ter entrado em um dia que ainda não chegou.
            if (_saleDate.isAfter(_today)) _saleDate = _today;
          }),
        ),
        if (_received)
          AccountField(
            choices: _choices,
            label: 'Onde entrou o dinheiro?',
            date: _saleDate,
            value: _accountId,
            onChanged: (id) => setState(() => _accountId = id),
          )
        else ...[
          InstallmentsField(
            controller: _installments,
            label: 'Número de parcelas',
            onChanged: () => setState(() {}),
          ),
          DateField(
            label: parseInstallments(_installments.text) > 1
                ? 'Vencimento da primeira parcela'
                : 'Vencimento',
            value: _dueDate,
            last: DateTime(2099, 12, 31),
            onChanged: (date) => setState(() => _dueDate = date),
          ),
        ],
        DateField(
          label: _received ? 'Data' : 'Data da venda',
          value: _saleDate,
          last: _received ? _today : DateTime(_today.year + 1, 12, 31),
          onChanged: (date) => setState(() => _saleDate = date),
        ),
        CategoryField(
          choices: _choices,
          kind: Kind.income,
          value: _categoryId,
          onChanged: (id) => setState(() => _categoryId = id),
        ),
      ],
    ),
  );
}
