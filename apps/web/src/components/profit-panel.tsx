import { TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { isEnabled } from '../lib/features';
import { formatReais } from '../lib/money';
import { formatHours, formatPercent, shareOfPrice } from '../lib/profit';
import type { Company, KilometerGoal, ProfitGoal } from '../lib/session';
import { toParts } from '../lib/stock';
import { formatKm, formatUnitCost } from '../lib/vehicles';
import { Panel } from './panel';
import { ProfitForm } from './profit-form';
import { SummaryList, TotalBox } from './summary';
import { linkClass } from './ui';

interface ProfitPanelProps {
  company: Company;
  goal: ProfitGoal;
  /** Quanto entrou em cada km do mês, para comparar com o objetivo. */
  received?: string | null;
}

/** O lucro que a empresa quer e, para quem tem veículo, quanto ganhar por km, hora e minuto. */
export function ProfitPanel({ company, goal, received = null }: ProfitPanelProps) {
  const { profitPercent, vehicles } = goal;
  const hasVehicles = isEnabled(company, 'VEHICLES');
  const [main, ...others] = hasVehicles ? vehicles : [];
  return (
    <Panel icon={TrendingUp} title="Lucro desejado">
      {profitPercent === null ? (
        <p>
          Diga quanto a empresa quer ganhar além do que gasta. O sistema soma esse lucro ao custo
          {hasVehicles
            ? ' de cada km e mostra o objetivo por km, por hora e por minuto.'
            : ' de cada produto e serviço e sugere o preço.'}
        </p>
      ) : (
        <p>
          <strong>{formatPercent(profitPercent)} sobre o custo</strong>, em tudo o que a empresa
          vende. Um produto ou serviço pode ter outro lucro, no cadastro dele, onde também aparece o
          preço sugerido.
        </p>
      )}
      {profitPercent !== null && hasVehicles && (
        <>
          {main ? (
            <Target goal={goal} vehicle={main} percent={profitPercent} received={received} />
          ) : (
            <p>
              Para ver o objetivo por km,{' '}
              <Link href="/vendas/veiculos" className={linkClass}>
                cadastre o veículo
              </Link>
              .
            </p>
          )}
          {others.length > 0 && (
            <>
              <h3 className="font-semibold">Outros veículos, por km</h3>
              <SummaryList
                items={others.map(({ name, pricePerKm }) => [
                  name,
                  pricePerKm === null ? 'Faltam dados' : formatReais(pricePerKm),
                ])}
              />
            </>
          )}
        </>
      )}
      <ProfitForm companyId={company.id} goal={goal} asksHours={hasVehicles} />
    </Panel>
  );
}

interface TargetProps {
  goal: ProfitGoal;
  vehicle: KilometerGoal;
  percent: string;
  received: string | null;
}

/** Do custo ao objetivo, linha por linha. */
function Target({ goal, vehicle, percent, received }: TargetProps) {
  const { hoursPerDay, daysPerMonth, isSalaryInVehicle, companyCosts } = goal;
  const { costPerKm, vehicleCostPerKm, companyCostPerKm, profitPerKm, pricePerKm } = vehicle;
  if (!costPerKm || !vehicleCostPerKm || !companyCostPerKm || !profitPerKm || !pricePerKm) {
    return (
      <p className="rounded-xl bg-alerta-claro px-4 py-3">
        Para calcular o objetivo por km, falta informar{' '}
        {vehicleCostPerKm === null
          ? 'o consumo e o preço do combustível'
          : 'quantos km roda por dia, em Custos do ano'}
        .{' '}
        <Link href={`/vendas/veiculos/${vehicle.id}`} className={linkClass}>
          Completar {vehicle.name}
        </Link>
      </p>
    );
  }
  const { kilometersPerDay, billsPerKm, perDay, perHour, perMinute } = vehicle;
  const share = shareOfPrice(profitPerKm, pricePerKm);
  const hasSalary = isSalaryInVehicle || companyCosts.salary !== null;
  return (
    <>
      <SummaryList
        items={[
          [
            isSalaryInVehicle
              ? `Custo de ${vehicle.name} por km, já com o seu salário`
              : `Custo de ${vehicle.name} por km`,
            formatUnitCost(vehicleCostPerKm),
          ],
          [
            companyCosts.salary === null
              ? 'Contas da empresa, em cada km'
              : 'Contas da empresa, seu salário e encargos, em cada km',
            formatUnitCost(companyCostPerKm),
          ],
          ['Custo de tudo, por km', formatUnitCost(costPerKm)],
          [`Lucro de ${formatPercent(percent)} sobre o custo`, formatUnitCost(profitPerKm)],
        ]}
      />
      <TotalBox label="Objetivo por km" value={formatReais(pricePerKm)} />
      {perDay && kilometersPerDay && (
        <SummaryList
          items={[
            [`Por dia, rodando ${formatKm(kilometersPerDay)}`, formatReais(perDay)],
            ...(perHour && perMinute && hoursPerDay
              ? ([
                  [`Por hora, em ${formatHours(hoursPerDay)} por dia`, formatReais(perHour)],
                  ['Por minuto', formatReais(perMinute)],
                ] satisfies [string, string][])
              : []),
          ]}
        />
      )}
      {received && <Received received={received} pricePerKm={pricePerKm} billsPerKm={billsPerKm} />}
      {!hasSalary || daysPerMonth === null ? (
        <p className="rounded-xl bg-alerta-claro px-4 py-3">
          O seu salário ainda não está nesta conta. Informe o salário e os dias de trabalho em{' '}
          <Link href="/empresa" className={linkClass}>
            Empresa
          </Link>
          , para ver também o ganho por dia, por hora e por minuto.
        </p>
      ) : (
        !hoursPerDay && (
          <p>Informe quantas horas trabalha por dia para ver o ganho por hora e por minuto.</p>
        )
      )}
      <p className="text-sm">
        O lucro é calculado sobre o custo{share && `: ele é ${formatPercent(share)} do preço`}. O
        objetivo vale para todos os km do painel, também os rodados sem passageiro.
        {billsPerKm &&
          ` Só para pagar todas as contas, sem lucro, são ${formatReais(billsPerKm)} por km.`}
        {goal.vehicles.length > 1 &&
          ' As contas são divididas pelos km de todos os veículos; a meta do dia conta só com o principal.'}
      </p>
    </>
  );
}

/** O que entrou no mês, comparado com as contas e com o objetivo. */
function Received({
  received,
  pricePerKm,
  billsPerKm,
}: Record<'received' | 'pricePerKm', string> & { billsPerKm: string | null }) {
  const parts = toParts(received);
  const [tone, result] =
    parts >= toParts(pricePerKm)
      ? ['bg-sucesso-claro', 'O objetivo foi atingido.']
      : billsPerKm && parts >= toParts(billsPerKm)
        ? ['bg-alerta-claro', 'Paga todas as contas, mas ainda não dá o lucro desejado.']
        : ['bg-alerta-claro', 'Ainda não paga todas as contas do mês.'];
  return (
    <p className={`rounded-xl px-4 py-3 ${tone}`}>
      Neste mês, os turnos fechados renderam <strong>{formatReais(received)} por km</strong>.{' '}
      {result}
    </p>
  );
}
