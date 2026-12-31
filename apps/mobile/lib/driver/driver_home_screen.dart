import 'package:material_ui/material_ui.dart';

import '../access_lock.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../offline/sync_service.dart';
import '../screens/account_screen.dart';
import '../screens/unsent_screen.dart';
import '../screens/vehicle_details_screen.dart';
import '../screens/vehicle_log_screen.dart';
import '../setup/setup.dart';
import '../setup/setup_entry.dart';
import '../theme.dart';
import '../vehicles.dart';
import '../widgets/cards.dart';
import '../widgets/message.dart';
import '../widgets/open_form.dart';
import '../widgets/sync_banner.dart';
import 'close_shift_screen.dart';
import 'driver_app.dart';
import 'goal_screen.dart';
import 'open_shift_screen.dart';
import 'shift.dart';
import 'shift_cards.dart';
import 'shift_screen.dart';
import 'trip_screen.dart';

/// O turno de agora, a meta do dia e os turnos do mês.
class DriverHomeScreen extends StatefulWidget {
  const DriverHomeScreen({super.key, required this.sync, required this.lock});

  final SyncService sync;
  final AccessLock lock;

  @override
  State<DriverHomeScreen> createState() => _DriverHomeScreenState();
}

class _DriverHomeScreenState extends State<DriverHomeScreen> {
  late final AppLifecycleListener _lifecycle;

  SyncService get _sync => widget.sync;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(onShow: _sync.resume, onHide: _sync.pause);
    _sync.start();
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    _sync.stop();
    super.dispose();
  }

  Future<void> _open(Widget Function(Workspace workspace) form) => openForm(context, _sync, form);

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: _sync,
    builder: (context, _) {
      final workspace = _sync.workspace;
      final open = workspace?.shifts.where((shift) => shift.isOpen).firstOrNull;
      return Scaffold(
        appBar: AppBar(
          title: const Text(driverAppName),
          actions: [
            IconButton(
              tooltip: 'Conta',
              icon: const Icon(Icons.account_circle_outlined),
              onPressed: () => openScreen(
                context,
                AccountScreen(sync: _sync, lock: widget.lock, workspace: workspace),
              ),
            ),
          ],
        ),
        floatingActionButton: open == null
            ? null
            : FloatingActionButton.extended(
                onPressed: () =>
                    _open((workspace) => TripScreen(workspace: workspace, shift: open)),
                icon: const Icon(Icons.add),
                label: const Text('Corrida'),
              ),
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SyncBanner(
              sync: _sync,
              onOpen: () => openScreen(context, UnsentScreen(sync: _sync)),
            ),
            SetupBanner(_sync),
            Expanded(child: _body(workspace, open)),
          ],
        ),
      );
    },
  );

  Widget _body(Workspace? workspace, Shift? open) {
    final site = _sync.api.site.host;
    if (workspace == null) {
      return _sync.isLoading
          ? const Center(child: CircularProgressIndicator(semanticsLabel: 'Carregando'))
          : FullMessage(title: errorText(_sync.error), onAction: _sync.sync);
    }
    if (needsCompany(_sync)) return SetupInvite(_sync);
    if (workspace.blocker case final blocker?) {
      return FullMessage(
        title: blocker.title,
        text: '${blocker.text}\n\n$site',
        onAction: _sync.sync,
      );
    }
    if (workspace.vehicles.isEmpty) {
      final steps = workspace.setup?.steps ?? const [];
      if (steps.any((step) => step.id == StepId.vehicle)) {
        return FullMessage(
          title: 'Cadastre seu veículo',
          text: 'Informe também o consumo e o preço do combustível, para ver o lucro.',
          actionLabel: 'Cadastrar',
          onAction: () => completeSetup(context, _sync),
        );
      }
      return FullMessage(
        title: 'Cadastre seu veículo no site',
        text: 'Informe também o consumo e o preço do combustível, para ver o lucro.\n\n$site',
        onAction: _sync.sync,
      );
    }
    final others = workspace.shifts.where((shift) => shift != open).toList();
    final workday = workdayOf(workspace.shifts, todayInBrazil());
    return RefreshIndicator(
      onRefresh: _sync.sync,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        // O fim da lista passa do botão de registrar.
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 96),
        children: [
          if (open != null && open.isForgotten(DateTime.now())) ...[
            _Forgotten(open),
            const SizedBox(height: 16),
          ],
          if (open == null) _start() else ..._current(open),
          if (workspace.goal case final goal?) ...[
            const SizedBox(height: 16),
            GoalCard(
              goal: goal,
              workday: workday,
              onEdit: () => _open((workspace) => GoalScreen(workspace: workspace, goal: goal)),
            ),
          ],
          const SizedBox(height: 16),
          _vehicles(workspace.vehicles, open),
          const SizedBox(height: 16),
          Section(
            title: 'Turnos do mês',
            note: others.isEmpty ? 'Os turnos fechados aparecem aqui.' : null,
            children: [for (final shift in others) _row(shift)],
          ),
        ],
      ),
    );
  }

  Widget _start() => Section(
    title: 'Nenhum turno aberto',
    children: [
      const Text('Anote o km do painel ao sair, para saber também quanto rodou sem passageiro.'),
      FilledButton(
        onPressed: () => _open((workspace) => OpenShiftScreen(workspace: workspace)),
        child: const Text('Abrir turno'),
      ),
    ],
  );

  List<Widget> _current(Shift shift) => [
    ShiftResult(
      shift,
      title: 'Turno aberto',
      actions: [
        if (shift.trips.lastOrNull case final last?)
          TripRow(last, showFuel: shift.fuels.length > 1),
        OutlinedButton(
          onPressed: () =>
              _open((workspace) => CloseShiftScreen(workspace: workspace, shift: shift)),
          child: const Text('Fechar turno'),
        ),
        TextButton(
          onPressed: () => _details(shift),
          child: Text(switch (shift.trips.length) {
            0 => 'Ver o turno',
            1 => 'Ver a corrida',
            final count => 'Ver as $count corridas',
          }),
        ),
      ],
    ),
  ];

  /// As trocas que estão na hora, o custo de cada km e o que se anota no veículo.
  Widget _vehicles(List<Vehicle> vehicles, Shift? open) {
    final due = dueParts(vehicles);
    return Section(
      title: vehicles.length > 1 ? 'Veículos' : 'Veículo',
      note: due.isEmpty ? null : 'Toque em uma troca para registrar que já fez.',
      children: [
        for (final (:vehicle, :part) in due)
          Item(
            title: vehicles.length > 1 ? '${part.name}, ${vehicle.name}' : part.name,
            detail: '${part.wear}.',
            alert: true,
            onTap: () => _record(vehicle, part),
          ),
        for (final vehicle in vehicles)
          Item(
            title: vehicle.name,
            detail: [formatKm(vehicle.odometer), if (vehicle.unsent) unsentNote].join('. '),
            value: switch (vehicle.costPerKm) {
              final cost? => formatUnitCost(cost),
              null => null,
            },
            valueNote: 'por km',
            onTap: () =>
                openScreen(context, VehicleDetailsScreen(sync: _sync, vehicleId: vehicle.id)),
          ),
        OutlinedButton(
          onPressed: () => _record(
            vehicles.where((vehicle) => vehicle.id == open?.vehicle.id).firstOrNull ??
                vehicles.first,
          ),
          child: const Text('Abastecimento ou troca'),
        ),
      ],
    );
  }

  Future<void> _record(Vehicle vehicle, [VehiclePart? part]) => _open(
    (workspace) => VehicleLogScreen(
      workspace: workspace,
      vehicle: workspace.vehicles.firstWhere((item) => item.id == vehicle.id),
      part: part,
    ),
  );

  void _details(Shift shift) => openScreen(context, ShiftScreen(sync: _sync, id: shift.id));

  Widget _row(Shift shift) => Item(
    title: formatDay(todayInBrazil(shift.startedAt)),
    detail: [
      if (shift.isOpen) 'Aberto',
      formatDriven(shift.kilometers),
      if (shift.profit case final profit?) describeProfit(profit),
    ].join('. '),
    value: formatReais(shift.revenue),
    color: lossColor(shift.profit),
    onTap: () => _details(shift),
  );
}

/// Turno aberto há tempo demais.
class _Forgotten extends StatelessWidget {
  const _Forgotten(this.shift);

  final Shift shift;

  @override
  Widget build(BuildContext context) => Section(
    title: 'Esqueceu de fechar o turno?',
    color: Brand.alertaClaro,
    children: [
      Text(
        'Ele está aberto desde ${formatMoment(shift.startedAt)}. Feche com o km do painel de agora. '
        'Os km rodados fora das corridas contam como sem passageiro.',
      ),
    ],
  );
}
