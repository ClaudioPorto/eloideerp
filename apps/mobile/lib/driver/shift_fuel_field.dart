import 'package:material_ui/material_ui.dart';

import '../vehicles.dart';
import '../widgets/choice_list.dart';

/// Combustível do turno ou da corrida, que muda o custo de cada km.
class ShiftFuelField extends StatelessWidget {
  const ShiftFuelField({
    super.key,
    required this.label,
    required this.vehicle,
    required this.value,
    required this.onChanged,
  });

  final String label;
  final Vehicle vehicle;
  final VehicleFuel value;
  final ValueChanged<VehicleFuel> onChanged;

  @override
  Widget build(BuildContext context) => ChoiceList(
    label: label,
    choices: vehicle.fuels,
    title: (item) => item.fuel.title,
    hint: (item) => item.costHint,
    value: value,
    onChanged: onChanged,
  );
}
