'use client';

import { useRouter } from 'next/navigation';
import { Field, Form, text } from '../../../components/form';
import { registerCompany } from '../../../lib/company-client';

export function CompanyForm() {
  const router = useRouter();
  return (
    <Form
      submitLabel="Cadastrar empresa"
      onSuccess={() => router.replace('/painel')}
      submit={(data) =>
        registerCompany({
          cnpj: text(data, 'cnpj'),
          legalName: text(data, 'legalName'),
          tradeName: text(data, 'tradeName'),
          meiSince: text(data, 'meiSince'),
        })
      }
    >
      <Field
        label="CNPJ"
        name="cnpj"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={24}
        hint="Pode ter letras. A pontuação é opcional. Por ele, buscamos em uma consulta pública o que a empresa faz, para mostrar só o que ela usa."
      />
      <Field
        label="Nome empresarial"
        name="legalName"
        autoComplete="organization"
        maxLength={150}
        hint="Também chamado de razão social."
      />
      <Field
        label="MEI desde"
        name="meiSince"
        type="date"
        autoComplete="off"
        hint="A data está no seu certificado de MEI (CCMEI)."
      />
      <Field
        label="Nome fantasia (opcional)"
        name="tradeName"
        autoComplete="off"
        maxLength={150}
        required={false}
      />
    </Form>
  );
}
