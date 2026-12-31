'use client';

import { useState } from 'react';
import { Field, Form, text } from '../../../components/form';
import { linkClass } from '../../../components/ui';
import { type CompanyLookup, lookUpCompany, type NewCompany } from '../../../lib/company-client';
import { todayInBrazil } from '../../../lib/dates';
import type { Activity } from '../../../lib/session';

interface CompanyFormProps {
  /** O que a pessoa já preencheu. */
  company: NewCompany | null;
  /** `activities`: as da consulta pública. Falta se não houve uma consulta nova. */
  onReady: (company: NewCompany, activities?: Activity[]) => void;
}

/** O MEI passou a existir nesta data. */
const FIRST_MEI_DAY = '2009-07-01';

/** Primeiro o CNPJ, que preenche o que a consulta pública souber; depois, a pessoa confere. */
export function CompanyForm({ company, onReady }: CompanyFormProps) {
  const [cnpj, setCnpj] = useState(company?.cnpj ?? '');
  const [lookup, setLookup] = useState<CompanyLookup>();
  const [isChanging, setChanging] = useState(!company);
  if (!isChanging) {
    return (
      <Details
        cnpj={cnpj}
        {...(company && { company })}
        {...(lookup && { lookup })}
        onChangeCnpj={() => setChanging(true)}
        onReady={onReady}
      />
    );
  }
  return (
    <Form
      submitLabel="Continuar"
      onSuccess={() => {}}
      submit={(data) => {
        const typed = text(data, 'cnpj').trim();
        setCnpj(typed);
        return lookUpCompany(typed, (answer) => {
          setLookup(answer);
          setChanging(false);
        });
      }}
    >
      <Field
        label="CNPJ"
        name="cnpj"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={24}
        defaultValue={cnpj}
        hint="Pode ter letras. A pontuação é opcional. Com ele, buscamos em uma consulta pública o nome da empresa e o que ela faz."
      />
    </Form>
  );
}

interface DetailsProps extends Pick<CompanyFormProps, 'onReady'> {
  cnpj: string;
  company?: NewCompany;
  lookup?: CompanyLookup;
  onChangeCnpj: () => void;
}

function Details({ cnpj, company: typed, lookup, onChangeCnpj, onReady }: DetailsProps) {
  const found = lookup && 'company' in lookup ? lookup.company : undefined;
  // Uma consulta nova vale mais do que o que estava preenchido.
  const company = lookup ? found : typed;
  return (
    <Form
      submitLabel="Continuar"
      onSuccess={() => {}}
      submit={async (data) => {
        const [legalName, tradeName, meiSince] = ['legalName', 'tradeName', 'meiSince'].map(
          (name) => text(data, name).trim(),
        ) as [string, string, string];
        if (!legalName) return { ok: false, message: 'Informe o nome empresarial.' };
        if (meiSince < FIRST_MEI_DAY || meiSince > todayInBrazil()) {
          const message = 'Informe desde quando é MEI: uma data entre 01/07/2009 e hoje.';
          return { ok: false, message };
        }
        onReady({ cnpj, legalName, tradeName, meiSince }, found?.activities);
        return { ok: true };
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 rounded-xl bg-primaria-claro px-4 py-1">
        <p className="py-2">
          CNPJ <strong>{cnpj}</strong>
        </p>
        <button type="button" onClick={onChangeCnpj} className={`${linkClass} min-h-11`}>
          Trocar
        </button>
      </div>
      {lookup && (
        <p role="status">
          {'notice' in lookup
            ? lookup.notice
            : 'Achamos a empresa. Confira e corrija o que precisar.'}
        </p>
      )}
      {found?.isMei === false && (
        <p className="rounded-xl bg-alerta-claro px-4 py-3 text-alerta">
          Na consulta pública, esta empresa não aparece como MEI, e o EloideERP atende só MEI. A
          consulta pode estar atrasada: confira antes de continuar.
        </p>
      )}
      <Field
        label="Nome empresarial"
        name="legalName"
        autoComplete="organization"
        maxLength={150}
        defaultValue={company?.legalName ?? ''}
        hint="Também chamado de razão social."
      />
      <Field
        label="MEI desde"
        name="meiSince"
        type="date"
        autoComplete="off"
        defaultValue={company?.meiSince ?? ''}
        hint="A data está no seu certificado de MEI (CCMEI)."
      />
      <Field
        label="Nome fantasia (opcional)"
        name="tradeName"
        autoComplete="off"
        maxLength={150}
        required={false}
        defaultValue={company?.tradeName ?? ''}
      />
    </Form>
  );
}
