import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../purchases.dart';
import '../widgets/choice_fields.dart';
import '../widgets/form.dart';
import '../widgets/measure_field.dart';
import '../widgets/message.dart';
import '../widgets/movement_fields.dart';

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
  late final _amount = TextEditingController(
    text: switch (_expected) {
      final expected? => typedAmount(expected),
      null => '',
    },
  );
  final _installments = TextEditingController(text: '1');
  final _today = todayInBrazil();
  late final _choices = Choices(widget.workspace);
  late final _arrived = [
    for (final item in widget.order.items)
      MeasureInput(
        orderMeasures(item.unit, item.package),
        start: toOrdered(item.quantity, item.unit, item.package),
      ),
  ];

  bool _pays = true;
  late Origin _origin = widget.workspace.accounts.every((account) => account.isCash)
      ? Origin.cash
      : Origin.bank;
  String? _categoryId;
  late String? _accountId = _onlyAccount;
  late CreditCard? _card = widget.workspace.cards.length == 1
      ? widget.workspace.cards.single
      : null;
  late DateTime _date = _today;
  DateTime? _dueDate;

  /// Fatura escolhida à mão. Sem escolha, vale a calculada.
  String? _invoice;

  @override
  void dispose() {
    for (final input in _arrived) {
      input.dispose();
    }
    _amount.dispose();
    _installments.dispose();
    super.dispose();
  }

  bool get _isPaid => _origin == Origin.cash || _origin == Origin.bank;
  int get _count => parseInstallments(_installments.text);
  String? get _onlyAccount => _choices.onlyAccount(cash: _origin == Origin.cash);

  PurchaseExpense get _expense => (
    categoryId: _categoryId!,
    amount: parseReais(_amount.text)!,
    purchaseDate: _date,
    accountId: _isPaid ? _accountId : null,
    dueDate: switch (_origin) {
      Origin.card => _invoice ?? _card!.invoiceFor(_date),
      Origin.later => toApiDate(_dueDate!),
      _ => null,
    },
    installments: _isPaid ? 1 : _count,
    cardId: _origin == Origin.card ? _card!.id : null,
  );

  Future<String> _save() async {
    final sent = await widget.workspace.receivePurchaseOrder(
      widget.order,
      id: _id,
      items: [
        for (final (index, item) in widget.order.items.indexed)
          (productId: item.productId, quantity: _arrived[index].quantity!),
      ],
      expense: _pays ? _expense : null,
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
        if (_pays) ..._expenseFields(),
      ],
    ),
  );

  List<Widget> _expenseFields() => [
    TextFormField(
      controller: _amount,
      decoration: InputDecoration(
        labelText: 'Valor da compra (R\$)',
        helperText: _expected == null
            ? null
            : 'É o que o pedido previa, com o frete. Corrija se a nota veio diferente.',
        helperMaxLines: 3,
      ),
      keyboardType: const TextInputType.numberWithOptions(decimal: true),
      maxLength: 24,
      buildCounter: noCounter,
      validator: (value) => switch (parsePrice(value ?? '')) {
        final amount? when toCents(amount) > BigInt.zero => null,
        _ => 'Informe o valor com vírgula nos centavos, por exemplo 1.234,56.',
      },
    ),
    CategoryField(
      choices: _choices,
      kind: Kind.expense,
      value: _categoryId,
      onChanged: (id) => setState(() => _categoryId = id),
    ),
    OriginField(
      kind: Kind.expense,
      value: _origin,
      onChanged: (origin) => setState(() {
        _origin = origin;
        _accountId = _onlyAccount;
        // O dinheiro não pode ter saído em um dia que ainda não chegou.
        if (_isPaid && _date.isAfter(_today)) _date = _today;
      }),
    ),
    if (_isPaid)
      AccountField(
        choices: _choices,
        label: _origin == Origin.cash ? 'Caixa' : 'Banco',
        cash: _origin == Origin.cash,
        date: _date,
        value: _accountId,
        onChanged: (id) => setState(() => _accountId = id),
      ),
    if (_origin == Origin.card)
      CardField(
        choices: _choices,
        value: _card?.id,
        onChanged: (id) => setState(() {
          _card = _choices.cards.firstWhere((card) => card.id == id);
          _invoice = null;
        }),
      ),
    DateField(
      label: _isPaid ? 'Data' : 'Data da compra',
      value: _date,
      last: _isPaid ? _today : DateTime(_today.year + 1, 12, 31),
      onChanged: (date) => setState(() {
        _date = date;
        _invoice = null;
      }),
    ),
    if (!_isPaid)
      InstallmentsField(
        controller: _installments,
        label: _origin == Origin.card ? 'Em quantas vezes?' : 'Número de parcelas',
        onChanged: () => setState(() {}),
      ),
    if (_card case final card? when _origin == Origin.card)
      InvoiceField(
        // Outra data ou outro cartão muda a fatura provável.
        key: ValueKey((card.id, _date)),
        first: _count > 1,
        choices: card.invoicesAround(_date),
        value: _invoice ?? card.invoiceFor(_date),
        onChanged: (dueDate) => _invoice = dueDate,
      ),
    if (_origin == Origin.later)
      DateField(
        label: _count > 1 ? 'Vencimento da primeira parcela' : 'Vencimento',
        value: _dueDate,
        last: DateTime(2099, 12, 31),
        onChanged: (date) => setState(() => _dueDate = date),
      ),
  ];
}
