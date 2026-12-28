import { formatShortMonth } from '../lib/dates';

/** Dia e mês, como em uma folha de calendário. */
export const DateTile = ({ date }: { date: string }) => (
  <time
    dateTime={date}
    className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl bg-primaria-claro leading-tight"
  >
    <span className="text-lg font-bold">{date.slice(8)}</span>{' '}
    <span className="text-xs font-semibold uppercase">{formatShortMonth(date.slice(0, 7))}</span>
  </time>
);
