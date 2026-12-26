import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../stock.dart';
import '../widgets/choice_fields.dart';
import '../widgets/form.dart';
import 'product_screen.dart';

const _maxItems = 50;

/// O que está sendo digitado em um item.
class _Row {
  _Row([QuoteItem? item])
    : productId = item?.productId,
      description = TextEditingController(text: item?.description),
      quantity = TextEditingController(text: formatQuantity(item?.quantity ?? '1')),
      unitPrice = TextEditingController(text: item == null ? '' : typedAmount(item.unitPrice));

  String? productId;
  final TextEditingController description;
  final TextEditingController quantity;
  final TextEditingController unitPrice;

  /// `null` enquanto falta a quantidade ou o preço.
  QuoteItem? get item => switch ((parseQuantity(quantity.text), parsePrice(unitPrice.text))) {
    (final quantity?, final unitPrice?) => QuoteItem(
      productId: productId,
      description: description.text.trim(),
      quantity: quantity,
      unitPrice: unitPrice,
    ),
    _ => null,
  };

  void dispose() {
    description.dispose();
    quantity.dispose();
    unitPrice.dispose();
  }
}

/// Monta um orçamento ou, com `quote`, muda um que o cliente ainda não respondeu.
class QuoteScreen extends StatefulWidget {
  const QuoteScreen({super.key, required this.workspace, this.quote});

  final Workspace workspace;
  final Quote? quote;

  @override
  State<QuoteScreen> createState() => _QuoteScreenState();
}

class _QuoteScreenState extends State<QuoteScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não duplica.
  final _id = const Uuid().v4();
  final _today = todayInBrazil();
  late final _choices = Choices(widget.workspace);
  late final List<_Row> _rows = switch (widget.quote) {
    final quote? => quote.items.map(_Row.new).toList(),
    null => [_Row()],
  };
  late final _discount = TextEditingController(
    text: switch (widget.quote?.discount) {
      final discount? when toCents(discount) > BigInt.zero => typedAmount(discount),
      _ => '',
    },
  );
  late final _notes = TextEditingController(text: widget.quote?.notes);
  late String? _contactId = widget.quote?.contact.id;
  late DateTime _issueDate = switch (widget.quote) {
    final quote? => DateTime.parse(quote.issueDate),
    null => _today,
  };
  late String? _vehicleId =
      widget.quote?.vehicle?.id ??
      // Se o orçamento já tinha a viagem sem veículo, foi escolha da pessoa.
      (widget.quote != null && _hasTrip ? null : widget.workspace.vehicles.firstOrNull?.id);
  late DateTime? _validUntil = DateTime.tryParse(widget.quote?.validUntil ?? '');

  @override
  void initState() {
    super.initState();
    if (widget.quote case final quote?) {
      Choices.keep(_choices.contacts, quote.contact);
      for (final item in quote.items) {
        final product = widget.workspace.catalog
            .where((product) => product.id == item.productId)
            .firstOrNull;
        if (product != null) Choices.keep(_choices.products, product);
      }
    }
  }

  @override
  void dispose() {
    for (final row in _rows) {
      row.dispose();
    }
    _discount.dispose();
    _notes.dispose();
    super.dispose();
  }

  /// Soma do que já está preenchido, menos o desconto.
  BigInt get _total =>
      toCents(sumAmounts(_rows.map((row) => row.item?.total ?? '0'))) -
      toCents(parsePrice(_discount.text) ?? '0');

  /// Se algum item é vendido por km.
  bool get _hasTrip => _rows.any((row) => _measure(row) == Unit.kilometer.label);

  /// Medida do produto escolhido, se não for por unidade.
  String? _measure(_Row row) =>
      switch (_choices.products.where((product) => product.id == row.productId).firstOrNull?.unit) {
        null || Unit.unit => null,
        final unit => unit.label,
      };

  void _refresh(String _) => setState(() {});

  Future<String> _save() async {
    final sent = await widget.workspace.saveQuote(
      id: _id,
      quote: widget.quote,
      contactId: _contactId!,
      issueDate: _issueDate,
      validUntil: _validUntil,
      discount: parsePrice(_discount.text) ?? '0',
      notes: _notes.text.trim(),
      items: [for (final row in _rows) row.item!],
      total: fromCents(_total),
      vehicleId: _hasTrip ? _vehicleId : null,
    );
    return savedMessage('Orçamento salvo.', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.quote == null ? 'Novo orçamento' : 'Editar orçamento')),
    body: FormBody(
      submitLabel: 'Salvar orçamento',
      onSubmit: _save,
      children: [
        ContactField(
          choices: _choices,
          role: ContactRole.customer,
          value: _contactId,
          onChanged: (id) => setState(() => _contactId = id),
        ),
        for (final (index, row) in _rows.indexed) _item(index, row),
        if (_rows.length < _maxItems)
          OutlinedButton.icon(
            onPressed: () => setState(() => _rows.add(_Row())),
            icon: const Icon(Icons.add),
            label: const Text('Mais um item'),
          ),
        if (_hasTrip && _vehicles.isNotEmpty) _vehicleField(),
        TextFormField(
          controller: _discount,
          decoration: const InputDecoration(labelText: 'Desconto em reais, se quiser'),
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          textInputAction: TextInputAction.next,
          maxLength: 24,
          buildCounter: noCounter,
          onChanged: _refresh,
          validator: (value) => (value ?? '').trim().isNotEmpty && parsePrice(value!) == null
              ? 'Informe o desconto com vírgula nos centavos, por exemplo 10,50.'
              : _rows.every((row) => row.item != null) && _total <= BigInt.zero
              ? 'O total precisa ser maior que zero.'
              : null,
        ),
        Text(
          'Total: ${formatReais(fromCents(_total > BigInt.zero ? _total : BigInt.zero))}',
          style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
        ),
        DateField(
          label: 'Data',
          value: _issueDate,
          last: DateTime(2099, 12, 31),
          onChanged: (date) => setState(() {
            _issueDate = date;
            if (_validUntil?.isBefore(date) ?? false) _validUntil = date;
          }),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Tem prazo de validade'),
          value: _validUntil != null,
          onChanged: (limited) => setState(
            () => _validUntil = limited
                ? DateTime(_issueDate.year, _issueDate.month, _issueDate.day + 15)
                : null,
          ),
        ),
        if (_validUntil case final date?)
          DateField(
            label: 'Vale até',
            value: date,
            first: _issueDate,
            last: DateTime(2099, 12, 31),
            onChanged: (date) => setState(() => _validUntil = date),
          ),
        TextFormField(
          controller: _notes,
          decoration: const InputDecoration(
            labelText: 'Observações, se quiser',
            helperText: 'Aparecem para o cliente, como o prazo de entrega.',
            helperMaxLines: 2,
          ),
          textCapitalization: TextCapitalization.sentences,
          minLines: 2,
          maxLines: 6,
          maxLength: 1000,
          buildCounter: noCounter,
        ),
      ],
    ),
  );

  /// Com o do orçamento, mesmo que tenha sido arquivado depois.
  List<Option> get _vehicles => [
    ...widget.workspace.vehicles,
    if (widget.quote?.vehicle case final vehicle?
        when widget.workspace.vehicles.every((item) => item.id != vehicle.id))
      vehicle,
  ];

  Widget _vehicleField() => DropdownButtonFormField<String>(
    initialValue: _vehicleId,
    isExpanded: true,
    decoration: const InputDecoration(
      labelText: 'Veículo da viagem',
      helperText: 'O custo de cada km é o dele. Não aparece para o cliente.',
      helperMaxLines: 2,
    ),
    items: [
      const DropdownMenuItem(child: Text('Não sei ainda')),
      for (final vehicle in _vehicles)
        DropdownMenuItem(
          value: vehicle.id,
          child: Text(vehicle.name, overflow: TextOverflow.ellipsis),
        ),
    ],
    onChanged: (id) => setState(() => _vehicleId = id),
  );

  Widget _item(int index, _Row row) => Card(
    // Tirar um item não troca o que foi digitado nos outros.
    key: ObjectKey(row),
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'Item ${index + 1}',
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                ),
              ),
              if (_rows.length > 1)
                IconButton(
                  tooltip: 'Tirar item ${index + 1}',
                  icon: const Icon(Icons.delete_outline),
                  onPressed: () {
                    setState(() => _rows.removeAt(index));
                    // Os campos ainda estão na tela até ela ser refeita.
                    WidgetsBinding.instance.addPostFrameCallback((_) => row.dispose());
                  },
                ),
            ],
          ),
          ..._picker(row),
          TextFormField(
            controller: row.description,
            decoration: const InputDecoration(labelText: 'Produto ou serviço'),
            textCapitalization: TextCapitalization.sentences,
            textInputAction: TextInputAction.next,
            maxLength: 140,
            buildCounter: noCounter,
            onChanged: (typed) => _describe(row, typed.trim()),
            validator: (value) =>
                (value ?? '').trim().isEmpty ? 'Informe o produto ou serviço.' : null,
          ),
          TextFormField(
            controller: row.quantity,
            decoration: InputDecoration(labelText: 'Quantidade', suffixText: _measure(row)),
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            textInputAction: TextInputAction.next,
            maxLength: 10,
            buildCounter: noCounter,
            onChanged: _refresh,
            validator: (value) => switch (parseQuantity(value ?? '')) {
              final quantity? when double.parse(quantity) > 0 => null,
              _ => 'Informe a quantidade, como 2 ou 1,5.',
            },
          ),
          TextFormField(
            controller: row.unitPrice,
            decoration: const InputDecoration(labelText: 'Preço de cada (R\$)'),
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            textInputAction: TextInputAction.next,
            maxLength: 24,
            buildCounter: noCounter,
            onChanged: _refresh,
            validator: (value) => parsePrice(value ?? '') == null
                ? 'Informe o preço com vírgula nos centavos, por exemplo 45,90.'
                : null,
          ),
          if (row.item case final item?) Text(formatReais(item.total), textAlign: TextAlign.end),
        ],
      ),
    ),
  );

  /// Digitar o nome de um produto da lista é o mesmo que escolher. Apagar o nome solta o item.
  void _describe(_Row row, String typed) => setState(() {
    final same = _choices.products.where((product) => product.name == typed).firstOrNull;
    row.productId = same?.id ?? (typed.isEmpty ? null : row.productId);
  });

  /// Preenche o item com o que está cadastrado, ou cadastra o que foi digitado.
  List<Widget> _picker(_Row row) {
    final typed = row.description.text.trim();
    final chosen = _choices.products.where((product) => product.id == row.productId).firstOrNull;
    void pick(Product? product) => setState(() {
      row.productId = product?.id;
      row.description.text = product?.name ?? '';
      row.unitPrice.text = switch (product?.price) {
        final price? => typedAmount(price),
        null => '',
      };
    });
    return [
      if (_choices.products.isNotEmpty)
        DropdownButtonFormField<String>(
          // Digitar um nome da lista também escolhe.
          key: ValueKey((chosen?.id, _choices.products.length)),
          initialValue: chosen?.id,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Escolher da sua lista'),
          items: [
            const DropdownMenuItem(child: Text('Digitar abaixo')),
            for (final product in _choices.products)
              DropdownMenuItem(
                value: product.id,
                child: Text(product.name, overflow: TextOverflow.ellipsis),
              ),
          ],
          onChanged: (id) =>
              pick(_choices.products.where((product) => product.id == id).firstOrNull),
        ),
      if (chosen == null)
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            onPressed: () => Navigator.of(context).push<String>(
              MaterialPageRoute(
                builder: (_) => ProductScreen(
                  workspace: widget.workspace,
                  name: typed,
                  price: row.unitPrice.text,
                  alwaysSold: true,
                  onCreated: (product) {
                    _choices.products.add(product);
                    pick(product);
                  },
                ),
              ),
            ),
            icon: const Icon(Icons.add),
            label: const Text('Cadastrar na sua lista'),
          ),
        ),
    ];
  }
}
