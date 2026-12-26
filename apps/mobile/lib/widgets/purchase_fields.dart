import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import 'choice_fields.dart';
import 'form.dart';
import 'movement_fields.dart';

/// O que se digita sobre o pagamento de uma compra. Quem cria chama `dispose`.
class PurchaseInput {
  PurchaseInput(this.workspace, {String? amount})
    : amount = TextEditingController(text: amount == null ? '' : typedAmount(amount));

  final Workspace workspace;
  final TextEditingController amount;
  final _installments = TextEditingController(text: '1');
  final _today = todayInBrazil();
  late final _choices = Choices(workspace);

  late Origin _origin = workspace.accounts.every((account) => account.isCash)
      ? Origin.cash
      : Origin.bank;
  String? _categoryId;
  late String? _accountId = _onlyAccount;
  late CreditCard? _card = workspace.cards.length == 1 ? workspace.cards.single : null;
  late DateTime date = _today;
  DateTime? _dueDate;

  /// Fatura escolhida à mão. Sem escolha, vale a calculada.
  String? _invoice;

  bool get _isPaid => _origin == Origin.cash || _origin == Origin.bank;
  int get _count => parseInstallments(_installments.text);
  String? get _onlyAccount => _choices.onlyAccount(cash: _origin == Origin.cash);

  /// Só com os campos válidos.
  PurchaseExpense get expense => (
    categoryId: _categoryId!,
    amount: parseReais(amount.text)!,
    purchaseDate: date,
    accountId: _isPaid ? _accountId : null,
    dueDate: switch (_origin) {
      Origin.card => _invoice ?? _card!.invoiceFor(date),
      Origin.later => toApiDate(_dueDate!),
      _ => null,
    },
    installments: _isPaid ? 1 : _count,
    cardId: _origin == Origin.card ? _card!.id : null,
  );

  void dispose() {
    amount.dispose();
    _installments.dispose();
  }
}

/// Valor de uma compra, em reais.
class PaidField extends StatelessWidget {
  const PaidField({super.key, required this.controller, required this.label, this.hint});

  final TextEditingController controller;
  final String label;
  final String? hint;

  @override
  Widget build(BuildContext context) => TextFormField(
    controller: controller,
    decoration: InputDecoration(labelText: label, helperText: hint, helperMaxLines: 3),
    keyboardType: const TextInputType.numberWithOptions(decimal: true),
    maxLength: 24,
    buildCounter: noCounter,
    validator: (value) => switch (parsePrice(value ?? '')) {
      final amount? when toCents(amount) > BigInt.zero => null,
      _ => 'Informe o valor com vírgula nos centavos, por exemplo 1.234,56.',
    },
  );
}

/// Categoria, de onde sai o dinheiro e as datas. O valor fica fora, com quem usa.
class PurchaseFields extends StatefulWidget {
  const PurchaseFields({super.key, required this.input, this.alreadyMade = false});

  final PurchaseInput input;

  /// Se a compra não pode ser de um dia que ainda não chegou.
  final bool alreadyMade;

  @override
  State<PurchaseFields> createState() => _PurchaseFieldsState();
}

class _PurchaseFieldsState extends State<PurchaseFields> {
  PurchaseInput get _input => widget.input;

  @override
  Widget build(BuildContext context) {
    final PurchaseInput(:_choices, :_origin, :_isPaid, :_today, :_count, :date) = _input;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 16,
      children: [
        CategoryField(
          choices: _choices,
          kind: Kind.expense,
          value: _input._categoryId,
          onChanged: (id) => setState(() => _input._categoryId = id),
        ),
        OriginField(
          kind: Kind.expense,
          value: _origin,
          onChanged: (origin) => setState(() {
            _input._origin = origin;
            _input._accountId = _input._onlyAccount;
            // O dinheiro não pode ter saído em um dia que ainda não chegou.
            if (_input._isPaid && date.isAfter(_today)) _input.date = _today;
          }),
        ),
        if (_isPaid)
          AccountField(
            choices: _choices,
            label: _origin == Origin.cash ? 'Caixa' : 'Banco',
            cash: _origin == Origin.cash,
            date: date,
            value: _input._accountId,
            onChanged: (id) => setState(() => _input._accountId = id),
          ),
        if (_origin == Origin.card)
          CardField(
            choices: _choices,
            value: _input._card?.id,
            onChanged: (id) => setState(() {
              _input._card = _choices.cards.firstWhere((card) => card.id == id);
              _input._invoice = null;
            }),
          ),
        DateField(
          label: _isPaid ? 'Data' : 'Data da compra',
          value: date,
          last: _isPaid || widget.alreadyMade ? _today : DateTime(_today.year + 1, 12, 31),
          onChanged: (date) => setState(() {
            _input.date = date;
            _input._invoice = null;
          }),
        ),
        if (!_isPaid)
          InstallmentsField(
            controller: _input._installments,
            label: _origin == Origin.card ? 'Em quantas vezes?' : 'Número de parcelas',
            onChanged: () => setState(() {}),
          ),
        if (_input._card case final card? when _origin == Origin.card)
          InvoiceField(
            // Outra data ou outro cartão muda a fatura provável.
            key: ValueKey((card.id, date)),
            first: _count > 1,
            choices: card.invoicesAround(date),
            value: _input._invoice ?? card.invoiceFor(date),
            onChanged: (dueDate) => _input._invoice = dueDate,
          ),
        if (_origin == Origin.later)
          DateField(
            label: _count > 1 ? 'Vencimento da primeira parcela' : 'Vencimento',
            value: _input._dueDate,
            last: DateTime(2099, 12, 31),
            onChanged: (date) => setState(() => _input._dueDate = date),
          ),
      ],
    );
  }
}
