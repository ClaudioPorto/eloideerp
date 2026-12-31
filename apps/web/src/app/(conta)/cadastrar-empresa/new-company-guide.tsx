'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { linkClass, primaryButtonClass } from '../../../components/ui';
import type { ActionResult } from '../../../lib/api-client';
import { findSalaryCharges } from '../../../lib/company-client';
import { formatCnpj } from '../../../lib/document';
import { remember, useRemembered } from '../../../lib/device-memory';
import type { SalaryCharges } from '../../../lib/session';
import {
  mainVehicle,
  missingSteps,
  NEW_COMPANY_PATH,
  type PathOf,
  reachableStep,
  resumeAt,
  SETUP_END,
  setupSteps,
  stepPath,
} from '../../../lib/setup';
import {
  parseDraft,
  saveDraft,
  type SaveResult,
  type SetupDraft,
  setupOfDraft,
} from '../../../lib/setup-draft';
import { CostSoFar } from '../primeiros-passos/cost-so-far';
import { GoalSection, StepStatusList } from '../primeiros-passos/finish';
import { GuideFrame, nextPath } from '../primeiros-passos/guide-frame';
import { companyStore, type SetupStore, SetupStoreProvider } from '../primeiros-passos/setup-store';
import { STEP_TEXTS, StepContent } from '../primeiros-passos/step-content';
import { CompanyForm } from './company-form';
import { StepLink, useGoToStep } from '../primeiros-passos/step-link';

interface NewCompanyGuideProps {
  owner: string;
  hasCompany: boolean;
  today: string;
}

const pathOf: PathOf = (id) => `${NEW_COMPANY_PATH}?etapa=${id}`;

const OK: ActionResult = { ok: true };

const isSame = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0;

/** Junta um item, ou recusa se já há um com o mesmo nome. */
const withoutRepeat = (names: string[], name: string, add: () => void): ActionResult => {
  if (names.some((other) => isSame(other, name))) {
    return { ok: false, message: 'já está na lista. Use outro nome.' };
  }
  add();
  return OK;
};

/** Cadastro de uma empresa nova: a pessoa preenche tudo, confere, e só então salva. */
export function NewCompanyGuide({ owner, hasCompany, today }: NewCompanyGuideProps) {
  const router = useRouter();
  const goToStep = useGoToStep();
  const wanted = useSearchParams().get('etapa');
  const stored = useRemembered('cadastro');
  const draft = useMemo(() => parseDraft(stored, owner), [stored, owner]);
  const [isDone, setDone] = useState(false);

  // Quem já tem empresa só fica aqui se o salvamento parou no meio.
  const isElsewhere = hasCompany && !draft.companyId && !isDone;
  useEffect(() => {
    if (isElsewhere) router.replace('/painel');
  }, [isElsewhere, router]);

  const keep = (next: SetupDraft) => remember('cadastro', JSON.stringify(next));
  if (isElsewhere || isDone) {
    return (
      <p role="status" className="p-6 text-center">
        {isDone ? 'Tudo salvo. Abrindo o sistema…' : 'Abrindo o sistema…'}
      </p>
    );
  }

  const data = setupOfDraft(draft);
  const steps = setupSteps(data);
  const step = wanted === SETUP_END ? null : reachableStep(steps, wanted ?? resumeAt(steps));
  const frame = { steps, pathOf, aside: <DraftNote draft={draft} /> };
  if (!step && steps.every(({ id, done }) => done || (id !== 'empresa' && id !== 'ramo'))) {
    return (
      <Review
        {...{ draft, data, keep, frame }}
        onSaved={() => {
          setDone(true);
          remember('cadastro', null);
          router.replace(stepPath(SETUP_END));
        }}
      />
    );
  }
  const current = step ?? steps.find(({ done }) => !done)!;
  const next = nextPath(steps, current, pathOf);
  return (
    <GuideFrame key={current.id} {...frame} current={current} {...STEP_TEXTS[current.id]}>
      <SetupStoreProvider value={draftStore(draft, keep)}>
        <StepContent
          step={current}
          data={data}
          next={next}
          today={today}
          products={[]}
          legalName={draft.company?.legalName ?? ''}
          changes={{
            setActivities: (activities) => keep({ ...draft, activities }),
            ...(!draft.companyId && { remove: (id) => keep(without(draft, id)) }),
          }}
          companyForm={
            draft.companyId ? (
              <>
                <p>
                  <strong>{draft.company!.legalName}</strong> já foi salva. Falta salvar o resto.
                </p>
                <StepLink href={next} className={primaryButtonClass}>
                  Continuar
                </StepLink>
              </>
            ) : (
              <CompanyForm
                company={draft.company}
                onReady={(company, activities) => {
                  keep({ ...draft, company, activities: activities ?? draft.activities });
                  goToStep(next);
                }}
              />
            )
          }
        />
      </SetupStoreProvider>
    </GuideFrame>
  );
}

/** Tira um item. As contas do mês que usavam uma categoria retirada saem com ela. */
function without(draft: SetupDraft, removed: string): SetupDraft {
  const rest = <Item extends { id: string }>(items: Item[]) =>
    items.filter(({ id }) => id !== removed);
  return {
    ...draft,
    parts: rest(draft.parts),
    accounts: rest(draft.accounts),
    cards: rest(draft.cards),
    categories: rest(draft.categories),
    bills: rest(draft.bills).filter(({ categoryId }) => categoryId !== removed),
  };
}

/** Guarda cada etapa no rascunho. Várias linhas da mesma etapa se somam. */
function draftStore(initial: SetupDraft, keep: (draft: SetupDraft) => void): SetupStore {
  let draft = initial;
  const update = (change: Partial<SetupDraft>): ActionResult => {
    draft = { ...draft, ...change };
    keep(draft);
    return OK;
  };
  const names = (items: { name: string }[]) => items.map(({ name }) => name);
  return {
    submitLabel: 'Continuar',
    refresh: () => {},
    canChangeOdometer: !draft.vehicle || !draft.saved.includes(draft.vehicle.id),
    setPay: async (pay) => {
      let charges: SalaryCharges | undefined;
      const found = await findSalaryCharges(pay.monthlyIncome, (answer) => (charges = answer));
      return found.ok ? update({ pay: { ...pay, charges: charges! } }) : found;
    },
    createVehicle: async (vehicle) => update({ vehicle }),
    changeVehicle: async (_id, change) =>
      update(
        'fixedCosts' in change
          ? { costs: change.fixedCosts }
          : { vehicle: { ...draft.vehicle!, ...change } },
      ),
    addPart: async (_vehicleId, part) =>
      withoutRepeat(names(draft.parts), part.name, () => update({ parts: [...draft.parts, part] })),
    createAccount: async (account) =>
      withoutRepeat(names(draft.accounts), account.name, () =>
        update({ accounts: [...draft.accounts, account] }),
      ),
    createCard: async (card) =>
      withoutRepeat(names(draft.cards), card.name, () => update({ cards: [...draft.cards, card] })),
    createCategory: async (category) =>
      withoutRepeat(
        names(draft.categories.filter(({ kind }) => kind === category.kind)),
        category.name,
        () => update({ categories: [...draft.categories, { ...category, use: null }] }),
      ),
    classifyCategory: async (id, use) =>
      update({
        categories: draft.categories.map((item) => (item.id === id ? { ...item, use } : item)),
      }),
    createRecurring: async (bill) => update({ bills: [...draft.bills, bill] }),
  };
}

function DraftNote({ draft }: { draft: SetupDraft }) {
  const [isAsking, setAsking] = useState(false);
  if (!draft.company || draft.companyId) {
    return (
      <Link href="/meus-dados" className={`${linkClass} py-2 text-right`}>
        Baixar meus dados
      </Link>
    );
  }
  if (!isAsking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={`${linkClass} min-h-11`}>
        Começar de novo
      </button>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-4">
      <button
        type="button"
        onClick={() => {
          remember('cadastro', null);
          setAsking(false);
        }}
        className={`${linkClass} min-h-11`}
      >
        Apagar o que preenchi
      </button>
      <button type="button" onClick={() => setAsking(false)} className={`${linkClass} min-h-11`}>
        Voltar
      </button>
    </div>
  );
}

interface ReviewProps {
  draft: SetupDraft;
  data: ReturnType<typeof setupOfDraft>;
  keep: (draft: SetupDraft) => void;
  frame: Pick<Parameters<typeof GuideFrame>[0], 'steps' | 'pathOf' | 'aside'>;
  onSaved: () => void;
}

/** A última etapa: mostra o resultado de tudo e só então salva. */
function Review({ draft, data, keep, frame, onSaved }: ReviewProps) {
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const [failure, setFailure] = useState<Extract<SaveResult, { ok: false }>>();
  const { steps } = frame;
  const missing = missingSteps(steps).some(({ need }) => need === 'required');
  const vehicle = mainVehicle(data.vehicles);
  const hasVehicle = steps.some(({ id }) => id === 'veiculo');

  async function save() {
    setFailure(undefined);
    const result = await saveDraft(draft, {
      apiOf: companyStore,
      keep,
      onProgress: (done, total) => setProgress({ done, total }),
    });
    setProgress(undefined);
    if (result.ok) onSaved();
    else setFailure(result);
  }

  return (
    <GuideFrame
      {...frame}
      title="Confira e salve"
      intro={
        draft.companyId
          ? 'Uma parte já foi salva. Falta o resto.'
          : 'Nada foi salvo ainda. Toque em uma etapa para corrigir e, quando estiver tudo certo, salve.'
      }
    >
      <p>
        <strong>{draft.company!.legalName}</strong>, CNPJ {formatCnpj(draft.company!.cnpj)}
      </p>
      {hasVehicle && vehicle && <CostSoFar vehicle={vehicle} />}
      {data.goal && <GoalSection goal={data.goal} />}
      <StepStatusList steps={steps} pathOf={pathOf} />
      {missing && (
        <p className="rounded-xl bg-alerta-claro px-4 py-3">
          Dá para salvar assim e completar o que falta depois, mas o sistema só fica pronto para
          usar com tudo o que está marcado.
        </p>
      )}
      {failure && (
        <div role="alert" className="flex flex-col items-start gap-1 font-medium text-acao">
          <p>{failure.message}</p>
          <StepLink href={pathOf(failure.step)} className={`${linkClass} py-2`}>
            Corrigir em {steps.find(({ id }) => id === failure.step)?.title}
          </StepLink>
        </div>
      )}
      <button
        type="button"
        disabled={progress !== undefined}
        onClick={() => void save()}
        className={primaryButtonClass}
      >
        {progress ? 'Salvando…' : 'Salvar e começar a usar'}
      </button>
      <p role="status" className="text-sm empty:hidden">
        {progress &&
          `Salvando ${Math.min(progress.done + 1, progress.total)} de ${progress.total}.`}
      </p>
    </GuideFrame>
  );
}
