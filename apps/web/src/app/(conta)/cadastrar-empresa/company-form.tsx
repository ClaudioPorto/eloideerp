'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Field, Form, text } from '../../../components/form';
import { linkClass } from '../../../components/ui';
import { type CompanyLookup, lookUpCompany, registerCompany } from '../../../lib/company-client';
import { SETUP_PATH } from '../../../lib/setup';

/** Primeiro o CNPJ, que preenche o que a consulta pública souber; depois, a pessoa confere. */
export function CompanyForm() {
  const [cnpj, setCnpj] = useState('');
  const [lookup, setLookup] = useState<CompanyLookup>();
  if (lookup) {
    return <Details cnpj={cnpj} lookup={lookup} onChangeCnpj={() => setLookup(undefined)} />;
  }
  return (
    <Form
      submitLabel="Continuar"
      onSuccess={() => {}}
      submit={(data) => {
        const typed = text(data, 'cnpj').trim();
        setCnpj(typed);
        return lookUpCompany(typed, setLookup);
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

interface DetailsProps {
  cnpj: string;
  lookup: CompanyLookup;
  onChangeCnpj: () => void;
}

function Details({ cnpj, lookup, onChangeCnpj }: DetailsProps) {
  const router = useRouter();
  const company = 'company' in lookup ? lookup.company : undefined;
  return (
    <Form
      submitLabel="Cadastrar empresa"
      onSuccess={() => router.replace(SETUP_PATH)}
      submit={(data) =>
        registerCompany({
          cnpj,
          legalName: text(data, 'legalName'),
          tradeName: text(data, 'tradeName'),
          meiSince: text(data, 'meiSince'),
        })
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 rounded-xl bg-primaria-claro px-4 py-1">
        <p className="py-2">
          CNPJ <strong>{cnpj}</strong>
        </p>
        <button type="button" onClick={onChangeCnpj} className={`${linkClass} min-h-11`}>
          Trocar
        </button>
      </div>
      <p role="status">
        {'notice' in lookup
          ? lookup.notice
          : 'Achamos a empresa. Confira e corrija o que precisar.'}
      </p>
      {company?.isMei === false && (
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
