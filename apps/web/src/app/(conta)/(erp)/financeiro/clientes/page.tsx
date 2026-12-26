import { Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { PageHeader } from '../../../../../components/page-header';
import { cardClass, linkClass } from '../../../../../components/ui';
import { formatDocument, formatPhone } from '../../../../../lib/document';
import { formatReais } from '../../../../../lib/money';
import { openAmounts } from '../../../../../lib/open-amounts';
import { type Company, getContacts, getTitles } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { AddContact, ContactActions } from './contact-forms';

export const metadata: Metadata = { title: 'Clientes e fornecedores' };

export default async function ContactsPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={Users}
        title="Clientes e fornecedores"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      />
      <Area capability="FINANCIAL">
        {(company) => <Contacts key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Contacts({ company }: { company: Company }) {
  const [contacts, open] = await Promise.all([getContacts(company.id), getTitles(company.id)]);
  const amounts = openAmounts(open?.titles ?? []);
  return (
    <>
      <p>
        Uma lista só: a mesma pessoa pode comprar de você e vender para você. Escolha o nome ao
        registrar um valor a pagar ou a receber.
      </p>
      <AddContact companyId={company.id} />
      {contacts.length > 0 ? (
        <ul className="grid gap-4 md:grid-cols-2">
          {contacts.map((contact) => {
            const { id, name, document, email, phone, minOrder, freight, archived } = contact;
            const amount = amounts.get(id);
            return (
              <li
                key={id}
                className={`${cardClass} flex flex-col gap-1 wrap-anywhere ${archived ? 'border-dashed' : ''}`}
              >
                <h2 className="text-lg font-semibold">
                  {name}
                  {archived && <span className="font-normal"> (arquivado)</span>}
                </h2>
                {document && (
                  <p>
                    {document.length === 11 ? 'CPF' : 'CNPJ'} {formatDocument(document)}
                  </p>
                )}
                {phone && <p>{formatPhone(phone)}</p>}
                {email && <p>{email}</p>}
                {minOrder && <p>Pedido mínimo: {formatReais(minOrder)}</p>}
                {freight && <p>Frete: {formatReais(freight)}</p>}
                {amount ? (
                  <>
                    {Number(amount.receivable) > 0 && (
                      <p className="font-medium">Falta receber: {formatReais(amount.receivable)}</p>
                    )}
                    {Number(amount.payable) > 0 && (
                      <p className="font-medium">Falta pagar: {formatReais(amount.payable)}</p>
                    )}
                    <Link
                      href={`/financeiro/titulos?cadastro=${id}`}
                      aria-label={`Ver em aberto de ${name}`}
                      className={`${linkClass} flex min-h-11 items-center self-start`}
                    >
                      Ver em aberto
                    </Link>
                  </>
                ) : (
                  <p>Nada em aberto</p>
                )}
                <ContactActions companyId={company.id} contact={contact} />
              </li>
            );
          })}
        </ul>
      ) : (
        <p>Ninguém cadastrado ainda. Só o nome é obrigatório.</p>
      )}
    </>
  );
}
