import { cardClass, cardTitleClass } from '../../../../../../components/ui';
import { formatDays, formatDaysLeft, outlookOf, reasonsOf } from '../../../../../../lib/forecast';
import type { Product } from '../../../../../../lib/session';
import { formatStock, fromParts, isZero, levelsOf } from '../../../../../../lib/stock';

const cellClass = 'py-2 pl-3 text-right first:pl-0 first:text-left';

/** O estoque ideal do produto, por que é esse e o que deve sair nos próximos dias. */
export function Forecast({ product }: { product: Product }) {
  const { unit } = product;
  const left = formatDaysLeft(product);
  const outlook = outlookOf(product);
  return (
    <section
      aria-labelledby="previsao"
      className={`${cardClass} flex min-w-0 flex-col items-start gap-3`}
    >
      <h2 id="previsao" className={cardTitleClass}>
        Previsão
      </h2>
      {outlook.length === 0 ? (
        <p>
          Ainda é cedo para calcular. Quando este item sair em pelo menos três dias diferentes, por
          venda ou por uso, o sistema sugere o estoque ideal.
        </p>
      ) : (
        <>
          <p>
            Estoque ideal:{' '}
            <strong className="text-xl">
              {formatStock(fromParts(levelsOf(product)!.ideal), unit)}
            </strong>
          </p>
          {left && (
            <p>
              O que você tem dá para: <strong>{left}</strong>
            </p>
          )}
          <table className="w-full">
            <thead className="border-b border-areia text-sm">
              <tr>
                <th scope="col" className={cellClass}>
                  Próximos
                </th>
                <th scope="col" className={cellClass}>
                  Deve sair
                </th>
                <th scope="col" className={cellClass}>
                  Falta
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-areia">
              {outlook.map(({ days, use, missing }) => (
                <tr key={days}>
                  <th scope="row" className={`${cellClass} font-normal`}>
                    {formatDays(days)}
                  </th>
                  <td className={cellClass}>{formatStock(use, unit)}</td>
                  <td className={`${cellClass} font-medium`}>
                    {isZero(missing) ? 'Nada' : formatStock(missing, unit)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {reasonsOf(product).map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
