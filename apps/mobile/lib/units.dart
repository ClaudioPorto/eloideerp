/// Grandeza de uma unidade. Só se converte dentro da mesma.
enum Dimension { count, lot, mass, volume, length, area, time }

/// Unidades do cadastro, as mesmas da API e da web. `code` é o valor usado pela API. Diária, semana,
/// mês e ano não se convertem, porque não têm um número fixo de horas.
enum Unit {
  unit('UNIT', Dimension.count, 1, 'Unidade', 'unidade', 'unidades', label: 'un'),
  piece('PIECE', Dimension.count, 1, 'Peça', 'peça', 'peças', label: 'pç'),
  pair('PAIR', Dimension.count, 1, 'Par', 'par', 'pares', label: 'par', labels: 'pares'),
  kit('KIT', Dimension.count, 1, 'Kit', 'kit', 'kits', label: 'kit', labels: 'kits'),
  set('SET', Dimension.count, 1, 'Conjunto', 'conjunto', 'conjuntos', label: 'cj'),
  box('BOX', Dimension.count, 1, 'Caixa', 'caixa', 'caixas', label: 'cx'),
  pack('PACK', Dimension.count, 1, 'Pacote', 'pacote', 'pacotes', label: 'pct'),
  bundle('BUNDLE', Dimension.count, 1, 'Fardo', 'fardo', 'fardos', label: 'fd'),
  sack('SACK', Dimension.count, 1, 'Saco', 'saco', 'sacos', label: 'sc'),
  bottle('BOTTLE', Dimension.count, 1, 'Garrafa', 'garrafa', 'garrafas', label: 'gf'),
  can('CAN', Dimension.count, 1, 'Lata', 'lata', 'latas', label: 'lt'),
  jar('JAR', Dimension.count, 1, 'Pote', 'pote', 'potes', label: 'pote', labels: 'potes'),
  roll('ROLL', Dimension.count, 1, 'Rolo', 'rolo', 'rolos', label: 'rl'),
  sheet('SHEET', Dimension.count, 1, 'Folha', 'folha', 'folhas', label: 'fl'),
  portion(
    'PORTION',
    Dimension.count,
    1,
    'Porção',
    'porção',
    'porções',
    label: 'porção',
    labels: 'porções',
  ),
  dozen(
    'DOZEN',
    Dimension.lot,
    12,
    'Dúzia (12 unidades)',
    'dúzia',
    'dúzias',
    label: 'dz',
    prefersSmall: true,
  ),
  hundred(
    'HUNDRED',
    Dimension.lot,
    100,
    'Cento (100 unidades)',
    'cento',
    'centos',
    label: 'cento',
    labels: 'centos',
    prefersSmall: true,
  ),
  thousand(
    'THOUSAND',
    Dimension.lot,
    1000,
    'Milheiro (1.000 unidades)',
    'milheiro',
    'milheiros',
    label: 'milheiro',
    labels: 'milheiros',
    prefersSmall: true,
  ),
  gram('GRAM', Dimension.mass, 1, 'Grama (g)', 'grama', 'gramas', label: 'g'),
  kilogram(
    'KILOGRAM',
    Dimension.mass,
    1000,
    'Quilo (kg)',
    'quilo',
    'quilos',
    label: 'kg',
    prefersSmall: true,
  ),
  ton(
    'TON',
    Dimension.mass,
    1000000,
    'Tonelada (t)',
    'tonelada',
    'toneladas',
    label: 't',
    prefersSmall: true,
  ),
  milliliter(
    'MILLILITER',
    Dimension.volume,
    1,
    'Mililitro (ml)',
    'mililitro',
    'mililitros',
    label: 'ml',
  ),
  liter(
    'LITER',
    Dimension.volume,
    1000,
    'Litro (L)',
    'litro',
    'litros',
    label: 'L',
    prefersSmall: true,
  ),
  cubicMeter(
    'CUBIC_METER',
    Dimension.volume,
    1000000,
    'Metro cúbico (m³)',
    'metro cúbico',
    'metros cúbicos',
    label: 'm³',
  ),
  millimeter(
    'MILLIMETER',
    Dimension.length,
    1,
    'Milímetro (mm)',
    'milímetro',
    'milímetros',
    label: 'mm',
  ),
  centimeter(
    'CENTIMETER',
    Dimension.length,
    10,
    'Centímetro (cm)',
    'centímetro',
    'centímetros',
    label: 'cm',
  ),
  meter(
    'METER',
    Dimension.length,
    1000,
    'Metro (m)',
    'metro',
    'metros',
    label: 'm',
    prefersSmall: true,
  ),
  kilometer(
    'KILOMETER',
    Dimension.length,
    1000000,
    'Quilômetro (km)',
    'quilômetro',
    'quilômetros',
    label: 'km',
  ),
  squareCentimeter(
    'SQUARE_CENTIMETER',
    Dimension.area,
    1,
    'Centímetro quadrado (cm²)',
    'centímetro quadrado',
    'centímetros quadrados',
    label: 'cm²',
  ),
  squareMeter(
    'SQUARE_METER',
    Dimension.area,
    10000,
    'Metro quadrado (m²)',
    'metro quadrado',
    'metros quadrados',
    label: 'm²',
  ),
  hectare('HECTARE', Dimension.area, 100000000, 'Hectare (ha)', 'hectare', 'hectares', label: 'ha'),
  minute('MINUTE', Dimension.time, 1, 'Minuto', 'minuto', 'minutos', label: 'min'),
  hour('HOUR', Dimension.time, 60, 'Hora', 'hora', 'horas', label: 'h', prefersSmall: true),
  day('DAY', Dimension.time, 1, 'Diária', 'diária', 'diárias', label: 'diária', labels: 'diárias'),
  week(
    'WEEK',
    Dimension.time,
    1,
    'Semana',
    'semana',
    'semanas',
    label: 'semana',
    labels: 'semanas',
  ),
  month('MONTH', Dimension.time, 1, 'Mês', 'mês', 'meses', label: 'mês', labels: 'meses'),
  year('YEAR', Dimension.time, 1, 'Ano', 'ano', 'anos', label: 'ano', labels: 'anos');

  const Unit(
    this.code,
    this.dimension,
    this.size,
    this.name,
    this.singular,
    this.plural, {
    required this.label,
    String? labels,
    this.prefersSmall = false,
  }) : labels = labels ?? label;

  final String code;
  final Dimension dimension;

  /// Tamanho dentro da grandeza: 1 kg vale 1000 g.
  final int size;

  /// Como aparece na lista do cadastro.
  final String name;
  final String singular;
  final String plural;

  /// Ao lado do número, e o plural, quando não é um símbolo.
  final String label;
  final String labels;

  /// Na ficha técnica, menos de uma aparece na medida menor: "250 g".
  final bool prefersSmall;

  /// O que se conta e só sai inteiro. A dúzia, o cento e o milheiro aceitam fração.
  bool get isWhole => dimension == Dimension.count;

  /// O que se pesa pode ser comprado ou usado em volume, pelo peso do litro.
  bool get isMass => dimension == Dimension.mass;

  /// Outras medidas em que a pessoa pode digitar. A primeira é a de leitura.
  List<Unit> get also => _also[this] ?? const [];

  static Unit parse(Object? code) =>
      values.firstWhere((unit) => unit.code == code, orElse: () => Unit.unit);
}

const _also = {
  Unit.dozen: [Unit.unit],
  Unit.hundred: [Unit.unit],
  Unit.thousand: [Unit.unit],
  Unit.gram: [Unit.kilogram],
  Unit.kilogram: [Unit.gram],
  Unit.ton: [Unit.kilogram, Unit.gram],
  Unit.milliliter: [Unit.liter],
  Unit.liter: [Unit.milliliter],
  Unit.cubicMeter: [Unit.liter],
  Unit.millimeter: [Unit.centimeter, Unit.meter],
  Unit.centimeter: [Unit.meter],
  Unit.meter: [Unit.centimeter],
  Unit.kilometer: [Unit.meter],
  Unit.squareCentimeter: [Unit.squareMeter],
  Unit.squareMeter: [Unit.squareCentimeter],
  Unit.hectare: [Unit.squareMeter],
  Unit.minute: [Unit.hour],
  Unit.hour: [Unit.minute],
};

/// Para o campo do cadastro.
const unitGroups = {
  'Contagem e embalagem': {Dimension.count, Dimension.lot},
  'Peso': {Dimension.mass},
  'Volume': {Dimension.volume},
  'Comprimento e distância': {Dimension.length},
  'Área': {Dimension.area},
  'Tempo': {Dimension.time},
};
