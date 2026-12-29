import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/workspace.dart';
import '../format.dart';
import '../vehicles.dart';
import '../widgets/form.dart';
import 'odometer_field.dart';
import 'shift.dart';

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
  late final _start = TextEditingController(
    text: formatKm(widget.shift.lastOdometer).split('\u00A0').first,
  );
  final _end = TextEditingController();

  @override
  void dispose() {
    _amount.dispose();
    _start.dispose();
    _end.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    final sent = await widget.workspace.addTrip(
      widget.shift,
      id: _id,
      occurredAt: _occurredAt ??= DateTime.now(),
      amount: parseReais(_amount.text)!,
      startOdometer: parseKm(_start.text)!,
      endOdometer: parseKm(_end.text)!,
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
        ReceivedField(controller: _amount),
        OdometerField(
          controller: _start,
          label: 'Km no começo',
          hint: 'Mude se você rodou sem passageiro antes desta corrida.',
          minimum: widget.shift.lastOdometer,
        ),
        OdometerField(
          controller: _end,
          label: 'Km no fim',
          minimum: widget.shift.lastOdometer,
          validator: (km) => switch (parseKm(_start.text)) {
            final start? when km <= start => 'Precisa ser maior que o km do começo.',
            _ => null,
          },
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
    autofocus: true,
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
