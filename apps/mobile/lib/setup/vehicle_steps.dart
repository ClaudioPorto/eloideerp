import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../format.dart';
import '../stock.dart';
import '../vehicles.dart';
import '../widgets/cards.dart';
import '../widgets/form.dart';
import 'setup.dart';
import 'step_form.dart';

/// Quanto custa cada km com o que já foi informado. Não aparece sem o combustível.
class CostSoFar extends StatelessWidget {
  const CostSoFar(this.vehicle, {super.key});

  final SetupVehicle vehicle;

  @override
  Widget build(BuildContext context) {
    final SetupVehicle(:fuelPerKm, :variablePerKm, :costPerKm, :costs) = vehicle;
    if (fuelPerKm == null || variablePerKm == null || costPerKm == null) return const SizedBox();
    return SummaryBox(
      [
        ('Combustível', formatUnitCost(fuelPerKm)),
        if (vehicle.parts.isNotEmpty)
          (
            'Pneus, óleo e outras trocas',
            formatUnitCost(subtractQuantities(variablePerKm, fuelPerKm)),
          ),
        if (costs != null) ('Custos do ano', formatUnitCost(costs['costPerKm'])),
      ],
      total: ('Cada km custa', formatUnitCost(costPerKm)),
    );
  }
}

/// O flex sem separar só aparece em quem já o usa: separados, dá para comparar.
const _separate = [Fuel.gasoline, Fuel.ethanol, Fuel.gas, Fuel.diesel, Fuel.electric];

class VehicleStep extends StatefulWidget {
  const VehicleStep({super.key, required this.scope});

  final StepScope scope;

  @override
  State<VehicleStep> createState() => _VehicleStepState();
}

class _VehicleStepState extends State<VehicleStep> {
  final _fields = Fields();
  late final _vehicle = widget.scope.data.vehicle;
  late final _id = _vehicle?.id ?? const Uuid().v4();
  late final _isNew = _vehicle == null || widget.scope.canChangeOdometer;
  late final List<Fuel> _chosen = [
    ...?_vehicle?.fuels.map((item) => item.fuel),
    if (_vehicle == null) Fuel.gasoline,
  ];
  late Fuel _main = _chosen.first;

  @override
  void dispose() {
    _fields.dispose();
    super.dispose();
  }

  /// O consumo e o preço vêm na próxima etapa; quem voltou a esta não perde os que já informou.
  Json _fuelData(Fuel fuel) {
    final current = _vehicle?.fuels.where((item) => item.fuel == fuel).firstOrNull;
    return {
      'fuel': fuel.code,
      'consumption': current?.consumption,
      'fuelPrice': current?.price,
      'productId': current?.product?.id,
    };
  }

  Future<void> _submit() async {
    final name = _fields.text('name');
    if (name.isEmpty) problem('Informe o nome do veículo.');
    if (_chosen.isEmpty) problem('Escolha pelo menos um combustível.');
    final plate = _fields.text('plate');
    final data = {
      'name': name,
      'plate': plate.isEmpty ? null : plate,
      'fuels': [
        _fuelData(_main),
        for (final fuel in _chosen)
          if (fuel != _main) _fuelData(fuel),
      ],
    };
    if (!_isNew) return widget.scope.store.changeVehicle(_id, data);
    final odometer =
        parseKm(_fields.text('odometer')) ??
        problem('Informe o km do painel só com números, como 52300.');
    await widget.scope.store.createVehicle({...data, 'id': _id, 'odometer': odometer});
  }

  void _toggle(Fuel fuel, bool on) => setState(() {
    on ? _chosen.add(fuel) : _chosen.remove(fuel);
    if (!_chosen.contains(_main) && _chosen.isNotEmpty) _main = _chosen.first;
  });

  @override
  Widget build(BuildContext context) {
    final vehicle = _vehicle;
    return StepForm(
      scope: widget.scope,
      onSubmit: _submit,
      children: [
        StepField(
          'Nome do veículo',
          _fields.of('name', vehicle?.name ?? ''),
          hint: 'Como você chama, por exemplo, Gol branco.',
        ),
        StepField(
          'Placa, se quiser',
          _fields.of('plate', formatPlate(vehicle?.plate ?? '')),
          maxLength: 8,
          capitalization: TextCapitalization.characters,
        ),
        if (_isNew)
          StepField(
            'Km do painel hoje',
            _fields.of('odometer', '${vehicle?.odometer ?? ''}'),
            kind: FieldKind.number,
            maxLength: 9,
            hint: 'O sistema conta os km e as trocas a partir daqui.',
          )
        else
          Text('Km do painel: ${formatKm(vehicle!.odometer)}'),
        const Text('O que ele usa?', style: TextStyle(fontWeight: FontWeight.w600)),
        const Text('Marque todos. Em um carro flex, a gasolina e o etanol.'),
        Column(
          children: [
            for (final fuel in Fuel.values)
              if (_separate.contains(fuel) || _chosen.contains(fuel))
                StepCheckbox(
                  fuel.title,
                  value: _chosen.contains(fuel),
                  onChanged: (on) => _toggle(fuel, on),
                ),
          ],
        ),
        if (_chosen.length > 1)
          StepSelect(
            'Qual você mais usa?',
            key: ValueKey(_chosen.join()),
            options: {for (final fuel in _chosen) fuel.code: fuel.title},
            value: _main.code,
            onChanged: (code) => _main = Fuel.parse(code),
            hint: 'O custo de cada km é calculado com ele. Os outros aparecem na comparação.',
          ),
      ],
    );
  }
}

/// "litro", "metro cúbico" ou "kWh".
String _one(Fuel fuel) => switch (fuel) {
  Fuel.gas => 'metro cúbico',
  Fuel.electric => 'kWh',
  _ => 'litro',
};

class FuelStep extends StatefulWidget {
  const FuelStep({super.key, required this.scope});

  final StepScope scope;

  @override
  State<FuelStep> createState() => _FuelStepState();
}

class _FuelStepState extends State<FuelStep> {
  final _fields = Fields();

  @override
  void dispose() {
    _fields.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final SetupVehicle(:id, :name, :plate, :fuels) = widget.scope.data.vehicle!;
    String? read(Fuel fuel, String field, String question, {required bool isRequired}) {
      final typed = _fields.text('$field-${fuel.code}');
      if (typed.isEmpty && !isRequired) return null;
      final value = parseQuantity(typed);
      if (value == null || isZero(value)) {
        problem('${fuel.title}: informe $question${isRequired ? '.' : ', ou deixe em branco.'}');
      }
      return value;
    }

    await widget.scope.store.changeVehicle(id, {
      'name': name,
      'plate': plate,
      'fuels': [
        for (final (index, (:fuel, consumption: _, price: _, :product)) in fuels.indexed)
          {
            'fuel': fuel.code,
            'consumption': read(
              fuel,
              'consumption',
              'os km por ${_one(fuel)}, como 12 ou 12,5',
              isRequired: index == 0,
            ),
            'fuelPrice': product != null
                ? null
                : read(fuel, 'price', 'o preço, como 6,19', isRequired: index == 0),
            'productId': product?.id,
          },
      ],
    });
  }

  @override
  Widget build(BuildContext context) {
    final fuels = widget.scope.data.vehicle!.fuels;
    return StepForm(
      scope: widget.scope,
      onSubmit: _submit,
      children: [
        for (final (index, (:fuel, :consumption, :price, :product)) in fuels.indexed)
          Section(
            title: fuel.title,
            children: [
              StepField(
                index == 0 ? 'Quantos km faz por ${_one(fuel)}' : 'Km por ${_one(fuel)}, se souber',
                _fields.of(
                  'consumption-${fuel.code}',
                  consumption == null ? '' : formatQuantity(consumption),
                ),
                kind: FieldKind.amount,
                hint:
                    'Um valor aproximado serve. Depois de três abastecimentos seguidos, o sistema '
                    'calcula o real.',
              ),
              if (product != null)
                Text('O preço vem do cadastro: ${product.name}.')
              else
                StepField(
                  'Preço do ${_one(fuel)} em reais${index == 0 ? '' : ', se souber'}',
                  _fields.of('price-${fuel.code}', price == null ? '' : formatQuantity(price)),
                  kind: FieldKind.amount,
                  hint: 'Depois, vale o que você pagar nos abastecimentos.',
                ),
            ],
          ),
        if (fuels.length > 1)
          const Text(
            'Só o primeiro, o que você mais usa, é obrigatório. Com os outros, o sistema mostra '
            'qual compensa.',
            style: TextStyle(fontSize: 13),
          ),
      ],
    );
  }
}

class PartsStep extends StatefulWidget {
  const PartsStep({super.key, required this.scope});

  final StepScope scope;

  @override
  State<PartsStep> createState() => _PartsStepState();
}

class _PartsStepState extends State<PartsStep> with StepRows {
  SetupVehicle get _vehicle => widget.scope.data.vehicle!;

  List<PartSuggestion> get _suggestions => [
    for (final part in suggestedParts(_vehicle))
      if (isPending(part.name)) part,
  ];

  /// `null` se a linha ficou sem preço.
  Json? _read(String key, String name) {
    final typedCost = fields.text('cost-$key');
    if (typedCost.isEmpty) {
      return name.isEmpty || name == key ? null : problem('$name: informe quanto custa em reais.');
    }
    if (name.isEmpty) problem('Diga o que é o item que tem preço e está sem nome.');
    final cost =
        parsePrice(typedCost) ?? problem('$name: informe quanto custa em reais, como 400,00.');
    final quantity =
        parseQuantity(fields.text('quantity-$key')) ??
        problem('$name: informe quantos o veículo usa, como 1 ou 4.');
    final lifespan =
        parseKm(fields.text('lifespan-$key')) ??
        problem('$name: informe quantos km dura, como 10000.');
    if (lifespan == 0) problem('$name: informe quantos km dura, como 10000.');
    final typedInstalled = fields.text('installed-$key');
    final installed = typedInstalled.isEmpty
        ? null
        : parseKm(typedInstalled) ??
              problem('$name: informe com quantos km foi a última troca, só com números.');
    if (installed != null && installed > _vehicle.odometer) {
      problem(
        '$name: o km da última troca não pode passar do km de hoje, que é '
        '${formatKm(_vehicle.odometer)}.',
      );
    }
    return {
      ...{'name': name, 'unitCost': cost, 'quantity': quantity, 'lifespanKm': lifespan},
      'productId': null,
      'installedAtKm': ?installed,
    };
  }

  Future<void> _submit() async {
    final rows = <FilledRow>[];
    for (final (key, name) in [
      for (final part in _suggestions) (part.name, part.name),
      for (final key in extraRows('outro')) (key, fields.text('name-$key')),
    ]) {
      if (_read(key, name) case final part?) {
        rows.add((
          key: key,
          name: name,
          send: (id) => widget.scope.store.addPart(_vehicle.id, {'id': id, ...part}),
        ));
      }
    }
    if (rows.isEmpty && _vehicle.parts.isEmpty) {
      problem('Preencha o preço de pelo menos um item ou toque em “Não sei agora”.');
    }
    await saveRows(widget.scope, rows);
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 16,
    children: [
      CostSoFar(_vehicle),
      if (_vehicle.parts.isNotEmpty) DoneList(_vehicle.parts, onRemove: widget.scope.onRemove),
      StepForm(
        scope: widget.scope,
        onSubmit: _submit,
        skip: _vehicle.parts.isEmpty ? 'Não sei agora' : null,
        children: [
          const Text(
            'Preencha o preço do que souber e deixe o resto em branco. Quantos km cada um dura é só '
            'uma sugestão: confira no manual do veículo e mude à vontade.',
          ),
          for (final part in _suggestions)
            Section(
              key: ValueKey(part.name),
              title: part.name,
              children: _partFields(part.name, part),
            ),
          for (final (index, key) in extraRows('outro').indexed)
            Section(
              key: ValueKey(key),
              title: 'Outro item ${index + 1}',
              children: [
                StepField(
                  'O que é?',
                  fields.of('name-$key'),
                  hint: 'Correia, amortecedores, velas.',
                ),
                ..._partFields(key),
              ],
            ),
          addRowButton('outro', 'Adicionar outro item'),
        ],
      ),
    ],
  );

  List<Widget> _partFields(String key, [PartSuggestion? part]) {
    final isMany = (part?.quantity ?? 1) > 1;
    final quantity = fields.of('quantity-$key', '${part?.quantity ?? 1}');
    return [
      StepField(
        isMany ? 'Quanto custa cada um (R\$)' : 'Quanto custa (R\$)',
        fields.of('cost-$key'),
        kind: FieldKind.amount,
      ),
      StepField(
        'Dura quantos km',
        fields.of('lifespan-$key', '${part?.lifespanKm ?? ''}'),
        kind: FieldKind.number,
        maxLength: 9,
      ),
      if (part == null || isMany)
        StepField('Quantos usa', quantity, kind: FieldKind.number, maxLength: 10),
      StepField(
        'Km da última troca, se souber',
        fields.of('installed-$key'),
        kind: FieldKind.number,
        maxLength: 9,
        hint: 'Em branco, conta a partir de ${formatKm(_vehicle.odometer)}.',
      ),
    ];
  }
}

enum _ExtraKind {
  financing(
    'Financiamento',
    'As parcelas que faltam viram contas a pagar, uma por mês, até a última.',
  ),
  salary('Salário', 'É o seu, do cadastro da empresa. O sistema calcula cada encargo.'),
  other('Outra conta', 'Garagem, rastreador, lavagem, taxas.');

  const _ExtraKind(this.title, this.hint);

  final String title;
  final String hint;
}

class _Extra {
  _Extra(this.key, this.kind, {this.period = 'MONTH', this.recurringTitleId, this.nextDueDate});

  final int key;
  _ExtraKind kind;
  String period;

  /// A conta fixa que já existe, em uma empresa já cadastrada.
  final String? recurringTitleId;

  /// Da primeira que ainda não foi paga.
  DateTime? nextDueDate;

  bool get isMonthly => kind == _ExtraKind.financing || period == 'MONTH';
}

/// Seguro, IPVA e o que mais se paga por ano, com os km de um dia de trabalho.
class CostsStep extends StatefulWidget {
  const CostsStep({super.key, required this.scope});

  final StepScope scope;

  @override
  State<CostsStep> createState() => _CostsStepState();
}

class _CostsStepState extends State<CostsStep> {
  final _fields = Fields();
  late final Json? _costs = widget.scope.data.vehicle!.costs;
  final _extras = <_Extra>[];
  int _nextKey = 0;

  static const _maxExtras = 20;
  static const _amounts = {
    'insurance': 'Seguro, por ano',
    'vehicleTax': 'IPVA, por ano',
    'licensing': 'Licenciamento, por ano',
    'otherYearly': 'Outros, por ano',
    'purchasePrice': 'Quanto pagou no veículo',
    'resalePrice': 'Por quanto espera vender',
  };

  SetupGoal? get _goal => widget.scope.data.goal;

  @override
  void initState() {
    super.initState();
    for (final extra in (_costs?['extras'] as List? ?? const []).cast<Json>()) {
      final bill = extra['bill'] as Json?;
      final plan = bill?['installments'] as Json?;
      final row = _Extra(
        _nextKey++,
        switch (extra['name']) {
          'Financiamento' => _ExtraKind.financing,
          // Como o salário era digitado, antes de vir do cadastro da empresa.
          'Salário e encargos' => _ExtraKind.salary,
          _ => _ExtraKind.other,
        },
        period: extra['period'],
        recurringTitleId: bill?['recurringTitleId'],
        nextDueDate: DateTime.tryParse(bill?['nextDueDate'] ?? ''),
      );
      _extras.add(row);
      _fields
        ..of('name-${row.key}', extra['name'])
        ..of('amount-${row.key}', typedAmount(extra['amount']))
        ..of('total-${row.key}', '${plan?['total'] ?? ''}')
        ..of('paid-${row.key}', '${plan?['paid'] ?? ''}');
      if (extra['financedAmount'] case final String financed) {
        _fields.of('financed-${row.key}', typedAmount(financed));
      }
    }
    if (_costs?['includesSalary'] == true) _extras.add(_Extra(_nextKey++, _ExtraKind.salary));
  }

  @override
  void dispose() {
    _fields.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final costs = <String, Object?>{};
    for (final MapEntry(:key, value: label) in _amounts.entries) {
      final typed = _fields.text(key);
      costs[key] = typed.isEmpty
          ? null
          : parsePrice(typed) ??
                problem('Confira “$label”: informe em reais, como 1.200,00, ou deixe em branco.');
    }
    final extras = [
      for (final extra in _extras)
        if (extra.kind != _ExtraKind.salary) _readExtra(extra),
    ];
    final typedYears = _fields.text('yearsOfUse');
    final years = int.tryParse(typedYears);
    if (typedYears.isNotEmpty && years == null) {
      problem('Informe os anos só com números, como 5.');
    }
    final dailyKm = parseKm(_fields.text('dailyKm')) ?? 0;
    if (dailyKm == 0) problem('Informe quantos km roda por dia, como 150.');
    await widget.scope.store.changeVehicle(widget.scope.data.vehicle!.id, {
      'fixedCosts': {
        ...costs,
        'yearsOfUse': years,
        'dailyKm': dailyKm,
        'includesSalary': _extras.any((extra) => extra.kind == _ExtraKind.salary),
        'extras': extras,
      },
    });
  }

  Json _readExtra(_Extra extra) {
    final name = extra.kind == _ExtraKind.other
        ? _fields.text('name-${extra.key}')
        : extra.kind.title;
    if (name.isEmpty) problem('Informe o nome da outra conta.');
    final amount = parsePrice(_fields.text('amount-${extra.key}'));
    if (amount == null || toCents(amount) == BigInt.zero) {
      problem('Confira o valor de “$name”: informe em reais, como 900,00.');
    }
    if (!extra.isMonthly) {
      return {
        'name': name,
        'amount': amount,
        'period': 'YEAR',
        'financedAmount': null,
        'bill': null,
      };
    }
    final nextDueDate = extra.nextDueDate ?? problem('Informe o próximo vencimento de “$name”.');
    final isFinancing = extra.kind == _ExtraKind.financing;
    final typedFinanced = isFinancing ? _fields.text('financed-${extra.key}') : '';
    final financed = typedFinanced.isEmpty ? null : parsePrice(typedFinanced);
    if (typedFinanced.isNotEmpty && (financed == null || toCents(financed) == BigInt.zero)) {
      problem('Confira quanto financiou: informe em reais, como 30.000,00, ou deixe em branco.');
    }
    return {
      ...{'name': name, 'amount': amount, 'period': 'MONTH', 'financedAmount': financed},
      'bill': {
        'recurringTitleId': ?extra.recurringTitleId,
        'nextDueDate': toApiDate(nextDueDate),
        'installments': isFinancing ? _readPlan(extra, amount, financed) : null,
      },
    };
  }

  int? _count(String name, _Extra extra) => int.tryParse(_fields.text('$name-${extra.key}'));

  Json _readPlan(_Extra extra, String amount, String? financed) {
    final total = _count('total', extra);
    final paid = _count('paid', extra);
    if (total == null || total < 1 || total > 480) {
      problem('Informe quantas parcelas são no total, como 48. O máximo é 480.');
    }
    if (paid == null) problem('Informe quantas parcelas já pagou. Se nenhuma, informe 0.');
    if (paid >= total) {
      problem('As parcelas já pagas precisam ser menos que o total. Se já quitou, tire a conta.');
    }
    if (financed != null && toCents(financed) > toCents(amount) * BigInt.from(total)) {
      problem('O valor financiado não pode passar da soma das parcelas.');
    }
    return {'total': total, 'paid': paid};
  }

  @override
  Widget build(BuildContext context) {
    final costs = _costs;
    final days = _goal?.daysPerMonth ?? usualDays;
    // Quem informou os km do ano, antes, vê quanto isso dá por dia.
    final yearlyKm = costs?['yearlyKm'] as int?;
    final knownKm =
        costs?['dailyKm'] ??
        (yearlyKm == null ? '' : (yearlyKm / days / 12).round().clamp(1, 99999));
    final dailyKm = _fields.of('dailyKm', '$knownKm');
    final typedKm = parseKm(dailyKm.text) ?? 0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 16,
      children: [
        CostSoFar(widget.scope.data.vehicle!),
        StepForm(
          scope: widget.scope,
          onSubmit: _submit,
          skip: costs == null ? 'Não sei agora' : null,
          children: [
            const Text('Preencha o que tiver e deixe o resto em branco.'),
            for (final name in ['insurance', 'vehicleTax', 'licensing']) _amount(name),
            if (costs?['otherYearly'] != null) _amount('otherYearly'),
            const Text('Outras contas', style: TextStyle(fontWeight: FontWeight.w600)),
            const Text(
              'Financiamento, o seu salário, garagem e outras. As de todo mês entram nas suas contas '
              'fixas: não repita na etapa das contas do mês.',
            ),
            for (final (index, extra) in _extras.indexed) _extraCard(index + 1, extra),
            if (_extras.length < _maxExtras)
              AddRowButton(
                'Adicionar conta',
                onPressed: () =>
                    setState(() => _extras.add(_Extra(_nextKey++, _ExtraKind.financing))),
              ),
            const Text(
              'O veículo perde valor com o tempo. Para contar essa perda, preencha os três campos a '
              'seguir.',
            ),
            _amount('purchasePrice'),
            _amount('resalePrice'),
            StepField(
              'Daqui a quantos anos',
              _fields.of('yearsOfUse', '${costs?['yearsOfUse'] ?? ''}'),
              hint: 'Contando da compra.',
              kind: FieldKind.number,
              maxLength: 2,
            ),
            StepField(
              'Quantos km roda por dia de trabalho',
              dailyKm,
              kind: FieldKind.number,
              maxLength: 9,
              onChanged: () => setState(() {}),
              hint:
                  'Mais ou menos. Com três meses de km anotados, o sistema passa a usar o que você '
                  'roda de verdade.',
            ),
            Semantics(
              liveRegion: true,
              child: Text(
                typedKm > 0
                    ? 'Em $days dias por mês, são ${formatKm(yearlyKmOf(typedKm, days))} por ano.'
                    : 'O sistema calcula os km do ano com $days dias de trabalho por mês.',
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _amount(String name) => StepField(
    '${_amounts[name]} (R\$)',
    _fields.of(name, switch (_costs?[name]) {
      final String amount => typedAmount(amount),
      _ => '',
    }),
    kind: FieldKind.amount,
  );

  Widget _extraCard(int position, _Extra extra) => Section(
    key: ValueKey(extra.key),
    title: 'Conta $position',
    children: [
      StepSelect(
        'O que é?',
        options: {for (final kind in _ExtraKind.values) kind.name: kind.title},
        value: extra.kind.name,
        onChanged: (name) => setState(() => extra.kind = _ExtraKind.values.byName(name)),
        hint: extra.kind.hint,
      ),
      if (extra.kind == _ExtraKind.salary)
        switch (_goal) {
          SetupGoal(:final salary?, :final charges?) => SummaryBox([
            ('Salário', formatReais(salary)),
            for (final (label, amount) in chargeLines(charges)) (label, formatReais(amount)),
          ]),
          _ => const Text(
            'Informe antes o seu salário e os dias de trabalho, na etapa “Você e o seu salário”.',
          ),
        }
      else
        ..._billFields(extra),
      TextButton.icon(
        onPressed: () => setState(() => _extras.remove(extra)),
        icon: const Icon(Icons.delete_outline),
        label: Text('Tirar conta $position'),
      ),
    ],
  );

  List<Widget> _billFields(_Extra extra) {
    final _Extra(:key, :kind, :nextDueDate) = extra;
    final isFinancing = kind == _ExtraKind.financing;
    final today = widget.scope.today;
    void update() => setState(() {});
    final summary = !extra.isMonthly || (isFinancing && _count('total', extra) == null)
        ? null
        : planText(
            nextDueDate,
            parsePrice(_fields.text('amount-$key')),
            total: isFinancing ? _count('total', extra) : null,
            paid: _count('paid', extra),
          );
    return [
      if (!isFinancing) StepField('Nome da conta', _fields.of('name-$key')),
      StepField(
        isFinancing ? 'Valor da parcela (R\$)' : 'Valor (R\$)',
        _fields.of('amount-$key'),
        kind: FieldKind.amount,
        onChanged: update,
      ),
      if (!isFinancing)
        StepSelect(
          'Período',
          options: const {'MONTH': 'Por mês', 'YEAR': 'Por ano'},
          value: extra.period,
          onChanged: (period) => setState(() => extra.period = period),
        ),
      if (extra.isMonthly)
        DateField(
          label: isFinancing ? 'Vencimento da próxima parcela' : 'Próximo vencimento',
          value: nextDueDate,
          first: DateTime(today.year - 1, today.month, today.day),
          last: DateTime(today.year + 1, today.month, today.day),
          onChanged: (date) => setState(() => extra.nextDueDate = date),
        ),
      if (isFinancing) ...[
        StepField(
          'Total de parcelas',
          _fields.of('total-$key'),
          kind: FieldKind.number,
          maxLength: 3,
          onChanged: update,
        ),
        StepField(
          'Parcelas já pagas',
          _fields.of('paid-$key'),
          kind: FieldKind.number,
          maxLength: 3,
          hint: 'Se nenhuma, informe 0.',
          onChanged: update,
        ),
        StepField(
          'Quanto financiou, se souber (R\$)',
          _fields.of('financed-$key'),
          kind: FieldKind.amount,
          hint:
              'Está no contrato. Se preencher também a perda de valor, aqui embaixo, o custo por km '
              'conta só os juros, e não o preço do veículo duas vezes.',
        ),
      ],
      if (summary != null)
        Semantics(
          liveRegion: true,
          child: Text(summary, style: const TextStyle(fontWeight: FontWeight.w600)),
        ),
    ];
  }
}
