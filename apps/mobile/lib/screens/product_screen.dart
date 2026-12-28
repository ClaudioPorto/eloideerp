import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../stock.dart';
import '../widgets/choice_fields.dart';
import '../widgets/choice_list.dart';
import '../widgets/form.dart';
import '../widgets/measure_field.dart';

/// Cadastra um produto ou serviço ou, com `product`, muda um que já existe.
class ProductScreen extends StatefulWidget {
  const ProductScreen({
    super.key,
    required this.workspace,
    this.product,
    this.type,
    this.forSale = true,
    this.alwaysSold = false,
    this.name = '',
    this.price = '',
    this.onCreated,
    this.onComplete,
  });

  final Workspace workspace;
  final Product? product;

  /// O que cadastrar. Sem ele, a pessoa escolhe.
  final ProductKind? type;

  /// Como a marca "Eu vendo este item" começa em um cadastro novo.
  final bool forSale;

  /// No orçamento só entra o que é vendido, e a marca não aparece.
  final bool alwaysSold;

  /// O que já foi digitado no orçamento.
  final String name;
  final String price;
  final ValueChanged<Product>? onCreated;

  /// Oferece "Salvar e completar" em um cadastro novo, e avisa se a pessoa escolheu isso.
  final ValueChanged<Product>? onComplete;

  @override
  State<ProductScreen> createState() => _ProductScreenState();
}

class _ProductScreenState extends State<ProductScreen> {
  late final _choices = Choices(widget.workspace);
  late final _name = TextEditingController(text: widget.product?.name ?? widget.name);
  late final _price = TextEditingController(
    text: switch (widget.product) {
      null => widget.price,
      Product(:final price?) => typedAmount(price),
      _ => '',
    },
  );

  late final _cost = TextEditingController(
    text: switch (widget.product?.cost) {
      final cost? => typedAmount(cost),
      null => '',
    },
  );

  /// Quanto vem em cada unidade: a lata de 300 ml.
  late final _content = MeasureInput(
    [for (final unit in _contentUnits) ...measuresOf(unit).reversed],
    start: switch (widget.product?.content) {
      (:final quantity, :final unit) => toSmallMeasured(quantity, unit),
      null => null,
    },
  );
  late final _contentUnits = [
    Unit.liter,
    Unit.kilogram,
    if (widget.product?.content?.unit == Unit.meter) Unit.meter,
  ];

  /// O peso de um volume, para passar de ml para quilo.
  late final _volume = TextEditingController(
    text: widget.product?.literWeight == null ? '' : '1000',
  );
  late final _weight = TextEditingController(
    text: switch (widget.product?.literWeight) {
      final weight? => formatQuantity(fromParts(toParts(weight) * BigInt.from(1000))),
      null => '',
    },
  );
  late final _minStock = TextEditingController(
    text: switch (widget.product?.minStock) {
      final minStock? => formatQuantity(minStock),
      null => '',
    },
  );
  late ProductKind _type = widget.product?.type ?? widget.type ?? ProductKind.product;
  late bool _forSale = widget.product?.forSale ?? widget.forSale;
  late Unit _unit = widget.product?.unit ?? Unit.unit;
  late bool _tracksStock = widget.product?.tracksStock ?? true;
  String? _supplierId;
  bool _archived = false;
  Product? _created;

  @override
  void dispose() {
    _name.dispose();
    _price.dispose();
    _cost.dispose();
    _minStock.dispose();
    _content.dispose();
    _volume.dispose();
    _weight.dispose();
    super.dispose();
  }

  bool get _isService => _type == ProductKind.service;
  bool get _isCounted => !_isService && _unit.isWhole;
  bool get _isWeighed => !_isService && _unit.isMass;
  bool get _hasNoWeight => _volume.text.trim().isEmpty && _weight.text.trim().isEmpty;
  String get _measure => _unit.label;

  Future<String> _save() async {
    final ProductData data = (
      name: _name.text.trim(),
      type: _type,
      forSale: _forSale,
      price: _forSale ? parsePrice(_price.text) : null,
      cost: parsePrice(_cost.text),
      tracksStock: _isService || _tracksStock,
      unit: _unit,
      content: switch (_content.positive) {
        final quantity? when _isCounted => (
          quantity: quantity,
          unit: _contentUnits.firstWhere(
            (unit) => measuresOf(unit).any((measure) => measure.label == _content.measure),
          ),
        ),
        _ => null,
      },
      literWeight: _isWeighed ? parseLiterWeight(_volume.text, _weight.text) : null,
      minStock: _isService ? null : parseQuantity(_minStock.text),
    );
    if (widget.product case final product?) {
      final sent = await widget.workspace.editProduct(product, data, archived: _archived);
      return savedMessage('Cadastro salvo.', sent: sent);
    }
    final (product, sent) = await widget.workspace.createProduct(
      data,
      supplierId: _isService ? null : _supplierId,
    );
    _created = product;
    widget.onCreated?.call(product);
    return savedMessage('Cadastro salvo.', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(switch (widget) {
        ProductScreen(product: _?) => 'Editar cadastro',
        ProductScreen(type: ProductKind.product) => 'Novo produto',
        _ => 'Novo cadastro',
      }),
    ),
    body: FormBody(
      onSubmit: _save,
      andContinue: switch (widget.onComplete) {
        final onComplete? => (
          label: 'Salvar e completar',
          hint: 'Abre o cadastro para você montar a ficha técnica e informar o resto.',
          onSaved: () => onComplete(_created!),
        ),
        null => null,
      },
      children: [
        if (widget.type == null)
          ChoiceList(
            label: 'O que é?',
            choices: ProductKind.values,
            title: (type) => type.label,
            value: _type,
            onChanged: (type) => setState(() => _type = type),
          ),
        if (!widget.alwaysSold)
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Eu vendo este item'),
            subtitle: const Text(
              'O que você vende aparece nos orçamentos. Vendido ou não, ele pode entrar na ficha '
              'técnica de outro.',
            ),
            value: _forSale,
            onChanged: (forSale) => setState(() => _forSale = forSale),
          ),
        NameField(
          controller: _name,
          hint: _forSale ? 'Como aparece no orçamento para o cliente.' : null,
          maxLength: 140,
          capitalization: TextCapitalization.sentences,
        ),
        DropdownButtonFormField<Unit>(
          initialValue: _unit,
          isExpanded: true,
          decoration: InputDecoration(
            labelText: switch (_type) {
              _ when !_forSale => 'Medido em',
              ProductKind.service => 'Cobrado por',
              ProductKind.product => 'Vendido por',
            },
            helperText: 'Não muda depois que tiver estoque ou ficha técnica.',
          ),
          items: [
            for (final MapEntry(key: title, value: dimensions) in unitGroups.entries) ...[
              DropdownMenuItem(
                enabled: false,
                child: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
              ),
              for (final unit in Unit.values)
                if (dimensions.contains(unit.dimension))
                  DropdownMenuItem(value: unit, child: Text(unit.name)),
            ],
          ],
          onChanged: (unit) => setState(() => _unit = unit!),
        ),
        if (_forSale)
          PriceField(
            controller: _price,
            label: _unit == Unit.unit
                ? 'Preço em reais, se tiver'
                : 'Preço em reais por $_measure, se tiver',
            hint: 'Deixe em branco se o preço muda a cada venda.',
          ),
        // Com ficha técnica, o custo é a soma dela.
        if (widget.product?.recipe == null)
          PriceField(
            controller: _cost,
            label: _unit == Unit.unit
                ? 'Quanto custa para você, se souber'
                : 'Quanto custa para você por $_measure, se souber',
            hint:
                'Serve para ver o lucro. Em branco, vale o preço do fornecedor principal ou a '
                'soma da ficha técnica.',
          ),
        if (!_isService) ...[
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Controlar estoque'),
            subtitle: const Text(
              'Desligue para o que só tem custo, como a gasolina: não há saldo, aviso de falta nem '
              'sugestão de compra. O que já foi registrado continua guardado.',
            ),
            value: _tracksStock,
            onChanged: (tracks) => setState(() => _tracksStock = tracks),
          ),
          if (_tracksStock)
            TextFormField(
              controller: _minStock,
              decoration: InputDecoration(
                labelText: 'Avisar para repor em, se quiser',
                helperText: 'Em branco, o sistema calcula pelo que você vende e usa.',
                suffixText: _measure,
              ),
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              maxLength: 10,
              buildCounter: noCounter,
              validator: (value) => (value ?? '').trim().isNotEmpty && parseQuantity(value!) == null
                  ? 'Informe a quantidade, como 2 ou 1,5, ou deixe em branco.'
                  : null,
            ),
          // Depois, os fornecedores mudam na tela do produto, cada um com embalagem e preço.
          if (widget.product == null)
            ContactField(
              choices: _choices,
              role: ContactRole.supplier,
              value: _supplierId,
              onChanged: (id) => setState(() => _supplierId = id),
            ),
        ],
        if (_isCounted)
          MeasureField(
            label: 'Conteúdo de cada ${_unit.singular}, se quiser',
            input: _content,
            optional: true,
            hint:
                'Uma lata de 300 ml, por exemplo. Assim a ficha técnica pode pedir em ml '
                'ou g. Outro tamanho é outro produto.',
            onChanged: () {},
          ),
        if (_isWeighed) ..._weightFields(),
        if (widget.product != null)
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Arquivar este cadastro'),
            subtitle: const Text('Sai da lista. Para voltar, reative no site.'),
            value: _archived,
            onChanged: (archived) => setState(() => _archived = archived),
          ),
      ],
    ),
  );

  List<Widget> _weightFields() => [
    const Text(
      'Se a embalagem vem em ml ou litro, diga quanto ela pesa. Por exemplo, 300 ml de leite '
      'condensado pesam 395 g. Em branco, 1 litro vale 1 kg.',
    ),
    Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 12,
      children: [
        for (final (label, controller) in [('Volume (ml)', _volume), ('Peso (g)', _weight)])
          Expanded(
            child: TextFormField(
              controller: controller,
              decoration: InputDecoration(labelText: label, errorMaxLines: 4),
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              textInputAction: TextInputAction.next,
              maxLength: 10,
              buildCounter: noCounter,
              validator: (_) => _hasNoWeight || parseLiterWeight(_volume.text, _weight.text) != null
                  ? null
                  : 'Informe os dois números ou deixe em branco.',
            ),
          ),
      ],
    ),
  ];
}
