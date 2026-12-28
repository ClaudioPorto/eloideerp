/** Cores dos gráficos, na ordem em que são usadas. Ficam escritas por inteiro para o Tailwind. */
export const CHART_COLORS = [
  { fill: 'bg-grafico-1', stroke: 'stroke-grafico-1' },
  { fill: 'bg-grafico-2', stroke: 'stroke-grafico-2' },
  { fill: 'bg-grafico-3', stroke: 'stroke-grafico-3' },
  { fill: 'bg-grafico-4', stroke: 'stroke-grafico-4' },
] as const;
export type ChartColor = { fill: string; stroke: string };

export const OTHERS_COLOR = { fill: 'bg-grafico-outros', stroke: 'stroke-grafico-outros' };

export const chartColor = (index: number): ChartColor => CHART_COLORS[index] ?? OTHERS_COLOR;
