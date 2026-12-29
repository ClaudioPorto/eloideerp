import '../api/models.dart';
import '../format.dart';
import '../vehicles.dart';

/// Depois de tantas horas, é provável que a pessoa tenha esquecido de fechar o turno.
const _longShift = Duration(hours: 16);

class Trip {
  Trip.fromJson(Json json)
    : id = json['id'],
      occurredAt = DateTime.parse(json['occurredAt']),
      amount = json['amount'],
      kilometers = json['kilometers'],
      endOdometer = json['endOdometer'],
      profit = json['profit'],
      unsent = json['unsent'] == true;

  final String id;
  final DateTime occurredAt;
  final String amount;
  final String kilometers;

  /// Km do painel no fim, se foi informado.
  final int? endOdometer;

  /// `null` se falta o custo do veículo.
  final String? profit;
  final bool unsent;
}

/// Turno de quem dirige. Os números vêm da API ou, sem internet, da mesma conta feita no aparelho.
class Shift {
  Shift.fromJson(Json json)
    : id = json['id'],
      isOpen = json['status'] == 'OPEN',
      vehicle = Option.fromJson(json['vehicle']),
      fuel = switch (json['fuel']) {
        final code? => Fuel.parse(code),
        null => null,
      },
      startedAt = DateTime.parse(json['startedAt']),
      endedAt = DateTime.tryParse(json['endedAt'] ?? ''),
      startOdometer = json['startOdometer'],
      endOdometer = json['endOdometer'],
      trips = [for (final trip in (json['trips'] as List).cast<Json>()) Trip.fromJson(trip)],
      revenue = json['revenue'],
      kilometers = json['kilometers'],
      emptyKilometers = json['emptyKilometers'],
      cost = json['cost'],
      profit = json['profit'],
      leftover = json['leftover'];

  static List<Shift> list(Object? json) => [
    for (final item in (json as List? ?? const []).cast<Json>()) Shift.fromJson(item),
  ];

  final String id;
  final bool isOpen;
  final Option vehicle;

  /// O que vale no custo. `null` nos turnos antigos: era o mais usado do veículo.
  final Fuel? fuel;
  final DateTime startedAt;
  final DateTime? endedAt;
  final int startOdometer;
  final int? endOdometer;

  /// Da primeira para a última.
  final List<Trip> trips;
  final String revenue;

  /// Do painel. Com o turno aberto, só os das corridas.
  final String kilometers;

  /// Rodados sem passageiro. `null` com o turno aberto.
  final String? emptyKilometers;

  /// `null`, como os dois seguintes, se falta o consumo ou o preço do combustível do veículo.
  final String? cost;
  final String? profit;

  /// Receita menos combustível e desgaste. É o que se compara com a meta: as contas fazem parte dela.
  final String? leftover;

  /// Onde o painel estava no fim da última corrida.
  int get lastOdometer =>
      [startOdometer, for (final trip in trips) ?trip.endOdometer].reduce((a, b) => a > b ? a : b);

  bool isForgotten(DateTime now) => isOpen && now.difference(startedAt) > _longShift;
}

/// Quanto precisa sobrar em cada dia de trabalho. Tudo `null` enquanto não há meta.
class Goal {
  const Goal({
    required this.monthlyIncome,
    required this.daysPerMonth,
    required this.monthlyBills,
    required this.dailyMinimum,
    required this.dailyTarget,
  });

  Goal.fromJson(Json json)
    : this(
        monthlyIncome: json['monthlyIncome'],
        daysPerMonth: json['daysPerMonth'],
        monthlyBills: json['monthlyBills'],
        dailyMinimum: json['dailyMinimum'],
        dailyTarget: json['dailyTarget'],
      );

  final String? monthlyIncome;
  final int? daysPerMonth;

  /// Soma das contas fixas de despesa.
  final String monthlyBills;

  /// Só para as contas.
  final String? dailyMinimum;

  /// Para as contas e para a pessoa.
  final String? dailyTarget;
}

/// Combustível que já vem escolhido: o do último turno do veículo ou, sem ele, o mais usado.
VehicleFuel usualFuel(Vehicle vehicle, List<Shift> shifts) {
  final last = shifts.where((shift) => shift.vehicle.id == vehicle.id).firstOrNull?.fuel;
  return vehicle.fuels.firstWhere((item) => item.fuel == last, orElse: () => vehicle.fuels.first);
}

/// O dia de trabalho: o turno aberto e os que começaram no mesmo dia que ele, ou os de hoje.
List<Shift> workdayOf(List<Shift> shifts, DateTime today) {
  final open = shifts.where((shift) => shift.isOpen).firstOrNull;
  final day = open == null ? today : todayInBrazil(open.startedAt);
  return [
    for (final shift in shifts)
      if (shift.isOpen || todayInBrazil(shift.startedAt) == day) shift,
  ];
}

/// Soma dos turnos. `null` se falta o valor de algum.
String? totalOf(Iterable<Shift> shifts, String? Function(Shift shift) value) {
  final values = shifts.map(value).toList();
  return values.contains(null) ? null : sumAmounts(values.nonNulls);
}

/// Como está a meta do dia, em uma frase, e quanto dela já foi feito, de 0 a 1.
({String text, double done}) goalProgress({
  required String leftover,
  required String minimum,
  required String target,
}) {
  final made = toCents(leftover);
  final bills = toCents(minimum);
  final goal = toCents(target);
  final done = goal <= BigInt.zero ? 1.0 : (made / goal).clamp(0.0, 1.0);
  String missing(BigInt until) => formatReais(fromCents(until - made));
  return (
    text: made < bills
        ? 'Faltam ${missing(bills)} para as contas do dia e ${missing(goal)} para a meta.'
        : made < goal
        ? 'As contas do dia estão pagas. Faltam ${missing(goal)} para a meta.'
        : 'Meta do dia batida.',
    done: done,
  );
}
