import 'package:material_ui/material_ui.dart';

import '../format.dart';
import '../offline/sync_service.dart';
import '../stock.dart';
import '../vehicles.dart';
import '../widgets/cards.dart';
import '../widgets/open_form.dart';
import 'vehicle_log_screen.dart';

/// Quanto custa cada km de um veículo e quanto falta para cada troca.
class VehicleDetailsScreen extends StatelessWidget {
  const VehicleDetailsScreen({super.key, required this.sync, required this.vehicleId});

  final SyncService sync;
  final String vehicleId;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: sync,
    builder: (context, _) {
      final vehicle = sync.workspace?.vehicles
          .where((vehicle) => vehicle.id == vehicleId)
          .firstOrNull;
      return Scaffold(
        appBar: AppBar(title: Text(vehicle?.name ?? 'Veículo')),
        body: vehicle == null
            // Arquivado agora, no site.
            ? const Padding(
                padding: EdgeInsets.all(24),
                child: Text('Este veículo não está mais na sua lista.'),
              )
            : SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 16,
                  children: [
                    FilledButton(
                      onPressed: () => _record(context),
                      child: const Text('Registrar abastecimento, troca ou km'),
                    ),
                    _cost(vehicle),
                    if (vehicle.fuels.length > 1) _comparison(vehicle.fuels),
                    _yearly(vehicle.fixedCosts),
                    Section(
                      title: 'Quilometragem',
                      children: [
                        Text(
                          formatKm(vehicle.odometer),
                          style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
                        ),
                        Text(
                          [
                            'Último km anotado: ${formatKm(vehicle.lastOdometer)}, em '
                                '${formatDate(vehicle.lastDate)}.',
                            if (vehicle.unsent) '$unsentNote.',
                          ].join('\n'),
                        ),
                      ],
                    ),
                    Section(
                      title: 'O que se gasta com os km',
                      note: vehicle.parts.isEmpty
                          ? 'Cadastre no site o óleo, os pneus e o que mais se gasta. Assim o custo '
                                'por km fica certo, e o sistema avisa a hora de trocar.'
                          : 'Toque em um para registrar a troca.',
                      children: [
                        for (final part in vehicle.parts)
                          Item(
                            title: part.name,
                            detail: [
                              '${part.wear}.',
                              '${part.quantity == '1' ? '' : '${formatQuantity(part.quantity)} × '}'
                                  '${formatReais(part.unitCost)}, a cada '
                                  '${formatKm(part.lifespanKm)}',
                            ].join('\n'),
                            alert: part.isDue,
                            onTap: () => _record(context, part),
                          ),
                      ],
                    ),
                    const Text(
                      'O que já foi registrado, e como desfazer, ficam no site.',
                      style: TextStyle(fontSize: 13),
                    ),
                  ],
                ),
              ),
      );
    },
  );

  Future<void> _record(BuildContext context, [VehiclePart? part]) => openForm(
    context,
    sync,
    (workspace) => VehicleLogScreen(
      workspace: workspace,
      vehicle: workspace.vehicles.firstWhere((vehicle) => vehicle.id == vehicleId),
      part: part,
    ),
  );

  static Widget _cost(Vehicle vehicle) => Section(
    title: 'Custo de cada km',
    note: vehicle.unsent ? 'O custo muda depois que os registros novos forem enviados.' : null,
    children: [
      if (vehicle.costPerKm case final cost?)
        Text(
          formatUnitCost(cost),
          style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
        )
      else
        const Text(
          'Falta quantos km faz por litro ou o preço do combustível. Registre um abastecimento e '
          'informe o consumo no site.',
        ),
      if (vehicle.variablePerKm case final variable?)
        ItemLine('Só quando roda (variável)', formatUnitCost(variable), strong: true),
      if (vehicle.fuels.first case VehicleFuel(:final fuel, :final costPerKm?) && final use) ...[
        ItemLine(
          vehicle.fuels.length > 1 ? '${fuel.title}, o mais usado' : 'Combustível',
          formatUnitCost(costPerKm),
        ),
        Text('${_use(use)}.', style: const TextStyle(fontSize: 13)),
      ],
      for (final part in vehicle.parts) ItemLine(part.name, formatUnitCost(part.costPerKm)),
      if (vehicle.fixedCosts case final fixed?) ...[
        ItemLine('Rodando ou não (fixo)', formatUnitCost(fixed.costPerKm), strong: true),
        Text(
          '${formatReais(fixed.perYear)} por ano, em ${formatKm(fixed.kilometers)}. '
          '${fixed.isMeasured ? 'Km medidos nos registros.' : 'Km que você informou.'}',
          style: const TextStyle(fontSize: 13),
        ),
      ],
    ],
  );

  /// "10 km/L, a R$ 6,00 por L".
  static String _use(VehicleFuel use) => switch (use) {
    VehicleFuel(:final fuel, :final consumption?, :final price?) =>
      '${formatQuantity(consumption)} km/${fuel.label}, a ${formatUnitCost(price)} '
          'por ${fuel.label}',
    VehicleFuel(consumption: null, :final fuel) => 'Falta quantos km faz por ${fuel.label}',
    _ => 'Falta o preço',
  };

  static Widget _comparison(List<VehicleFuel> fuels) => Section(
    title: 'Qual combustível compensa',
    note: switch (fuels.where((item) => item.isCheapest).firstOrNull) {
      final cheapest? =>
        '${cheapest.fuel.title} é o mais barato por km hoje.'
            '${switch (cheapest.yearlySaving) {
              final saving? when toParts(saving) > BigInt.zero => ' Em um ano, economiza cerca de ${formatReais(saving)}.',
              _ => '',
            }}',
      null => 'Informe no site quantos km faz e o preço de cada um para comparar.',
    },
    children: [
      for (final item in fuels) ...[
        ItemLine(
          item.fuel.title,
          item.costPerKm == null ? 'Sem custo ainda' : '${formatUnitCost(item.costPerKm!)} por km',
          strong: item.isCheapest,
        ),
        Text(
          [
            '${_use(item)}.',
            if (item != fuels.first)
              if (item.savingText(fuels.first.fuel) case final saving?) '$saving.',
          ].join('\n'),
          style: const TextStyle(fontSize: 13),
        ),
      ],
    ],
  );

  static Widget _yearly(FixedCosts? costs) => Section(
    title: 'Custos do ano',
    note: costs == null
        ? 'Seguro, IPVA e a perda de valor do veículo ainda não entram no custo por km. Informe-os '
              'no site.'
        : 'Servem só para o custo por km. Para mudar, use o site.',
    children: [
      for (final (:name, :amount) in costs?.items ?? <({String name, String amount})>[])
        ItemLine(name, formatReais(amount)),
      if (costs != null) ItemLine('Total por ano', formatReais(costs.perYear), strong: true),
    ],
  );
}
