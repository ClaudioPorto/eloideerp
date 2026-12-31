import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { todayInBrazil } from '../../../../lib/dates';
import { getProducts } from '../../../../lib/session';
import { reachableStep, SETUP_END, SETUP_PATH, stepPath } from '../../../../lib/setup';
import { Finish } from '../finish';
import { GuideFrame, nextPath } from '../guide-frame';
import { requireSetup } from '../require-setup';
import { CompanySetup } from '../setup-store';
import { STEP_TEXTS, StepContent } from '../step-content';

export const metadata: Metadata = { title: 'Primeiros passos' };

export default async function StepPage({ params }: PageProps<'/primeiros-passos/[passo]'>) {
  const { passo } = await params;
  const { company, data, steps } = await requireSetup();
  if (passo === SETUP_END) return <Finish data={data} steps={steps} />;
  const step = reachableStep(steps, passo);
  if (!step) redirect(SETUP_PATH);
  if (step.id !== passo) redirect(stepPath(step.id));

  const products = step.id === 'combustiveis' ? await getProducts(company.id) : [];
  return (
    // Cada etapa começa do zero: o que foi digitado em uma não passa para a outra.
    <GuideFrame key={step.id} steps={steps} current={step} {...STEP_TEXTS[step.id]}>
      <CompanySetup companyId={company.id}>
        <StepContent
          step={step}
          data={data}
          next={nextPath(steps, step)}
          today={todayInBrazil()}
          products={products.filter(({ archived }) => !archived)}
          legalName={company.legalName}
          companyId={company.id}
        />
      </CompanySetup>
    </GuideFrame>
  );
}
