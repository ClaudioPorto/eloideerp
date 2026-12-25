import type { ReactNode } from 'react';
import { formatDate, todayInBrazil } from '../lib/dates';
import { DeletionForm, DownloadButton } from './data-rights-actions';
import { cardClass, linkClass } from './ui';

interface DataRightsProps {
  isOwner: boolean;
  /** Quando a exclusão foi pedida, ou `null` sem pedido aberto. */
  requestedAt: string | null;
}

/** Fontes e dúvidas em aberto: docs/dados-pessoais.md. */
const LEGAL = [
  {
    text: 'Os documentos que comprovam os impostos da empresa. A lei pede que você os guarde enquanto o governo ainda puder cobrar. Por isso, baixe a cópia antes de pedir a exclusão.',
    source: 'Lei Complementar 123/2006, art. 26',
    url: 'https://www.planalto.gov.br/ccivil_03/leis/LCP/Lcp123.htm',
  },
  {
    text: 'Os registros de quem acessou o sistema. A lei manda empresas que oferecem serviços na internet guardarem esses registros por seis meses.',
    source: 'Marco Civil da Internet, art. 15',
    url: 'https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm',
  },
  {
    text: 'O que for preciso para cumprir outra obrigação da lei. O resto deve ser apagado.',
    source: 'Lei Geral de Proteção de Dados, art. 16',
    url: 'https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm',
  },
];

/** Cópia dos dados, pedido de exclusão e o que a lei manda guardar. */
export function DataRights({ isOwner, requestedAt }: DataRightsProps) {
  return (
    <>
      <Block id="copia" title="Baixar uma cópia">
        <p>
          O arquivo traz seu nome, e-mail e acessos recentes
          {isOwner && ', além de tudo o que foi cadastrado na sua empresa, inclusive o financeiro'}.
          Sua senha não vai junto.
        </p>
        <p>
          O formato é JSON, feito para ser lido por outros sistemas. Guarde em um lugar seguro: ele
          tem informações pessoais.
        </p>
        <DownloadButton />
      </Block>

      <Block id="exclusao" title="Pedir a exclusão">
        {isOwner ? (
          <>
            {requestedAt ? (
              <p role="status">
                <strong>Pedido feito em {formatDate(todayInBrazil(new Date(requestedAt)))}.</strong>{' '}
                Nada foi apagado ainda, e você pode desistir.
              </p>
            ) : (
              <p>
                O pedido vale para a sua conta e para tudo o que foi cadastrado na empresa. Nada é
                apagado na hora: antes, a equipe do EloideERP confere o que a lei manda guardar. Até
                lá, você pode desistir.
              </p>
            )}
            <DeletionForm requested={requestedAt !== null} />
          </>
        ) : (
          <p>Por enquanto, só quem cadastrou uma empresa pode fazer este pedido por aqui.</p>
        )}
      </Block>

      <Block id="guarda" title="O que pode precisar ser guardado">
        <ul className="flex list-outside list-disc flex-col gap-3 pl-5">
          {LEGAL.map(({ text, source, url }) => (
            <li key={url}>
              {text}{' '}
              <a href={url} className={linkClass}>
                {source}
              </a>
            </li>
          ))}
        </ul>
        <p>Os prazos de guarda do EloideERP ainda passam por revisão jurídica.</p>
      </Block>
    </>
  );
}

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`${cardClass} flex flex-col gap-3`}>
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}
