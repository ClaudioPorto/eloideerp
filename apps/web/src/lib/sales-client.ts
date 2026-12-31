import { apiErrorMessage, callApi, jsonPatch, jsonPost, jsonPut } from './api-client';
import type { PayData } from './salary';
import type {
  Agreement,
  Appointment,
  Fuel,
  Product,
  PurchaseInvoice,
  RatePlan,
  ReserveKind,
  Vehicle,
  VehicleFuel,
  VehiclePart,
  YearlyCosts,
} from './session';

const quotes = (companyId: string) => `companies/${companyId}/quotes`;

export interface QuoteData {
  contactId: string;
  issueDate: string;
  validUntil: string | null;
  discount: string;
  notes: string;
  /** Das viagens. `null` se a pessoa não quis escolher. */
  vehicleId: string | null;
  items: { description: string; productId: string | null; quantity: string; unitPrice: string }[];
}

export const createQuote = (companyId: string, data: QuoteData & { id: string }) =>
  callApi(quotes(companyId), jsonPost(data), apiErrorMessage);

export const changeQuote = (companyId: string, id: string, data: QuoteData) =>
  callApi(`${quotes(companyId)}/${id}`, jsonPut(data), apiErrorMessage);

/** Registra a venda no Financeiro. `id` é o do lançamento ou do valor a receber. */
export const approveQuote = (
  companyId: string,
  quoteId: string,
  sale: {
    id: string;
    categoryId: string;
    saleDate: string;
    payment:
      { when: 'NOW'; accountId: string } | { when: 'LATER'; dueDate: string; installments: number };
  },
) => callApi(`${quotes(companyId)}/${quoteId}/approval`, jsonPost(sale), apiErrorMessage);

export const declineQuote = (companyId: string, id: string) =>
  callApi(`${quotes(companyId)}/${id}/refusal`, jsonPost({}), apiErrorMessage);

export const reopenQuote = (companyId: string, id: string) =>
  callApi(`${quotes(companyId)}/${id}/reopening`, jsonPost({}), apiErrorMessage);

export type ProductData = Pick<
  Product,
  | 'kind'
  | 'forSale'
  | 'name'
  | 'price'
  | 'cost'
  | 'profitPercent'
  | 'tracksStock'
  | 'unit'
  | 'content'
  | 'literWeight'
  | 'minStock'
> & {
  /** Sem ele, o fornecedor continua como está. */
  supplierId?: string | null;
};

export const createProduct = (companyId: string, data: ProductData & { id: string }) =>
  callApi(`companies/${companyId}/products`, jsonPost(data), apiErrorMessage);

export const changeProduct = (
  companyId: string,
  id: string,
  change: Partial<ProductData> | Pick<Product, 'archived'>,
) => callApi(`companies/${companyId}/products/${id}`, jsonPatch(change), apiErrorMessage);

const product = (companyId: string, id: string) => `companies/${companyId}/products/${id}`;

export const saveRecipe = (companyId: string, id: string, recipe: NonNullable<Product['recipe']>) =>
  callApi(`${product(companyId, id)}/recipe`, jsonPut(recipe), apiErrorMessage);

export const removeRecipe = (companyId: string, id: string) =>
  callApi(`${product(companyId, id)}/recipe`, { method: 'DELETE' }, apiErrorMessage);

export type SupplierTerms = Omit<Product['suppliers'][number], 'id' | 'name'>;

/** Grava como o fornecedor vende o produto. O primeiro vira o principal. */
export const saveSupplier = (
  companyId: string,
  id: string,
  contactId: string,
  terms: SupplierTerms,
) => callApi(`${product(companyId, id)}/suppliers/${contactId}`, jsonPut(terms), apiErrorMessage);

export const removeSupplier = (companyId: string, id: string, contactId: string) =>
  callApi(
    `${product(companyId, id)}/suppliers/${contactId}`,
    { method: 'DELETE' },
    apiErrorMessage,
  );

export const moveStock = (
  companyId: string,
  productId: string,
  movement: { id: string; kind: 'ENTRY' | 'LOSS' | 'COUNT'; quantity: string; note: string | null },
) =>
  callApi(`${product(companyId, productId)}/stock-movements`, jsonPost(movement), apiErrorMessage);

export const produce = (
  companyId: string,
  productId: string,
  production: { id: string; quantity: string },
) => callApi(`${product(companyId, productId)}/productions`, jsonPost(production), apiErrorMessage);

export const undoProduction = (companyId: string, productId: string, productionId: string) =>
  callApi(
    `${product(companyId, productId)}/productions/${productionId}/reversal`,
    jsonPost({}),
    apiErrorMessage,
  );

const orders = (companyId: string) => `companies/${companyId}/purchase-orders`;

interface OrderItem {
  productId: string;
  quantity: string;
}

export const createPurchaseOrder = (
  companyId: string,
  data: {
    id: string;
    contactId: string | null;
    notes: string;
    freight: string | null;
    items: (OrderItem & Pick<SupplierTerms, 'package' | 'price'>)[];
  },
) => callApi(orders(companyId), jsonPost(data), apiErrorMessage);

/** Despesa de uma compra que chegou. `id` é o do lançamento ou do valor a pagar. */
export interface PurchaseExpense {
  id: string;
  categoryId: string;
  amount: string;
  purchaseDate: string;
  payment:
    | { when: 'NOW'; accountId: string }
    | { when: 'LATER'; dueDate: string; installments: number; cardId: string | null };
}

/** Soma no estoque o que chegou e, com `expense`, registra a despesa no Financeiro. */
export const receivePurchaseOrder = (
  companyId: string,
  id: string,
  receipt: { items: OrderItem[]; expense: PurchaseExpense | null },
) => callApi(`${orders(companyId)}/${id}/receipt`, jsonPost(receipt), apiErrorMessage);

export const cancelPurchaseOrder = (companyId: string, id: string) =>
  callApi(`${orders(companyId)}/${id}/cancellation`, jsonPost({}), apiErrorMessage);

const invoices = (companyId: string) => `companies/${companyId}/purchase-invoices`;

export interface InvoiceData extends Pick<
  PurchaseInvoice,
  'id' | 'source' | 'accessKey' | 'number' | 'series' | 'issueDate' | 'total'
> {
  supplier:
    | { id: string; document: string | null }
    | { name: string; document: string | null; email: string | null; phone: string | null };
  purchaseOrderId: string | null;
  items: (Omit<PurchaseInvoice['items'][number], 'product'> & {
    product: { id: string } | Pick<Product, 'kind' | 'forSale' | 'name' | 'unit'> | null;
  })[];
  expense:
    | (Omit<PurchaseExpense, 'payment'> & {
        payment:
          | PurchaseExpense['payment']
          | { when: 'SCHEDULE'; installments: { dueDate: string; amount: string }[] };
      })
    | null;
}

/** Cadastra o que falta, soma no estoque e, com `expense`, registra a despesa no Financeiro. */
export const importInvoice = (companyId: string, data: InvoiceData) =>
  callApi(invoices(companyId), jsonPost(data), apiErrorMessage);

export const undoInvoice = (companyId: string, id: string) =>
  callApi(`${invoices(companyId)}/${id}/cancellation`, jsonPost({}), apiErrorMessage);

const vehicles = (companyId: string) => `companies/${companyId}/vehicles`;

export type FuelData = Pick<VehicleFuel, 'fuel' | 'consumption' | 'fuelPrice'> & {
  /** Item do cadastro que diz o preço. */
  productId: string | null;
};

/** Os combustíveis vão com o mais usado em primeiro. */
export type VehicleData = Pick<Vehicle, 'name' | 'plate'> & { fuels: FuelData[] };

/** O primeiro vira o principal. */
export const createVehicle = (
  companyId: string,
  data: VehicleData & { id: string; odometer: number },
) => callApi(vehicles(companyId), jsonPost(data), apiErrorMessage);

export const changeVehicle = (
  companyId: string,
  id: string,
  change:
    VehicleData | { fixedCosts: YearlyCosts | null } | { isMain: true } | { archived: boolean },
) => callApi(`${vehicles(companyId)}/${id}`, jsonPatch(change), apiErrorMessage);

export type PartData = Pick<VehiclePart, 'name' | 'quantity' | 'lifespanKm'> & {
  /** Só falta se o item do cadastro tem custo. */
  unitCost?: string;
  productId: string | null;
  /** Sem ele, conta a partir de hoje. */
  installedAtKm?: number;
};

export const addPart = (companyId: string, vehicleId: string, data: PartData & { id: string }) =>
  callApi(`${vehicles(companyId)}/${vehicleId}/parts`, jsonPost(data), apiErrorMessage);

export const changePart = (
  companyId: string,
  vehicleId: string,
  id: string,
  change: PartData | { archived: true },
) => callApi(`${vehicles(companyId)}/${vehicleId}/parts/${id}`, jsonPatch(change), apiErrorMessage);

export type LogData = { date: string; odometer: number } & (
  | { kind: 'READING' }
  | { kind: 'REFUEL'; fuel: Fuel; liters: string; amount: string }
  | { kind: 'REPLACEMENT'; partId: string; unitCost?: string }
);

/** Com `expense`, já registra a despesa inteira no Financeiro. */
export const recordLog = (
  companyId: string,
  vehicleId: string,
  log: LogData & { id: string; expense?: PurchaseExpense | null },
) => callApi(`${vehicles(companyId)}/${vehicleId}/logs`, jsonPost(log), apiErrorMessage);

export const cancelLog = (companyId: string, vehicleId: string, id: string) =>
  callApi(
    `${vehicles(companyId)}/${vehicleId}/logs/${id}/cancellation`,
    jsonPost({}),
    apiErrorMessage,
  );

const appointments = (companyId: string) => `companies/${companyId}/appointments`;

export type AppointmentData = Omit<
  Appointment,
  'id' | 'contact' | 'collaborator' | 'assignee' | 'status' | 'commissionPaid'
> & {
  contactId: string | null;
  collaboratorId: string | null;
};

export const createAppointment = (companyId: string, data: AppointmentData & { id: string }) =>
  callApi(appointments(companyId), jsonPost(data), apiErrorMessage);

export const changeAppointment = (
  companyId: string,
  id: string,
  change: AppointmentData | (Pick<Appointment, 'status'> & Partial<Pick<Appointment, 'amount'>>),
) => callApi(`${appointments(companyId)}/${id}`, jsonPatch(change), apiErrorMessage);

const commissionPayments = (companyId: string, collaboratorId: string) =>
  `companies/${companyId}/collaborators/${collaboratorId}/commission-payments`;

export const saveRatePlan = (companyId: string, collaboratorId: string, plan: RatePlan) =>
  callApi(
    `companies/${companyId}/collaborators/${collaboratorId}/hourly-rate`,
    jsonPut(plan),
    apiErrorMessage,
  );

/** `expense.amount` é a soma das comissões dos serviços. */
export const payCommissions = (
  companyId: string,
  collaboratorId: string,
  data: { id: string; appointmentIds: string[]; expense: PurchaseExpense },
) => callApi(commissionPayments(companyId, collaboratorId), jsonPost(data), apiErrorMessage);

export const undoCommissionPayment = (companyId: string, collaboratorId: string, id: string) =>
  callApi(
    `${commissionPayments(companyId, collaboratorId)}/${id}/cancellation`,
    jsonPost({}),
    apiErrorMessage,
  );

const agreements = (companyId: string) => `companies/${companyId}/agreements`;

export type AgreementData = Omit<Agreement, 'id' | 'number' | 'contact' | 'ended'> & {
  contactId: string;
};

export const createAgreement = (companyId: string, data: AgreementData & { id: string }) =>
  callApi(agreements(companyId), jsonPost(data), apiErrorMessage);

/** Renovar é mudar o término ou, se é só garantia, o último dia dela. */
export const changeAgreement = (
  companyId: string,
  id: string,
  change: Partial<AgreementData> | { ended: boolean },
) => callApi(`${agreements(companyId)}/${id}`, jsonPatch(change), apiErrorMessage);

/** Cadastra o dono do MEI como colaborador, ou muda o salário, os dias e o dia de pagar. */
const setOwnerPay = (companyId: string, data: Required<PayData>) =>
  callApi(`companies/${companyId}/owner-pay`, jsonPut(data), apiErrorMessage);

/** Tira da reserva. Sem conta, só devolve o valor ao dinheiro disponível. */
export const takeFromReserve = (
  companyId: string,
  data: { id: string; kind: ReserveKind; amount: string; date: string; accountId: string | null },
) => callApi(`companies/${companyId}/owner-pay/reserve-uses`, jsonPost(data), apiErrorMessage);

/** Muda quanto quem dirige quer ganhar e em quantos dias. */
const setDriverGoal = (companyId: string, goal: { monthlyIncome: string; daysPerMonth: number }) =>
  callApi(`companies/${companyId}/driver-goal`, jsonPut(goal), apiErrorMessage);

/** Fora do MEI, só o salário e os dias: ainda não há o cadastro do dono. */
export const savePay = (companyId: string, { payDay, owner, ...pay }: PayData) =>
  owner && payDay
    ? setOwnerPay(companyId, { ...pay, payDay, owner })
    : setDriverGoal(companyId, pay);

/** Muda o lucro desejado. Sem as horas, elas continuam como estão. */
export const saveProfitGoal = (
  companyId: string,
  goal: { profitPercent: string; hoursPerDay?: string | null },
) => callApi(`companies/${companyId}/profit-goal`, jsonPut(goal), apiErrorMessage);
