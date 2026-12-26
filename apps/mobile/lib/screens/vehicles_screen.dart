import 'package:material_ui/material_ui.dart';

import '../offline/sync_service.dart';
import '../vehicles.dart';
import '../widgets/cards.dart';
import '../widgets/open_form.dart';
import 'vehicle_details_screen.dart';
import 'vehicle_log_screen.dart';

/// Os veículos, com o custo de cada km e a próxima troca.
class VehiclesScreen extends StatelessWidget {
  const VehiclesScreen({super.key, required this.sync});

  final SyncService sync;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: sync,
    builder: (context, _) {
      final vehicles = sync.workspace?.vehicles ?? const <Vehicle>[];
      return Scaffold(
        appBar: AppBar(title: const Text('Veículos')),
        floatingActionButton: vehicles.isEmpty
            ? null
            : FloatingActionButton.extended(
                onPressed: () => openForm(
                  context,
                  sync,
                  // O principal vem em primeiro.
                  (workspace) =>
                      VehicleLogScreen(workspace: workspace, vehicle: workspace.vehicles.first),
                ),
                icon: const Icon(Icons.add),
                label: const Text('Registrar'),
              ),
        body: ListView(
          // O fim da lista passa do botão de registrar.
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 96),
          children: [
            Section(
              title: 'Seus veículos',
              note: vehicles.isEmpty
                  ? 'Nenhum veículo ainda. Cadastre no site, em Cadastros, Veículos. Depois, anote '
                        'aqui os abastecimentos, as trocas e o km.'
                  : 'Toque em um para ver o custo de cada km e as trocas. Para cadastrar ou mudar '
                        'um veículo, use o site.',
              children: [
                for (final vehicle in vehicles)
                  Item(
                    title: vehicle.name,
                    detail: [
                      [
                        if (vehicle.isMain) 'Principal',
                        if (vehicle.plate case final plate?) formatPlate(plate),
                        formatKm(vehicle.odometer),
                      ].join(', '),
                      for (final (vehicle: _, :part) in dueParts([vehicle]))
                        '${part.name}: ${part.wear}',
                      if (vehicle.unsent) unsentNote,
                    ].join('\n'),
                    value: switch (vehicle.costPerKm) {
                      final cost? => formatUnitCost(cost),
                      null => null,
                    },
                    valueNote: 'por km',
                    onTap: () => openScreen(
                      context,
                      VehicleDetailsScreen(sync: sync, vehicleId: vehicle.id),
                    ),
                  ),
              ],
            ),
          ],
        ),
      );
    },
  );
}
