/** O que foi possível ler de uma nota. O que não se leu fica nulo, para a pessoa completar. */
export interface ReadInvoice {
  accessKey: string | null;
  number: string | null;
  series: string | null;
  /** AAAA-MM-DD. */
  issueDate: string | null;
  /** Valores no formato da API: "1234.56". */
  total: string | null;
  supplier: {
    name: string | null;
    /** CPF ou CNPJ, sem pontuação. */
    document: string | null;
    email: string | null;
    /** Só números, com DDD. */
    phone: string | null;
  };
  /** CPF ou CNPJ de quem comprou. */
  recipient: string | null;
  items: ReadItem[];
  /** Vencimentos que a nota traz. Vazio se ela não diz. */
  installments: Installment[];
  /** De onde saiu o dinheiro, se a nota diz. */
  paidWith: 'cash' | 'bank' | 'card' | 'later' | null;
  /** O que a pessoa precisa saber antes de salvar. */
  warnings: string[];
}

export interface ReadItem {
  code: string | null;
  description: string;
  /** Como está na nota: "CX", "UN", "KG". */
  unit: string | null;
  /** Com até quatro casas. */
  quantity: string;
  /** Com o frete, os impostos e o desconto do item. */
  total: string;
  isService: boolean;
  /** A quantidade vezes o preço não deu o total: algum número pode ter sido lido errado. */
  isDoubtful: boolean;
}

export interface Installment {
  dueDate: string;
  amount: string;
}

/** O arquivo não é uma nota que dê para ler. A mensagem vai para a tela. */
export class UnreadableInvoiceError extends Error {}

export const emptyInvoice = (): ReadInvoice => ({
  ...{ accessKey: null, number: null, series: null, issueDate: null, total: null },
  supplier: { name: null, document: null, email: null, phone: null },
  recipient: null,
  items: [],
  installments: [],
  paidWith: null,
  warnings: [],
});
