import 'package:material_ui/material_ui.dart';

import '../format.dart';
import '../offline/sync_service.dart';
import '../widgets/cards.dart';
import '../widgets/message.dart';
import '../widgets/open_form.dart';
import 'close_shift_screen.dart';
import 'confirm_and_record.dart';
import 'shift.dart';
import 'shift_cards.dart';
import 'trip_screen.dart';

/// Um turno, com as corridas dele. Fechado, pode ser reaberto para corrigir.
class ShiftScreen extends StatelessWidget {
  const ShiftScreen({super.key, required this.sync, required this.id});

  final SyncService sync;
  final String id;

  void _undo(BuildContext context, Shift shift, Trip trip) => confirmAndRecord(
    context,
    title: 'Desfazer esta corrida?',
    text:
        'A corrida de ${formatReais(trip.amount)}, às ${formatTime(trip.occurredAt)}, sai do turno.',
    action: 'Desfazer',
    record: () => sync.workspace!.undoTrip(shift, trip),
    done: 'Corrida desfeita.',
  );

  void _reopen(BuildContext context, Shift shift) => confirmAndRecord(
    context,
    title: 'Reabrir este turno?',
    text: shift.trips.isEmpty
        ? 'Depois de corrigir, feche-o de novo.'
        : 'A receita dele será estornada no Financeiro. Depois de corrigir, feche o turno de novo '
              'para registrar a certa.',
    action: 'Reabrir',
    record: () => sync.workspace!.reopenShift(shift),
    done: 'Turno reaberto.',
  );

  Future<void> _cancel(BuildContext context, Shift shift) => confirmAndRecord(
    context,
    title: 'Cancelar este turno?',
    text: 'Use se ele foi aberto por engano. O km anotado na abertura também sai do veículo.',
    action: 'Cancelar turno',
    record: () => sync.workspace!.cancelShift(shift),
    done: 'Turno cancelado.',
  );

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: sync,
    builder: (context, _) {
      final shifts = sync.workspace?.shifts ?? const <Shift>[];
      final shift = shifts.where((shift) => shift.id == id).firstOrNull;
      return Scaffold(
        appBar: AppBar(title: const Text('Turno')),
        body: shift == null
            ? FullMessage(
                title: 'Este turno não está mais na lista',
                actionLabel: 'Voltar',
                onAction: () => Navigator.of(context).pop(),
              )
            : _content(context, shift, isAnotherOpen: shifts.any((other) => other.isOpen)),
      );
    },
  );

  Widget _content(BuildContext context, Shift shift, {required bool isAnotherOpen}) => ListView(
    padding: const EdgeInsets.fromLTRB(16, 20, 16, 24),
    children: [
      ShiftResult(
        shift,
        title: shift.isOpen ? 'Turno aberto' : 'Turno fechado',
        actions: [
          if (shift.isOpen) ...[
            FilledButton(
              onPressed: () => openForm(
                context,
                sync,
                (workspace) => TripScreen(workspace: workspace, shift: shift),
              ),
              child: const Text('Nova corrida'),
            ),
            OutlinedButton(
              onPressed: () => openForm(
                context,
                sync,
                (workspace) => CloseShiftScreen(workspace: workspace, shift: shift),
              ),
              child: const Text('Fechar turno'),
            ),
            if (shift.trips.isEmpty)
              TextButton(
                onPressed: () => _cancel(context, shift),
                child: const Text('Cancelar turno'),
              ),
          ] else if (!isAnotherOpen)
            OutlinedButton(
              onPressed: () => _reopen(context, shift),
              child: const Text('Reabrir para corrigir'),
            ),
        ],
      ),
      const SizedBox(height: 16),
      Section(
        title: 'Corridas',
        note: shift.trips.isEmpty
            ? 'Nenhuma corrida neste turno.'
            : shift.isOpen
            ? 'Toque em uma corrida para desfazer.'
            : null,
        children: [
          for (final trip in shift.trips.reversed)
            TripRow(
              trip,
              showFuel: shift.fuels.length > 1,
              onTap: shift.isOpen ? () => _undo(context, shift, trip) : null,
            ),
        ],
      ),
    ],
  );
}
