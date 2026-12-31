import 'package:material_ui/material_ui.dart';

import '../format.dart';
import '../stock.dart';
import '../theme.dart';
import '../vehicles.dart';
import '../widgets/cards.dart';
import 'shift.dart';

String formatDriven(String kilometers) => formatStock(kilometers, Unit.kilometer);

/// "18:10", no horário do aparelho.
String formatTime(DateTime moment) => formatMoment(moment).split(', ').last;

String describeProfit(String profit) =>
    '${profitLabel(profit)} de ${formatReais(withoutSign(profit))}';

/// Vermelho no prejuízo. `null` deixa a cor de sempre.
Color? lossColor(String? profit) => profit != null && isLoss(profit) ? Brand.acao : null;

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
        Amount(
          profitLabel(profit),
          withoutSign(profit),
          icon: Icons.balance,
          valueColor: lossColor(profit),
          strong: true,
        ),
      if (shift.fuels case final fuels when fuels.isNotEmpty)
        ItemLine(
          fuels.length == 1 ? 'Combustível' : 'Combustíveis',
          fuels.map((fuel) => fuel.title).join(', '),
        ),
      ItemLine(shift.isOpen ? 'Rodados em corridas' : 'Rodados', formatDriven(shift.kilometers)),
      if (shift.emptyKilometers case final empty?) ItemLine('Sem passageiro', formatDriven(empty)),
      ...actions,
    ],
  );
}

/// O dia comparado com a meta: o que já entrou nas corridas e quanto faturar para pagar tudo.
class GoalCard extends StatelessWidget {
  const GoalCard({super.key, required this.goal, required this.workday, required this.onEdit});

  final Goal goal;

  /// Os turnos do dia de trabalho.
  final List<Shift> workday;
  final VoidCallback onEdit;

  @override
  Widget build(BuildContext context) {
    final Goal(:dailyMinimum, :dailyTarget, :driving) = goal;
    if (dailyMinimum == null || dailyTarget == null) {
      return Section(
        title: 'Meta do dia',
        children: [
          const Text('Diga quanto quer ganhar e veja quanto precisa fazer em cada dia.'),
          OutlinedButton(onPressed: onEdit, child: const Text('Definir meta')),
        ],
      );
    }
    final leftover = totalOf(workday, (shift) => shift.leftover);
    final edit = TextButton(onPressed: onEdit, child: const Text('Mudar a meta'));
    if (driving == null) {
      return Section(
        title: 'Meta do dia',
        note:
            'Conta o que sobra depois do combustível e do desgaste do veículo. Para ver quanto '
            'faturar, informe no veículo o combustível e quantos km roda por dia.',
        children: [
          if (leftover != null) ...[
            ..._progress(goalProgress(made: leftover, minimum: dailyMinimum, target: dailyTarget)),
            Amount('Sobrou até agora', leftover, strong: true),
          ],
          Amount('Precisa sobrar, só para as contas', dailyMinimum),
          Amount('Precisa sobrar, com o seu salário', dailyTarget),
          edit,
        ],
      );
    }
    final (:kilometers, :cost, :revenue) = driving;
    final made = sumAmounts(workday.map((shift) => shift.revenue));
    final minimum = sumAmounts([dailyMinimum, cost]);
    final progress = goalProgress(made: made, minimum: minimum, target: revenue);
    final average = averagePerKm(
      made,
      workday.map((shift) => shift.drivenSoFar).fold('0', addQuantities),
    );
    // Quem rodou mais que o previsto gastou mais, e a meta do dia pode não pagar tudo.
    final missing = leftover == null || toCents(made) < toCents(revenue)
        ? BigInt.zero
        : toCents(dailyTarget) - toCents(leftover);
    return Section(
      title: 'Meta do dia',
      note:
          'O faturado soma as corridas registradas. A meta paga as contas, o seu salário, o '
          'combustível e o desgaste de ${formatKm(kilometers)}. A média conta também os km sem '
          'passageiro e, com o turno aberto, vai até a última corrida.',
      children: [
        ..._progress(
          missing > BigInt.zero
              ? (
                  text:
                      'Você faturou a meta, mas rodou mais que o previsto. Faltam '
                      '${formatReais(fromCents(missing))} para pagar tudo.',
                  done: progress.done,
                )
              : progress,
        ),
        Amount('Já faturado', made, strong: true),
        Amount('Meta: faturar no dia', revenue, strong: true),
        if (average != null) Amount('Média por km já faturada', average),
        Amount('Meta por km', averagePerKm(revenue, '$kilometers')!),
        Amount('Só para as contas, sem o seu salário', minimum),
        edit,
      ],
    );
  }

  List<Widget> _progress(({String text, double done}) progress) => [
    Text(progress.text, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
    ExcludeSemantics(
      child: LinearProgressIndicator(
        value: progress.done,
        minHeight: 10,
        borderRadius: BorderRadius.circular(5),
        color: Brand.sucesso,
        backgroundColor: Brand.areia,
      ),
    ),
  ];
}

/// Uma corrida, com o que cada km dela pagou. Fica em vermelho se não pagou o custo.
class TripRow extends StatelessWidget {
  const TripRow(this.trip, {super.key, this.showFuel = false, this.onTap});

  final Trip trip;

  /// Só faz falta quando o turno usou mais de um.
  final bool showFuel;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Item(
    title: '${formatTime(trip.occurredAt)}, ${formatDriven(trip.kilometers)}',
    detail: [
      if (trip.profit case final profit?) describeProfit(profit),
      if (trip.fuel case final fuel? when showFuel) fuel.title,
      if (trip.unsent) unsentNote,
    ].join('. '),
    value: formatReais(trip.amount),
    valueNote: switch (averagePerKm(trip.amount, trip.kilometers)) {
      final average? => '${formatReais(average)} por km',
      null => null,
    },
    color: lossColor(trip.profit),
    onTap: onTap,
  );
}
