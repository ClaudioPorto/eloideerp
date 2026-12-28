import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/workspace.dart';
import '../format.dart';
import '../vehicles.dart';
import '../widgets/choice_list.dart';
import '../widgets/form.dart';
import '../widgets/purchase_fields.dart';

/// Tudo o que se anota pelo km do painel. `code` é o valor usado pela API.
enum LogKind {
  refuel('REFUEL', 'Abastecimento'),
  replacement('REPLACEMENT', 'Troca', 'Óleo, pneu e outros'),
  reading('READING', 'Só o km', 'Também sem cliente');

  const LogKind(this.code, this.label, [this.hint]);

  final String code;
  final String label;
  final String? hint;
}

class VehicleLogScreen extends StatefulWidget {
  const VehicleLogScreen({super.key, required this.workspace, required this.vehicle, this.part});

  final Workspace workspace;

  /// O que já vem escolhido.
  final Vehicle vehicle;

  /// O que foi trocado, se a pessoa veio do aviso ou do item.
  final VehiclePart? part;

  @override
  State<VehicleLogScreen> createState() => _VehicleLogScreenState();
}

class _VehicleLogScreenState extends State<VehicleLogScreen> {
  /// O mesmo do começo ao fim: tentar de novo após uma falha de conexão não duplica.
  final _id = const Uuid().v4();
  final _odometer = TextEditingController();
  final _liters = TextEditingController();
  late final _unitCost = TextEditingController();
  late final _purchase = PurchaseInput(widget.workspace);
  late Vehicle _vehicle = widget.vehicle;
  late VehiclePart? _part = widget.part ?? _nextPart;
  late VehicleFuel _fuel = _vehicle.fuels.first;
  late LogKind _kind = widget.part == null ? LogKind.refuel : LogKind.replacement;
  bool _pays = true;

  @override
  void initState() {
    super.initState();
    _fillCost();
  }

  @override
  void dispose() {
    _odometer.dispose();
    _liters.dispose();
    _unitCost.dispose();
    _purchase.dispose();
    super.dispose();
  }

  /// O que está mais perto da hora vem escolhido.
  VehiclePart? get _nextPart => _vehicle.parts.isEmpty
      ? null
      : _vehicle.parts.reduce((a, b) => b.remainingKm < a.remainingKm ? b : a);

  /// Cada item tem o seu valor.
  void _fillCost() => _unitCost.text = switch (_part) {
    final part? => typedAmount(part.unitCost),
    null => '',
  };

  /// Sem nada cadastrado que se gaste, não há o que trocar.
  List<LogKind> get _kinds => [
    for (final kind in LogKind.values)
      if (kind != LogKind.replacement || _vehicle.parts.isNotEmpty) kind,
  ];
  bool get _spends => _kind != LogKind.reading && _pays;

  Future<String> _save() async {
    final sent = await widget.workspace.recordVehicleLog(
      _vehicle,
      id: _id,
      kind: _kind.code,
      name: _kind == LogKind.replacement ? 'Troca: ${_part!.name}' : _kind.label,
      date: _purchase.date,
      odometer: parseKm(_odometer.text)!,
      refuel: _kind == LogKind.refuel
          ? (
              fuel: _fuel.fuel.code,
              liters: parseQuantity(_liters.text)!,
              amount: parsePrice(_purchase.amount.text)!,
            )
          : null,
      replacement: _kind == LogKind.replacement
          ? (
              partId: _part!.id,
              unitCost: _part!.isCostFromProduct ? null : parsePrice(_unitCost.text)!,
            )
          : null,
      expense: _spends ? _purchase.expense : null,
    );
    return savedMessage('Registrado.', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Registrar no veículo')),
    body: FormBody(
      onSubmit: _save,
      children: [
        if (widget.workspace.vehicles.length > 1)
          OptionField(
            label: 'Veículo',
            options: widget.workspace.vehicles,
            value: _vehicle.id,
            onChanged: (id) => setState(() {
              _vehicle = widget.workspace.vehicles.firstWhere((vehicle) => vehicle.id == id);
              _part = _nextPart;
              _fuel = _vehicle.fuels.first;
              if (!_kinds.contains(_kind)) _kind = LogKind.refuel;
              _fillCost();
            }),
          ),
        ChoiceList(
          label: 'O que você vai registrar?',
          choices: _kinds,
          title: (kind) => kind.label,
          hint: (kind) => kind.hint,
          value: _kind,
          onChanged: (kind) => setState(() => _kind = kind),
        ),
        TextFormField(
          controller: _odometer,
          decoration: InputDecoration(
            labelText: 'Km do painel',
            helperText:
                'O último foi ${formatKm(_vehicle.lastOdometer)}, em '
                '${formatDate(_vehicle.lastDate)}.',
            helperMaxLines: 3,
          ),
          keyboardType: TextInputType.number,
          textInputAction: TextInputAction.next,
          maxLength: 9,
          buildCounter: noCounter,
          validator: (value) => switch (parseKm(value ?? '')) {
            null => 'Informe o km do painel, como 52.300.',
            // A API também recusa, mas sem internet o motivo só chegaria depois.
            final km
                when km < _vehicle.lastOdometer &&
                    toApiDate(_purchase.date).compareTo(_vehicle.lastDate) > 0 =>
              'O painel já marcava ${formatKm(_vehicle.lastOdometer)}.',
            _ => null,
          },
        ),
        if (_kind == LogKind.refuel) ...[
          if (_vehicle.fuels.length > 1)
            ChoiceList(
              label: 'Qual combustível?',
              choices: _vehicle.fuels,
              title: (item) => item.fuel.title,
              value: _fuel,
              onChanged: (fuel) => setState(() => _fuel = fuel),
            ),
          TextFormField(
            controller: _liters,
            decoration: InputDecoration(
              labelText: 'Quantos ${_fuel.fuel.plural}?',
              helperText: 'Se puder, encha o tanque: assim o consumo sai mais certo.',
              helperMaxLines: 3,
            ),
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            textInputAction: TextInputAction.next,
            maxLength: 10,
            buildCounter: noCounter,
            validator: (value) => switch (parseQuantity(value ?? '')) {
              final liters? when double.parse(liters) > 0 => null,
              _ => 'Informe a quantidade, como 40 ou 40,5.',
            },
          ),
          PaidField(
            controller: _purchase.amount,
            label: r'Valor pago (R$)',
            hint: _fuel.isPriceFromProduct
                ? 'O custo por km continua com o preço do cadastro.'
                : null,
          ),
        ],
        if (_kind == LogKind.replacement) ...[
          OptionField(
            // Outro veículo tem outros itens.
            key: ValueKey(_vehicle.id),
            label: 'O que foi trocado?',
            options: _vehicle.parts,
            value: _part?.id,
            onChanged: (id) => setState(() {
              _part = _vehicle.parts.firstWhere((part) => part.id == id);
              _fillCost();
            }),
          ),
          if (_part case VehiclePart(:final product?, takesStock: true))
            Text('Sai do estoque de ${product.name}.'),
          if (_part case final part? when part.isCostFromProduct)
            Text('O custo por km usa o do cadastro: ${formatReais(part.unitCost)} cada.')
          else
            PaidField(
              controller: _unitCost,
              label: r'Quanto custou cada um (R$)',
              hint: 'O custo por km passa a usar este valor.',
            ),
        ],
        if (_kind != LogKind.reading)
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Registrar o valor no Financeiro'),
            value: _pays,
            onChanged: (pays) => setState(() => _pays = pays),
          ),
        if (_kind == LogKind.replacement && _pays)
          PaidField(
            controller: _purchase.amount,
            label: r'Valor total pago (R$)',
            hint:
                'Com a mão de obra, se teve. Se as peças já foram pagas na compra, desmarque '
                'acima.',
          ),
        if (_spends)
          PurchaseFields(input: _purchase, alreadyMade: true)
        else
          DateField(
            label: 'Data',
            value: _purchase.date,
            last: todayInBrazil(),
            onChanged: (date) => setState(() => _purchase.date = date),
          ),
      ],
    ),
  );
}
