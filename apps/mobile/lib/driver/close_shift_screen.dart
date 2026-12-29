import 'dart:math';

import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../vehicles.dart';
import '../widgets/choice_fields.dart';
import '../widgets/form.dart';
import 'odometer_field.dart';
import 'shift.dart';
import 'shift_fuel_field.dart';

/// Fecha o turno com o km do painel e registra a receita das corridas no Financeiro.
class CloseShiftScreen extends StatefulWidget {
  const CloseShiftScreen({super.key, required this.workspace, required this.shift});

  final Workspace workspace;
  final Shift shift;

  @override
  State<CloseShiftScreen> createState() => _CloseShiftScreenState();
}

class _CloseShiftScreenState extends State<CloseShiftScreen> {
  /// O mesmo do começo ao fim, com a mesma hora: tentar de novo não registra a receita duas vezes.
  final _id = const Uuid().v4();
  DateTime? _endedAt;
  final _odometer = TextEditingController();
  late final _choices = Choices(widget.workspace);
  late String? _accountId = _choices.onlyAccount();
  late String? _categoryId = switch (_choices.categories
      .where((category) => category.kind == Kind.income)
      .toList()) {
    [final category] => category.id,
    _ => null,
  };

  /// `null` se o veículo foi arquivado durante o turno.
  late final Vehicle? _vehicle = widget.workspace.vehicles
      .where((vehicle) => vehicle.id == widget.shift.vehicle.id)
      .firstOrNull;
  late VehicleFuel? _fuel = switch (_vehicle) {
    final vehicle? => usualFuel(vehicle, [widget.shift]),
    null => null,
  };
  bool _received = true;
  DateTime? _dueDate;

  /// Um abastecimento durante o turno também anota o km.
  int get _lastOdometer =>
      max(widget.shift.lastOdometer, _vehicle?.lastOdometer ?? widget.shift.lastOdometer);

  bool get _hasIncome => widget.shift.trips.isNotEmpty;

  @override
  void dispose() {
    _odometer.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final sent = await widget.workspace.closeShift(
      widget.shift,
      id: _id,
      endedAt: _endedAt ??= DateTime.now(),
      odometer: parseKm(_odometer.text)!,
      fuel: _fuel?.fuel,
      income: _hasIncome
          ? (
              categoryId: _categoryId!,
              accountId: _received ? _accountId : null,
              dueDate: _received ? null : _dueDate,
            )
          : null,
    );
    return savedMessage('Turno fechado.', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Fechar turno')),
    body: FormBody(
      submitLabel: 'Fechar turno',
      onSubmit: _save,
      children: [
        OdometerField(
          controller: _odometer,
          autofocus: true,
          label: 'Km do painel agora',
          hint: 'O último foi ${formatKm(_lastOdometer)}.',
          minimum: _lastOdometer,
        ),
        if ((_vehicle, _fuel) case (final vehicle?, final fuel?) when vehicle.fuels.length > 1)
          ShiftFuelField(
            label: 'Qual combustível você mais usou?',
            vehicle: vehicle,
            value: fuel,
            onChanged: (fuel) => setState(() => _fuel = fuel),
          ),
        if (!_hasIncome)
          const Text('Este turno não tem corridas. Só os km ficam registrados.')
        else ...[
          Text(
            'Você fez ${formatReais(widget.shift.revenue)}. Já recebeu?',
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
          ),
          SegmentedButton(
            segments: const [
              ButtonSegment(value: true, label: Text('Já recebi')),
              ButtonSegment(value: false, label: Text('Ainda não')),
            ],
            selected: {_received},
            onSelectionChanged: (received) => setState(() => _received = received.single),
          ),
          if (_received)
            AccountField(
              choices: _choices,
              label: 'Onde entrou o dinheiro?',
              date: todayInBrazil(widget.shift.startedAt),
              value: _accountId,
              onChanged: (id) => setState(() => _accountId = id),
            )
          else
            DateField(
              label: 'Quando você recebe?',
              value: _dueDate,
              first: todayInBrazil(widget.shift.startedAt),
              last: DateTime(2099, 12, 31),
              onChanged: (date) => setState(() => _dueDate = date),
            ),
          CategoryField(
            choices: _choices,
            kind: Kind.income,
            value: _categoryId,
            onChanged: (id) => setState(() => _categoryId = id),
          ),
        ],
      ],
    ),
  );
}
