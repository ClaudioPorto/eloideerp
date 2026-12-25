import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/form.dart';
import '../widgets/message.dart';
import '../widgets/movement_fields.dart';

/// De onde o dinheiro saiu ou para onde foi, com as mesmas opções da web.
enum Origin {
  cash('Caixa', 'Dinheiro', 'Dinheiro'),
  bank('Banco', 'Pix, débito ou transferência', 'Pix, transferência ou depósito'),
  card('Cartão de crédito', 'Paga na fatura', ''),
  later('Ainda não paguei', 'Boleto, fiado ou a prazo', 'Fiado ou a prazo');

  const Origin(this._label, this._expenseHint, this._incomeHint);

  final String _label;
  final String _expenseHint;
  final String _incomeHint;

  static List<Origin> of(Kind kind) =>
      kind == Kind.expense ? values : values.where((origin) => origin != card).toList();

  String label(Kind kind) => this == later && kind == Kind.income ? 'Ainda não recebi' : _label;

  String hint(Kind kind) => kind == Kind.expense ? _expenseHint : _incomeHint;
}

typedef _Options = ({
  List<Account> accounts,
  List<CreditCard> cards,
  List<Option> categories,
  List<Option> contacts,
});

/// O único formulário de entradas e saídas. A origem diz o que falta perguntar.
/// Depois de salvar, fecha com a mensagem de sucesso.
class MovementScreen extends StatefulWidget {
  const MovementScreen({super.key, required this.workspace, this.start});

  final Workspace workspace;

  /// Origem marcada ao abrir. Sem ela, o banco ou, se não houver, o caixa.
  final Origin? start;

  @override
  State<MovementScreen> createState() => _MovementScreenState();
}

class _MovementScreenState extends State<MovementScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não duplica.
  final _id = const Uuid().v4();
  final _amount = TextEditingController();
  final _description = TextEditingController();
  final _installments = TextEditingController(text: '1');
  final _today = todayInBrazil();

  Kind _kind = Kind.expense;
  late Origin _origin = widget.start ?? Origin.bank;
  String? _categoryId;
  String? _accountId;
  CreditCard? _card;
  String? _contactId;
  late DateTime _paymentDate = _today;

  /// `null` enquanto a venda ou a compra é de hoje ou, se já foi paga, do dia do pagamento.
  DateTime? _competenceDate;
  DateTime? _dueDate;

  /// Fatura escolhida à mão. Sem escolha, vale a calculada.
  String? _invoice;

  @override
  void dispose() {
    _amount.dispose();
    _description.dispose();
    _installments.dispose();
    super.dispose();
  }

  int get _count => parseInstallments(_installments.text);
  bool get _isPaid => _origin == Origin.cash || _origin == Origin.bank;
  DateTime get _eventDate => _competenceDate ?? (_isPaid ? _paymentDate : _today);
  String get _event => _kind == Kind.expense ? 'compra' : 'venda';

  Future<_Options> _load() async {
    final workspace = widget.workspace;
    final [accounts, cards, categories, contacts] = await Future.wait([
      workspace.accounts(),
      workspace.cards(),
      workspace.categories(),
      workspace.contacts(),
    ]);
    accounts as List<Account>;
    cards as List<CreditCard>;
    if (cards.length == 1) _card = cards.single;
    if (widget.start == null && accounts.every((account) => account.isCash)) {
      _origin = Origin.cash;
    }
    _chooseOnly(accounts);
    return (accounts: accounts, cards: cards, categories: categories, contacts: contacts);
  }

  List<Account> _ofOrigin(List<Account> accounts) =>
      accounts.where((account) => account.isCash == (_origin == Origin.cash)).toList();

  /// Com um caixa ou um banco só, não há o que escolher.
  void _chooseOnly(List<Account> accounts) {
    final options = _ofOrigin(accounts);
    _accountId = options.length == 1 ? options.single.id : null;
  }

  Future<String> _save() async {
    final amount = parseReais(_amount.text)!;
    final description = _description.text.trim();
    if (_isPaid) {
      await widget.workspace.createEntry(
        id: _id,
        accountId: _accountId!,
        categoryId: _categoryId!,
        amount: amount,
        description: description,
        paymentDate: _paymentDate,
        competenceDate: _eventDate,
        contactId: _contactId,
      );
      return _kind == Kind.expense ? 'Saída salva.' : 'Entrada salva.';
    }
    final onCard = _origin == Origin.card;
    await widget.workspace.createTitle(
      id: _id,
      categoryId: _categoryId!,
      amount: amount,
      description: description,
      dueDate: onCard ? _invoice ?? _card!.invoiceFor(_eventDate) : toApiDate(_dueDate!),
      competenceDate: _eventDate,
      contactId: _contactId,
      cardId: onCard ? _card!.id : null,
      installments: _count,
    );
    if (onCard) return 'Compra salva na fatura.';
    return _count > 1 ? 'Parcelas salvas em “Em aberto”.' : 'Valor salvo em “Em aberto”.';
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Registrar entrada ou saída')),
    body: LoadView(
      load: _load,
      builder: (options, reload) => options.categories.isEmpty
          ? FullMessage(
              title: 'Falta uma categoria',
              text: 'Cadastre no site, em Financeiro, Contas e categorias.',
              onAction: reload,
            )
          : _fields(options),
    ),
  );

  Widget _fields(_Options options) {
    final categories = options.categories.where((category) => category.kind == _kind).toList();
    final accounts = _ofOrigin(options.accounts);
    final missing = switch (_origin) {
      Origin.cash when accounts.isEmpty => 'o caixa',
      Origin.bank when accounts.isEmpty => 'um banco',
      Origin.card when options.cards.isEmpty => 'um cartão',
      _ => null,
    };
    return FormBody(
      onSubmit: _save,
      enabled: categories.isNotEmpty && missing == null,
      children: [
        SegmentedButton(
          segments: const [
            ButtonSegment(value: Kind.expense, label: Text('Saída')),
            ButtonSegment(value: Kind.income, label: Text('Entrada')),
          ],
          selected: {_kind},
          onSelectionChanged: (kinds) => setState(() {
            _kind = kinds.single;
            _categoryId = null;
            // Não existe entrada no cartão de crédito.
            if (!Origin.of(_kind).contains(_origin)) {
              _origin = Origin.bank;
              _chooseOnly(options.accounts);
            }
          }),
        ),
        AmountField(controller: _amount),
        DescriptionField(controller: _description),
        CategoryField(
          kind: _kind,
          categories: categories,
          value: _categoryId,
          onChanged: (id) => _categoryId = id,
        ),
        _origins(options.accounts),
        if (missing != null)
          Text('Você ainda não cadastrou $missing. Cadastre no site, em Contas e categorias.')
        else
          ...switch (_origin) {
            Origin.cash || Origin.bank => _paidFields(accounts),
            Origin.card => _cardFields(options.cards),
            Origin.later => _laterFields(),
          },
        ContactField(
          workspace: widget.workspace,
          contacts: options.contacts,
          onChanged: (id) => _contactId = id,
        ),
      ],
    );
  }

  Widget _origins(List<Account> accounts) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        _kind == Kind.expense ? 'De onde sai o dinheiro?' : 'Onde entra o dinheiro?',
        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
      ),
      RadioGroup(
        groupValue: _origin,
        onChanged: (origin) => setState(() {
          _origin = origin!;
          _chooseOnly(accounts);
        }),
        child: Column(
          children: [
            for (final origin in Origin.of(_kind))
              RadioListTile(
                contentPadding: EdgeInsets.zero,
                value: origin,
                title: Text(origin.label(_kind)),
                subtitle: Text(origin.hint(_kind)),
              ),
          ],
        ),
      ),
    ],
  );

  List<Widget> _paidFields(List<Account> accounts) => [
    OptionField(
      // A escolha anterior não vale para a outra lista.
      key: ValueKey(_origin),
      label: _origin == Origin.cash ? 'Caixa' : 'Banco',
      options: accounts,
      value: _accountId,
      onChanged: (id) => _accountId = id,
    ),
    DateField(
      label: 'Data',
      value: _paymentDate,
      last: _today,
      onChanged: (date) => setState(() => _paymentDate = date),
    ),
    SwitchListTile(
      contentPadding: EdgeInsets.zero,
      title: Text('A $_event foi em outro dia'),
      value: _competenceDate != null,
      onChanged: (other) => setState(() => _competenceDate = other ? _paymentDate : null),
    ),
    if (_competenceDate != null) _eventDateField(),
  ];

  List<Widget> _cardFields(List<CreditCard> cards) => [
    OptionField(
      key: const ValueKey(Origin.card),
      label: 'Cartão',
      options: cards,
      value: _card?.id,
      onChanged: (id) => setState(() {
        _card = cards.firstWhere((card) => card.id == id);
        _invoice = null;
      }),
    ),
    _eventDateField(),
    InstallmentsField(
      controller: _installments,
      label: 'Em quantas vezes?',
      onChanged: () => setState(() {}),
    ),
    if (_card case final card?)
      InvoiceField(
        // Outra data ou outro cartão muda a fatura provável.
        key: ValueKey((card.id, _eventDate)),
        first: _count > 1,
        choices: card.invoicesAround(_eventDate),
        value: _invoice ?? card.invoiceFor(_eventDate),
        onChanged: (dueDate) => _invoice = dueDate,
      ),
  ];

  List<Widget> _laterFields() => [
    InstallmentsField(
      controller: _installments,
      label: 'Número de parcelas',
      onChanged: () => setState(() {}),
    ),
    DateField(
      label: _count > 1 ? 'Vencimento da primeira parcela' : 'Vencimento',
      value: _dueDate,
      last: DateTime(2099, 12, 31),
      onChanged: (date) => setState(() => _dueDate = date),
    ),
    if (_count > 1) const Text('As outras vencem uma por mês, no mesmo dia.'),
    _eventDateField(),
  ];

  Widget _eventDateField() => DateField(
    label: 'Data da $_event',
    value: _eventDate,
    last: DateTime(_today.year + 1, 12, 31),
    onChanged: (date) => setState(() {
      _competenceDate = date;
      _invoice = null;
    }),
  );
}
