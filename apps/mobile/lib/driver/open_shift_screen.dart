import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/workspace.dart';
import '../format.dart';
import '../vehicles.dart';
import '../widgets/form.dart';
import 'odometer_field.dart';
import 'shift.dart';
import 'shift_fuel_field.dart';

/// Começa um turno agora, com o km do painel.
class OpenShiftScreen extends StatefulWidget {
  const OpenShiftScreen({super.key, required this.workspace});

  final Workspace workspace;

  @override
  State<OpenShiftScreen> createState() => _OpenShiftScreenState();
}

class _OpenShiftScreenState extends State<OpenShiftScreen> {
  /// O mesmo do começo ao fim, com a mesma hora: tentar de novo após uma falha de conexão não abre
  /// dois turnos.
  final _id = const Uuid().v4();
  DateTime? _startedAt;
  final _odometer = TextEditingController();
  late Vehicle _vehicle = widget.workspace.vehicles.first;
  late VehicleFuel _fuel = usualFuel(_vehicle, widget.workspace.shifts);

  @override
  void dispose() {
    _odometer.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final sent = await widget.workspace.openShift(
      _vehicle,
      id: _id,
      startedAt: _startedAt ??= DateTime.now(),
      odometer: parseKm(_odometer.text)!,
      fuel: _fuel.fuel,
    );
    return savedMessage('Turno aberto. Boas corridas!', sent: sent);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Abrir turno')),
    body: FormBody(
      submitLabel: 'Abrir turno',
      onSubmit: _save,
      children: [
        if (widget.workspace.vehicles.length > 1)
          OptionField(
            label: 'Veículo',
            options: widget.workspace.vehicles,
            value: _vehicle.id,
            onChanged: (id) => setState(() {
              _vehicle = widget.workspace.vehicles.firstWhere((item) => item.id == id);
              _fuel = usualFuel(_vehicle, widget.workspace.shifts);
            }),
          )
        else
          Text(_vehicle.name, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
        OdometerField(
          controller: _odometer,
          autofocus: true,
          label: 'Km do painel agora',
          hint:
              'O último foi ${formatKm(_vehicle.lastOdometer)}, em '
              '${formatDate(_vehicle.lastDate)}.',
          minimum: _vehicle.lastOdometer,
        ),
        if (_vehicle.fuels.length > 1)
          ShiftFuelField(
            label: 'Qual é o combustível padrão deste turno?',
            vehicle: _vehicle,
            value: _fuel,
            onChanged: (fuel) => setState(() => _fuel = fuel),
          ),
      ],
    ),
  );
}
