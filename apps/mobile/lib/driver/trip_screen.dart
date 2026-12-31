import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/workspace.dart';
import '../format.dart';
import '../vehicles.dart';
import '../widgets/cards.dart';
import '../widgets/form.dart';
import 'odometer_field.dart';
import 'shift.dart';
import 'shift_fuel_field.dart';

/// Registra a corrida que acabou de terminar.
class TripScreen extends StatefulWidget {
  const TripScreen({super.key, required this.workspace, required this.shift});

  final Workspace workspace;
  final Shift shift;

  @override
  State<TripScreen> createState() => _TripScreenState();
}

class _TripScreenState extends State<TripScreen> {
  /// O mesmo do começo ao fim, com a mesma hora: tentar de novo não registra duas vezes.
  final _id = const Uuid().v4();
  DateTime? _occurredAt;
  final _amount = TextEditingController();
  final _end = TextEditingController();

  /// `null` se o veículo foi arquivado durante o turno.
  late final Vehicle? _vehicle = widget.workspace.vehicles
      .where((vehicle) => vehicle.id == widget.shift.vehicle.id)
      .firstOrNull;

  /// Começa sempre no do turno, também depois de uma corrida com outro.
  late VehicleFuel? _fuel = switch (_vehicle) {
    final vehicle? => usualFuel(vehicle, [widget.shift]),
    null => null,
  };

  @override
  void dispose() {
    _amount.dispose();
    _end.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final sent = await widget.workspace.addTrip(
      widget.shift,
      id: _id,
      occurredAt: _occurredAt ??= DateTime.now(),
      amount: parseReais(_amount.text)!,
      endOdometer: parseKm(_end.text)!,
      fuel: _fuel?.fuel,
    );
    return savedMessage('Corrida registrada.', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Nova corrida')),
    body: FormBody(
      submitLabel: 'Registrar corrida',
      onSubmit: _save,
      children: [
        ItemLine('Km no começo', formatKm(widget.shift.lastOdometer), strong: true),
        OdometerField(
          controller: _end,
          autofocus: true,
          label: 'Km no fim',
          minimum: widget.shift.lastOdometer,
          validator: (km) =>
              km == widget.shift.lastOdometer ? 'Precisa ser maior que o km do começo.' : null,
        ),
        ReceivedField(controller: _amount),
        if ((_vehicle, _fuel) case (final vehicle?, final fuel?) when vehicle.fuels.length > 1)
          ShiftFuelField(
            label: 'Qual combustível você usou?',
            vehicle: vehicle,
            value: fuel,
            onChanged: (fuel) => setState(() => _fuel = fuel),
          ),
      ],
    ),
  );
}

/// Quanto a pessoa recebe pela corrida.
class ReceivedField extends StatelessWidget {
  const ReceivedField({super.key, required this.controller});

  final TextEditingController controller;

  @override
  Widget build(BuildContext context) => TextFormField(
    controller: controller,
    decoration: const InputDecoration(
      labelText: r'Quanto você recebe (R$)',
      helperText: 'O valor que fica para você, já sem a parte do aplicativo.',
    ),
    style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w600),
    keyboardType: const TextInputType.numberWithOptions(decimal: true),
    textInputAction: TextInputAction.next,
    maxLength: 24,
    buildCounter: noCounter,
    validator: (value) => switch (parsePrice(value ?? '')) {
      final amount? when toCents(amount) > BigInt.zero => null,
      _ => 'Informe o valor com vírgula nos centavos, por exemplo 32,50.',
    },
  );
}
