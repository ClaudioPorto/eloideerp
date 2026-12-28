'use client';

import { Boxes, Plus, ReceiptText, TriangleAlert, Truck, Wallet } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type ReactNode, useRef, useState } from 'react';
import { Checkbox } from '../../../../../../components/checkbox';
import { Field, Form, SelectField, text } from '../../../../../../components/form';
import { cardClass, cardTitleClass, secondaryButtonClass } from '../../../../../../components/ui';
import type { ActionResult } from '../../../../../../lib/api-client';
import { formatDate, todayInBrazil } from '../../../../../../lib/dates';
import { formatDocument, formatPhone } from '../../../../../../lib/document';
import type { ReadInvoice } from '../../../../../../lib/invoice-reader/types';
import { formatReais, parseReais } from '../../../../../../lib/money';
import {
  type DraftItem,
  draftItems,
  emptyItem,
  findSupplier,
  sumItems,
} from '../../../../../../lib/purchase-invoices';
import { typedAmount } from '../../../../../../lib/quote';
import { importInvoice, type InvoiceData } from '../../../../../../lib/sales-client';
import type { PurchaseInvoice } from '../../../../../../lib/session';
import { useRequestId } from '../../../../../../lib/use-request-id';
import { byId } from '../../options';
import { type ImportOptions, RestartButton } from './import-invoice';
import { ItemFields, readItem } from './item-fields';
import { InvoicePayment, readInvoicePayment } from './invoice-payment';

const MAX_ITEMS = 200;
const NEW = 'new';

interface ReviewFormProps extends ImportOptions {
  source: PurchaseInvoice['source'];
  read: ReadInvoice;
  onRestart: () => void;
}

const invalid = (message: string): ActionResult => ({ ok: false, message });

/** Tudo o que foi lido, para a pessoa conferir e completar antes de salvar. */
export function ReviewForm({
  companyId,
  contacts,
  products,
  orders,
  invoices,
  accounts,
  cards,
  categories,
  today,
  source,
  read,
  onRestart,
}: ReviewFormProps) {
  const router = useRouter();
  const withRequestId = useRequestId();
  const [supplierId, setSupplierId] = useState(
    () => findSupplier(contacts, read.supplier)?.id ?? NEW,
  );
  const [total, setTotal] = useState(read.total ? typedAmount(read.total) : '');
  const [issueDate, setIssueDate] = useState(read.issueDate ?? (source === 'MANUAL' ? today : ''));
  const [items, setItems] = useState<DraftItem[]>(() => {
    const known = { products, invoices, supplierId };
    return read.items.length > 0 ? draftItems(read.items, known) : [emptyItem(0)];
  });
  const nextKey = useRef(items.length);
  const [pays, setPays] = useState(true);

  const amount = parseReais(total);
  const sum = sumItems(items);
  const supplier = contacts.find(({ id }) => id === supplierId);
  const openOrders = orders.filter((order) => order.supplier?.id === supplierId);

  async function submit(data: FormData): Promise<ActionResult> {
    if (amount === null || amount.startsWith('-')) {
      return invalid('Informe o total da nota em reais, como 1.234,56.');
    }
    const lines: InvoiceData['items'] = [];
    for (const [index, item] of items.entries()) {
      const line = readItem(item, products);
      if (typeof line === 'string') return invalid(`Item ${index + 1}: ${line}`);
      lines.push(line);
    }
    const document = text(data, 'document').trim() || null;
    return withRequestId(async (id) => {
      const result = await importInvoice(companyId, {
        ...{ id, source, issueDate, total: amount, items: lines },
        accessKey: read.accessKey,
        number: text(data, 'number').trim() || null,
        series: read.series,
        supplier: supplier
          ? // Completa o cadastro que ainda está sem o documento.
            { id: supplier.id, document: supplier.document ? null : read.supplier.document }
          : {
              name: text(data, 'supplierName'),
              document,
              email: text(data, 'email').trim() || null,
              phone: text(data, 'phone').trim() || null,
            },
        purchaseOrderId: text(data, 'purchaseOrderId') || null,
        expense: pays ? { id, amount, ...readInvoicePayment(data, issueDate) } : null,
      });
      if (result.ok) router.push(`/financeiro/notas/${id}`);
      return result;
    });
  }

  return (
    <Form
      submitLabel="Importar nota"
      submit={submit}
      onSuccess={() => router.refresh()}
      summary={
        <Summary items={items} total={amount} sum={sum} isNewSupplier={!supplier} pays={pays} />
      }
    >
      <RestartButton onClick={onRestart} />
      {read.warnings.map((warning) => (
        <Warning key={warning}>{warning}</Warning>
      ))}
      {source === 'PHOTO' && (
        <Warning>A leitura de foto pode trocar letras e números. Compare com a nota.</Warning>
      )}
      {source !== 'MANUAL' && read.items.length === 0 && (
        <Warning>Não deu para ler os itens desta nota. Preencha-os abaixo.</Warning>
      )}

      <Section icon={Truck} title="Fornecedor">
        <SelectField
          label="Quem vendeu"
          name="contactId"
          options={{ [NEW]: 'Cadastrar um novo', ...byId(contacts) }}
          value={supplierId}
          onChange={({ target }) => setSupplierId(target.value)}
        />
        {!supplier && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Nome do fornecedor"
              name="supplierName"
              autoComplete="off"
              maxLength={120}
              defaultValue={read.supplier.name ?? ''}
            />
            <Field
              label="CNPJ ou CPF, se tiver"
              name="document"
              autoComplete="off"
              required={false}
              maxLength={18}
              defaultValue={read.supplier.document ? formatDocument(read.supplier.document) : ''}
            />
            <Field
              label="Telefone, se tiver"
              name="phone"
              type="tel"
              autoComplete="off"
              required={false}
              maxLength={20}
              defaultValue={read.supplier.phone ? formatPhone(read.supplier.phone) : ''}
            />
            <Field
              label="E-mail, se tiver"
              name="email"
              type="email"
              autoComplete="off"
              required={false}
              maxLength={254}
              defaultValue={read.supplier.email ?? ''}
            />
          </div>
        )}
        {openOrders.length > 0 && (
          <SelectField
            label="Esta nota é de um pedido de compra?"
            name="purchaseOrderId"
            required={false}
            options={{
              '': 'Não',
              ...Object.fromEntries(
                openOrders.map(({ id, number, createdAt }) => [
                  id,
                  `Pedido ${number}, de ${formatDate(todayInBrazil(new Date(createdAt)))}`,
                ]),
              ),
            }}
            hint="Se for, o pedido passa a constar como entregue."
          />
        )}
      </Section>

      <Section icon={ReceiptText} title="Dados da nota">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            label="Número, se tiver"
            name="number"
            autoComplete="off"
            required={false}
            maxLength={20}
            defaultValue={read.number ?? ''}
          />
          <Field
            label="Data da emissão"
            name="issueDate"
            type="date"
            autoComplete="off"
            max={today}
            value={issueDate}
            onChange={({ target }) => setIssueDate(target.value)}
          />
          <Field
            label="Total da nota (R$)"
            name="total"
            inputMode="decimal"
            autoComplete="off"
            maxLength={24}
            value={total}
            onChange={({ target }) => setTotal(target.value)}
          />
        </div>
      </Section>

      <Section icon={Boxes} title="Produtos e serviços">
        <p>
          O que é novo entra no seu cadastro. Se um item já existe com outro nome, escolha-o na
          lista: na próxima nota deste fornecedor, ele já vem escolhido.
        </p>
        {items.map((item, index) => (
          <ItemFields
            key={item.key}
            position={index + 1}
            item={item}
            products={products}
            supplierId={supplier?.id}
            startsOpen={source !== 'XML'}
            onChange={(change) =>
              setItems((items) =>
                items.map((other) => (other.key === item.key ? { ...other, ...change } : other)),
              )
            }
            onRemove={
              items.length > 1
                ? () => setItems(items.filter(({ key }) => key !== item.key))
                : undefined
            }
          />
        ))}
        {source !== 'XML' && items.length < MAX_ITEMS && (
          <button
            type="button"
            onClick={() => setItems([...items, emptyItem(nextKey.current++)])}
            className={`${secondaryButtonClass} self-start`}
          >
            <Plus aria-hidden="true" className="size-5" />
            Mais um item
          </button>
        )}
      </Section>

      <Section icon={Wallet} title="Pagamento">
        <Checkbox checked={pays} onChange={setPays}>
          Registrar a despesa no Financeiro
        </Checkbox>
        {pays ? (
          <InvoicePayment
            companyId={companyId}
            accounts={accounts}
            cards={cards}
            categories={categories}
            today={today}
            issueDate={issueDate || today}
            total={amount}
            read={read}
          />
        ) : (
          <p>Use assim só se esta compra já foi lançada.</p>
        )}
      </Section>
    </Form>
  );
}

const Warning = ({ children }: { children: ReactNode }) => (
  <p className="flex items-start gap-2 rounded-xl bg-alerta-claro px-4 py-3 font-medium">
    <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-alerta" />
    <span className="min-w-0 wrap-anywhere">{children}</span>
  </p>
);

interface SectionProps {
  icon: typeof Truck;
  title: string;
  children: ReactNode;
}

const Section = ({ icon: Icon, title, children }: SectionProps) => (
  <fieldset className={`${cardClass} min-w-0`}>
    {/* `float` põe o título dentro do cartão, e não sobre a borda. */}
    <legend className={`${cardTitleClass} float-left mb-4 flex w-full items-center gap-2`}>
      <Icon aria-hidden="true" className="size-5 text-acao" />
      {title}
    </legend>
    <div className="clear-both flex min-w-0 flex-col gap-4">{children}</div>
  </fieldset>
);

const count = (quantity: number, one: string, many: string) =>
  `${quantity} ${quantity === 1 ? one : many}`;

interface SummaryProps {
  items: DraftItem[];
  /** Total da nota e soma dos itens. `null` enquanto não dá para entender. */
  total: string | null;
  sum: string | null;
  isNewSupplier: boolean;
  pays: boolean;
}

function Summary({ items, total, sum, isNewSupplier, pays }: SummaryProps) {
  const isNew = items.filter(({ choice }) => choice === NEW);
  const services = isNew.filter(({ kind }) => kind === 'SERVICE').length;
  const created = [
    isNewSupplier && 'o fornecedor',
    isNew.length > services && count(isNew.length - services, 'produto', 'produtos'),
    services > 0 && count(services, 'serviço', 'serviços'),
  ].filter((text) => text !== false);
  return (
    <>
      <h2 className={cardTitleClass}>Resumo da nota</h2>
      <dl className="flex flex-col gap-2">
        <Line label="Itens">{items.length}</Line>
        <Line label="Soma dos itens">{sum ? formatReais(sum) : 'Falta um valor'}</Line>
        <div className="flex items-baseline justify-between gap-4 border-t border-areia pt-2 text-lg font-semibold">
          <dt>Total da nota</dt>
          <dd>{total ? formatReais(total) : '—'}</dd>
        </div>
      </dl>
      {sum && total && sum !== total && (
        <p className="rounded-xl bg-alerta-claro px-4 py-2 text-sm">
          A soma dos itens é diferente do total. Pode ser um desconto ou o frete, ou um valor lido
          errado. O Financeiro usa o total.
        </p>
      )}
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        {created.length > 0 && <li>Cadastra {new Intl.ListFormat('pt-BR').format(created)}.</li>}
        <li>Soma no estoque os produtos que você controla.</li>
        <li>
          {pays ? 'Registra a despesa no Financeiro.' : 'Não registra a despesa no Financeiro.'}
        </li>
      </ul>
    </>
  );
}

const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4">
    <dt>{label}</dt>
    <dd className="font-medium">{children}</dd>
  </div>
);
