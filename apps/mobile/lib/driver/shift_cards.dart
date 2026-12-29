import 'package:material_ui/material_ui.dart';

import '../format.dart';
import '../stock.dart';
import '../theme.dart';
import '../widgets/cards.dart';
import 'shift.dart';

String formatDriven(String kilometers) => formatStock(kilometers, Unit.kilometer);

/// "18:10", no horário do aparelho.
String formatTime(DateTime moment) => formatMoment(moment).split(', ').last;

/// Quando o lucro não aparece, por falta do custo.
const _noCost =
    'Para ver o lucro, informe no site o consumo e o preço do combustível deste veículo.';

/// Quanto o turno rendeu.
class ShiftResult extends StatelessWidget {
  const ShiftResult(this.shift, {super.key, required this.title, this.actions = const []});

  final Shift shift;
  final String title;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) => Section(
    title: title,
    note: shift.profit == null ? _noCost : null,
    children: [
      Text(
        '${shift.vehicle.name}, desde ${formatMoment(shift.startedAt)}'
        '${switch (shift.endedAt) {
          final end? => ' até ${formatMoment(end)}',
          null => '',
        }}',
      ),
      Amount('Recebido', shift.revenue, icon: Icons.arrow_outward, color: Brand.sucesso),
      if (shift.cost case final cost?)
        Amount('Custo dos km', cost, icon: Icons.south_east, color: Brand.acao),
      if (shift.profit case final profit?)
        Amount('Lucro', profit, icon: Icons.balance, strong: true),
      if (shift.fuel case final fuel?) ItemLine('Combustível', fuel.title),
      ItemLine(shift.isOpen ? 'Rodados em corridas' : 'Rodados', formatDriven(shift.kilometers)),
      if (shift.emptyKilometers case final empty?) ItemLine('Sem passageiro', formatDriven(empty)),
      ...actions,
    ],
  );
}

/// O dia comparado com a meta.
class GoalCard extends StatelessWidget {
  const GoalCard({super.key, required this.goal, required this.leftover, required this.onEdit});

  final Goal goal;

  /// O que sobrou no dia. `null` se falta o custo do veículo.
  final String? leftover;
  final VoidCallback onEdit;

  @override
  Widget build(BuildContext context) {
    final Goal(:dailyMinimum, :dailyTarget) = goal;
    if (dailyMinimum == null || dailyTarget == null) {
      return Section(
        title: 'Meta do dia',
        children: [
          const Text('Diga quanto quer ganhar e veja quanto precisa fazer em cada dia.'),
          OutlinedButton(onPressed: onEdit, child: const Text('Definir meta')),
        ],
      );
    }
    final progress = switch (leftover) {
      final made? => goalProgress(leftover: made, minimum: dailyMinimum, target: dailyTarget),
      null => null,
    };
    return Section(
      title: 'Meta do dia',
      note: progress == null
          ? _noCost
          : 'Conta o que sobra depois do combustível e do desgaste do veículo.',
      children: [
        if (progress case (:final text, :final done)) ...[
          Text(text, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
          ExcludeSemantics(
            child: LinearProgressIndicator(
              value: done,
              minHeight: 10,
              borderRadius: BorderRadius.circular(5),
              color: Brand.sucesso,
              backgroundColor: Brand.areia,
            ),
          ),
          Amount('Sobrou até agora', leftover!, strong: true),
        ],
        Amount('Só para as contas', dailyMinimum),
        Amount('Meta', dailyTarget),
        TextButton(onPressed: onEdit, child: const Text('Mudar a meta')),
      ],
    );
  }
}

class TripRow extends StatelessWidget {
  const TripRow(this.trip, {super.key, this.onTap});

  final Trip trip;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Item(
    title: '${formatTime(trip.occurredAt)}, ${formatDriven(trip.kilometers)}',
    detail: [
      if (trip.profit case final profit?) 'Lucro de ${formatReais(profit)}',
      if (trip.unsent) unsentNote,
    ].join('. '),
    value: formatReais(trip.amount),
    onTap: onTap,
  );
}
