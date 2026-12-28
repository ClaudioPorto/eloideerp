import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../purchases.dart';
import '../stock.dart';
import '../widgets/choice_fields.dart';
import '../widgets/choice_list.dart';
import '../widgets/form.dart';
import '../widgets/measure_field.dart';
import '../widgets/message.dart';
import '../widgets/record_actions.dart';

/// Como um fornecedor vende um produto: embalagem, preço, qualidade, mínimo e prazo.
class SupplierScreen extends StatefulWidget {
  const SupplierScreen({super.key, required this.workspace, required this.product, this.offer});

  final Workspace workspace;
  final Product product;

  /// Sem ela, a pessoa escolhe o fornecedor.
  final Offer? offer;

  @override
  State<SupplierScreen> createState() => _SupplierScreenState();
}

class _SupplierScreenState extends State<SupplierScreen> with RecordActions {
  late final _offer = widget.offer;
  late final _unit = widget.product.unit;
  late final _choices = Choices(widget.workspace)
    ..contacts.removeWhere(
      (contact) => widget.product.suppliers.any((offer) => offer.id == contact.id),
    );
  String? _supplierId;
  late bool _packed = _offer == null || _offer.package != null;

  /// Depois de gravada, a embalagem é uma só: "caixa com 12 de 395 g", com 4,74 kg.
  late final _name = TextEditingController(text: _offer?.package?.name);
  late final _count = TextEditingController(
    text: switch (_offer?.package) {
      final pack? => _isWeighed ? '1' : formatQuantity(pack.quantity),
      null => '',
    },
  );

  /// De quanto é cada uma que vem dentro. Só no que é medido, como em quilo ou litro.
  late final _size = MeasureInput(
    recipeMeasures(widget.product),
    start: switch (_offer?.package) {
      final pack? => toMeasured(pack.quantity, _unit),
      null => (number: '', measure: _unit.label),
    },
    decimals: 6,
  );
  late final _price = TextEditingController(
    text: switch (_offer?.price) {
      final price? => typedAmount(price),
      null => '',
    },
  );
  late final _minimum = TextEditingController(
    text: switch (_offer?.minQuantity) {
      final minimum? => formatQuantity(minimum),
      null => '',
    },
  );
  late final _days = TextEditingController(text: _offer?.deliveryDays?.toString());
  late int? _quality = _offer?.quality;
  bool _main = false;

  @override
  void dispose() {
    for (final controller in [_name, _count, _price, _minimum, _days]) {
      controller.dispose();
    }
    _size.dispose();
    super.dispose();
  }

  bool get _isWeighed => !_unit.isWhole;
  String get _each => _unit.singular;

  /// Se já há outro fornecedor principal. Sem nenhum, este vira o principal sozinho.
  bool get _canBeMain => switch (widget.product.supplier) {
    final main? => main.id != _offer?.id,
    null => false,
  };

  /// Quanto entra no estoque com cada embalagem.
  String? get _inside => packageSize(
    _count.text,
    _isWeighed ? (number: _size.number.text, measure: _size.measure) : null,
    widget.product,
  );

  Package? get _package {
    if (!_packed) return null;
    final count = _count.text.trim();
    final contents = _isWeighed && count != '1'
        ? ' com $count de ${_size.number.text.trim()} ${_size.measure}'
        : '';
    return (name: '${_name.text.trim()}$contents', quantity: _inside!);
  }

  Future<String> _save() async {
    final supplier = _offer ?? _choices.contacts.firstWhere((contact) => contact.id == _supplierId);
    var sent = await widget.workspace.saveSupplier(widget.product, supplier, (
      package: _package,
      price: parsePrice(_price.text),
      minQuantity: parseQuantity(_minimum.text),
      deliveryDays: int.tryParse(_days.text.trim()),
      quality: _quality,
    ));
    if (_main) sent = await widget.workspace.makeMainSupplier(widget.product, supplier) && sent;
    return savedMessage('Fornecedor salvo.', sent: sent);
  }

  void _remove() => confirmAndRecord(
    title: 'Tirar este fornecedor?',
    text: 'O fornecedor continua cadastrado, e os pedidos já feitos não mudam.',
    action: 'Tirar',
    record: () => widget.workspace.removeSupplier(widget.product, _offer!),
    done: 'Fornecedor tirado da lista.',
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(_offer?.name ?? 'Adicionar fornecedor'),
      actions: [
        if (_offer != null)
          IconButton(
            tooltip: 'Tirar fornecedor',
            icon: const Icon(Icons.delete_outline),
            onPressed: sending ? null : _remove,
          ),
      ],
    ),
    body: FormBody(
      enabled: !sending,
      onSubmit: _save,
      children: [
        if (error case final error?) FormError(error),
        Text(
          widget.product.name,
          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
        ),
        if (_offer == null)
          ContactField(
            choices: _choices,
            role: ContactRole.supplier,
            required: true,
            value: _supplierId,
            onChanged: (id) => setState(() => _supplierId = id),
          ),
        ChoiceList(
          label: 'Como ele vende?',
          choices: const [true, false],
          title: (packed) => packed ? 'Em embalagem' : 'Por $_each',
          value: _packed,
          onChanged: (packed) => setState(() => _packed = packed),
        ),
        if (_packed) ..._packageFields(),
        PriceField(
          controller: _price,
          label: _packed ? 'Preço da embalagem, se souber' : 'Preço por $_each, se souber',
          hint: 'Em reais.',
        ),
        DropdownButtonFormField<int?>(
          initialValue: _quality,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Qualidade do produto dele'),
          items: [
            for (final MapEntry(:key, :value) in qualities.entries)
              DropdownMenuItem(value: key, child: Text('$key, $value')),
            const DropdownMenuItem(child: Text('Ainda não sei')),
          ],
          onChanged: (quality) => setState(() => _quality = quality),
        ),
        TextFormField(
          controller: _minimum,
          decoration: InputDecoration(
            labelText: 'Quantidade mínima, se tiver',
            helperText: 'O mínimo que ele vende, em ${_packed ? 'embalagens' : _unit.plural}.',
            helperMaxLines: 2,
            errorMaxLines: 3,
          ),
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          textInputAction: TextInputAction.next,
          maxLength: 10,
          buildCounter: noCounter,
          validator: (typed) => (typed ?? '').trim().isEmpty || _isPositive(typed!)
              ? null
              : 'Informe a quantidade, como 2, ou deixe em branco.',
        ),
        TextFormField(
          controller: _days,
          decoration: const InputDecoration(
            labelText: 'Dias para entregar, se souber',
            errorMaxLines: 3,
          ),
          keyboardType: TextInputType.number,
          maxLength: 3,
          buildCounter: noCounter,
          validator: (typed) => (typed ?? '').trim().isEmpty || _isDays(typed!)
              ? null
              : 'Informe o prazo em dias, como 3, ou deixe em branco.',
        ),
        if (_canBeMain)
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Deixar como principal'),
            subtitle: const Text('Os pedidos sugeridos passam a ser com ele.'),
            value: _main,
            onChanged: (main) => setState(() => _main = main),
          ),
      ],
    ),
  );

  static bool _isPositive(String typed) => switch (parseQuantity(typed)) {
    final quantity? => !isZero(quantity),
    null => false,
  };

  /// Até um ano, como na API.
  static bool _isDays(String typed) => switch (int.tryParse(typed.trim())) {
    final days? => days >= 0 && days <= 365,
    null => false,
  };

  List<Widget> _packageFields() => [
    TextFormField(
      controller: _name,
      decoration: const InputDecoration(
        labelText: 'Qual embalagem?',
        helperText: 'Caixa, fardo, pacote ou saco.',
      ),
      textInputAction: TextInputAction.next,
      maxLength: 30 + (_offer?.package?.name.length ?? 0),
      buildCounter: noCounter,
      onChanged: (_) => setState(() {}),
      validator: (typed) => (typed ?? '').trim().isEmpty ? 'Informe a embalagem.' : null,
    ),
    TextFormField(
      controller: _count,
      decoration: InputDecoration(
        labelText: 'Quantas unidades vêm dentro?',
        helperText: _isWeighed
            ? 'Uma embalagem de 25 ${_unit.label} é 1.'
            : 'Cada uma igual a “${widget.product.name}”. Se for de outro tamanho, cadastre outro '
                  'produto.',
        helperMaxLines: 4,
      ),
      keyboardType: const TextInputType.numberWithOptions(decimal: true),
      textInputAction: TextInputAction.next,
      maxLength: 10,
      buildCounter: noCounter,
      onChanged: (_) => setState(() {}),
      validator: (typed) => (_isWeighed ? _isPositive(typed ?? '') : _inside != null)
          ? null
          : _isWeighed
          ? 'Informe quantas, como 12.'
          : 'Informe quantas, em número inteiro, como 12.',
    ),
    if (_isWeighed)
      MeasureField(
        label: 'De quanto é cada uma?',
        input: _size,
        hint: _unit.isMass ? 'Se souber o peso, use g ou kg. É mais exato que ml.' : null,
        check: (_) => _inside == null ? 'É pouco demais para o estoque contar.' : null,
        onChanged: () => setState(() {}),
      ),
    if (_inside case final inside?)
      Text(
        'Cada ${_name.text.trim().isEmpty ? 'embalagem' : _name.text.trim()} que chegar soma '
        '${formatStock(inside, _unit)} no estoque.',
      ),
  ];
}
