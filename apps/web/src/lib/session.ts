import { headers } from 'next/headers';
import { cache } from 'react';
import { API_URL } from './api-url';
import type { Months } from './period';
import type { Unit } from './units';

export interface Me {
  name: string;
  email: string;
  memberships: { tenantId: string; role: 'OWNER' | 'MEMBER' }[];
  activeTenantId: string | null;
  /** Administra o EloideERP: vê os clientes e as licenças. */
  isPlatformAdmin: boolean;
}

/** Aparelho que entra na conta com digital, rosto ou PIN. */
export interface TrustedDevice {
  id: string;
  name: string | null;
  createdAt: string;
}

export type Capability = 'COMPANY' | 'FINANCIAL' | 'FISCAL';

export interface Contract {
  /** Recursos que podem ser usados agora. */
  capabilities: Capability[];
  /** `null` se nenhum contrato vale agora. `validTo` é o instante em que o prazo acaba. */
  contract: { validFrom: string; validTo: string | null } | null;
  /** Quando o teste grátis acaba. Nulo sem teste ou se ele não tem prazo. */
  trialEndsAt: string | null;
}

export type BillingInterval = 'MONTH' | 'YEAR';

/** Plano à venda. */
export interface Plan {
  id: string;
  name: string;
  capabilities: Capability[];
  price: string;
  interval: BillingInterval;
}

export type SubscriptionStatus =
  | 'INCOMPLETE'
  | 'INCOMPLETE_EXPIRED'
  | 'TRIALING'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'UNPAID'
  | 'PAUSED'
  | 'CANCELED';

export interface Subscription {
  /** Nome do plano. */
  plan: string;
  status: SubscriptionStatus;
  /** O que este cliente paga, que pode não ser mais o preço do plano. */
  price: string;
  interval: BillingInterval;
  /** Próxima cobrança. */
  currentPeriodEnd: string;
  /** Quando acaba, se o cancelamento já foi pedido. */
  cancelAt: string | null;
  startedAt: string;
}

/** Cliente do EloideERP, para quem o administra. */
export interface Customer {
  id: string;
  createdAt: string;
  owner: { name: string; email: string } | null;
  company: { legalName: string; tradeName: string | null; cnpj: string | null } | null;
  /** Nula se nada abre. */
  license: {
    /** Do cadastro, de quem administra ou de uma assinatura. */
    origin: 'INITIAL' | 'MANUAL' | 'SUBSCRIPTION';
    capabilities: Capability[];
    validFrom: string;
    validTo: string | null;
  } | null;
  subscription: Subscription | null;
  deletionRequestedAt: string | null;
}

export interface CustomerDetails extends Customer {
  /** Do mais novo ao mais antigo. */
  contracts: {
    id: string;
    capabilities: Capability[];
    validFrom: string;
    validTo: string | null;
    /** Nulo se a licença foi definida à mão. */
    plan: string | null;
  }[];
}

export type Framework = 'MEI' | 'ME' | 'EPP' | 'NONE';

/** Atividade econômica, pelo código CNAE sem pontuação. */
export interface Activity {
  code: string;
  name: string;
  /** O que o ramo usa. Só vem nas buscas. */
  features?: Feature[];
}

/** Parte do sistema que depende do ramo da empresa. */
export type Feature = 'VEHICLES' | 'DRIVER_SHIFTS' | 'APPOINTMENTS' | 'STOCK';

export interface Company {
  id: string;
  legalName: string;
  establishments: { id: string; cnpj: string; tradeName: string | null }[];
  /** A principal em primeiro. Vazia se a pessoa ainda não informou. */
  activities: Activity[];
  /** `suggested`: se o ramo usa. A escolha da pessoa vale mais. */
  features: { feature: Feature; enabled: boolean; suggested: boolean }[];
}

export interface Profile {
  validFrom: string;
  validTo: string | null;
  legalNature: { code: string; name: string };
  framework: Framework;
  taxRegime: 'SIMPLES_NACIONAL' | 'LUCRO_PRESUMIDO' | 'LUCRO_REAL';
  taxMethod: 'SIMEI' | null;
}

export type AccountKind = 'CASH' | 'CHECKING' | 'SAVINGS' | 'OTHER';

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  openingBalance: string;
  openingDate: string;
  archived: boolean;
}

export type CategoryKind = 'INCOME' | 'EXPENSE';

export interface Category {
  id: string;
  /** Categoria que reúne esta. Nulo na principal. */
  parentId: string | null;
  name: string;
  kind: CategoryKind;
  archived: boolean;
}

/** CLT, terceiro que recebe comissão ou terceiro que aluga um espaço. */
/** `OWNER`: o dono do MEI, que só muda pelo cadastro do salário dele. */
export type CollaboratorBond = 'EMPLOYEE' | 'COMMISSION' | 'SPACE_RENTAL' | 'OWNER';

/** Pessoa ou empresa do cadastro: cliente, fornecedor, colaborador ou mais de um. */
export interface Contact {
  id: string;
  name: string;
  /** CPF ou CNPJ, sem pontuação. */
  document: string | null;
  email: string | null;
  /** Só números, com DDD. */
  phone: string | null;
  /** Menor valor de compra que o fornecedor aceita. */
  minOrder: string | null;
  /** Quanto o fornecedor cobra para entregar uma compra. */
  freight: string | null;
  /** O que o colaborador faz. */
  specialty: string | null;
  /** Como o colaborador trabalha com a empresa. Nulo se ainda não foi informado. */
  bond: CollaboratorBond | null;
  /** Percentual do valor de cada serviço, como "12.5". */
  commissionRate: string | null;
  /** O que a pessoa aluga, como uma cadeira. */
  rentedSpace: string | null;
  /** Em quais listas aparece: pelo menos uma. */
  isCustomer: boolean;
  isSupplier: boolean;
  /** Trabalha na empresa. Não tem acesso ao sistema. */
  isCollaborator: boolean;
  createdAt: string;
  archived: boolean;
}

/** Produto ou serviço que a empresa vende ou usa. As quantidades são texto. */
export interface Product {
  id: string;
  kind: 'PRODUCT' | 'SERVICE';
  /** Só o que é vendido aparece nos orçamentos. Um insumo de outro item também pode ser vendido. */
  forSale: boolean;
  name: string;
  /** Nulo se muda a cada venda. */
  price: string | null;
  /** Falso no que só tem custo, como a gasolina: `stock` e `forecast` são nulos. */
  tracksStock: boolean;
  /** Informado pela pessoa. Nulo usa o preço do fornecedor principal. */
  cost: string | null;
  /** Lucro desejado, em % sobre o custo. Nulo usa o da empresa. */
  profitPercent: string | null;
  /** Custo de cada unidade, com até seis casas: pela ficha técnica, se houver. Nulo se falta algum. */
  costing: { unit: string | null; items: { productId: string; cost: string | null }[] };
  unit: Unit;
  /** Quanto há em cada unidade, como 0.3 litro. Só no que se conta inteiro. */
  content: { quantity: string; unit: 'KILOGRAM' | 'LITER' | 'METER' } | null;
  /** Quantos quilos tem um litro. Só no que se pesa. Nulo vale 1. */
  literWeight: string | null;
  /** Ficha técnica: quanto a receita faz e o que ela leva, na unidade de cada um. */
  recipe: { yield: string; items: { productId: string; quantity: string }[] } | null;
  /** Escolhido pela pessoa: repor quando chegar a esta quantidade. Nulo usa o da previsão. */
  minStock: string | null;
  /** Nulo se nunca teve movimento: o estoque não é controlado. */
  stock: string | null;
  /** Pedido a fornecedores e que ainda não chegou. */
  onOrder: string;
  /** Pelo que foi vendido e usado. Nula com saídas em menos de 3 dos últimos 90 dias. */
  forecast: {
    /** Quanto sai por dia, em média. */
    daily: string;
    /** Dias desde a primeira saída, até 90. */
    historyDays: number;
    /** Se ainda há pouco histórico. */
    isInitial: boolean;
    /** Prazo para repor usado na conta. */
    deliveryDays: number;
    /** Quantos dias o estoque ideal cobre. */
    coverDays: number;
    /** Repor ao chegar a esta quantidade. */
    reorderAt: string;
    /** Até quanto repor. */
    ideal: string;
  } | null;
  /** Fornecedor principal. */
  supplier: { id: string; name: string } | null;
  /** Todos, com o principal, por nome. */
  suppliers: {
    id: string;
    name: string;
    /** Como vem e quanto entra no estoque com cada uma. Nulo se vende na unidade do estoque. */
    package: { name: string; quantity: string } | null;
    /** De cada embalagem ou, sem ela, de cada unidade do estoque. */
    price: string | null;
    /** O mínimo que vende, em embalagens ou, sem elas, na unidade do estoque. */
    minQuantity: string | null;
    deliveryDays: number | null;
    /** Nota da empresa para o produto dele, de 1 a 5. */
    quality: number | null;
  }[];
  createdAt: string;
  archived: boolean;
}

/** Entrada ou saída do estoque de um produto. */
export interface StockMovement {
  id: string;
  kind: 'ENTRY' | 'LOSS' | 'COUNT' | 'PRODUCTION' | 'SALE';
  /** Quanto o saldo mudou, com sinal. */
  quantity: string;
  /** Só nas contagens. */
  counted: string | null;
  note: string | null;
  production: {
    id: string;
    productId: string;
    productName: string;
    quantity: string;
    reversed: boolean;
  } | null;
  quote: { id: string; number: number } | null;
  purchaseOrder: { id: string; number: number } | null;
  /** Nota de compra importada ou desfeita. */
  purchaseInvoice: { id: string; number: string | null } | null;
  /** Troca de um item de um veículo. */
  vehicle: { id: string; name: string } | null;
  createdAt: string;
}

export type Fuel = 'FLEX' | 'GASOLINE' | 'ETHANOL' | 'DIESEL' | 'GAS' | 'ELECTRIC';

/** Item do cadastro que diz o custo no veículo. */
export interface LinkedProduct {
  id: string;
  name: string;
  unit: Unit;
  /** Se a troca o tira do estoque. */
  tracksStock: boolean;
}

/** O que vale na conta de um combustível. */
export interface FuelUse {
  /** Km por litro: o medido nos abastecimentos ou o informado. */
  consumption: string | null;
  price: string | null;
  /** Do cadastro de produtos, do último abastecimento ou do que a pessoa informou. */
  priceSource: 'PRODUCT' | 'REFUEL' | 'INFORMED' | null;
  costPerKm: string | null;
  isMeasured: boolean;
}

export interface VehicleFuel {
  fuel: Fuel;
  /** Km por litro e preço do litro que a pessoa informou. */
  consumption: string | null;
  fuelPrice: string | null;
  product: LinkedProduct | null;
  use: FuelUse;
  /** No lugar do mais usado. Negativo se custa mais. Nulo se falta algum custo. */
  savingPerKm: string | null;
  /** Nos km de um ano. Nulo se não se sabe quantos são. */
  yearlySaving: string | null;
  isCheapest: boolean;
}

/** O que se gasta com os quilômetros: pneu, óleo, correia. */
export interface VehiclePart {
  id: string;
  name: string;
  product: LinkedProduct | null;
  /** Quantos o veículo usa ao mesmo tempo. */
  quantity: string;
  /** De cada um. */
  unitCost: string;
  /** Se `unitCost` é o do cadastro. */
  isCostFromProduct: boolean;
  lifespanKm: number;
  installedAtKm: number;
  /** Se o km da última troca veio de uma troca registrada. */
  replaced: boolean;
  costPerKm: string;
  /** Negativo se já passou da hora. */
  remainingKm: number;
  /** No ritmo atual. */
  daysLeft: number | null;
  status: 'OK' | 'SOON' | 'DUE';
}

/** Conta sem campo próprio: financiamento, garagem. */
export interface ExtraCost {
  name: string;
  amount: string;
  /** De quanto em quanto tempo se paga o valor. */
  period: 'MONTH' | 'YEAR';
  /** Conta fixa que a paga. Falta nas anuais e nas informadas antes de existir. */
  bill?: VehicleBill | null;
}

export interface VehicleBill {
  /** Falta enquanto não foi salva. */
  recurringTitleId?: string;
  /** Primeira sem pagamento. */
  nextDueDate: string;
  /** Nulo repete sem limite. */
  installments: { total: number; paid: number } | null;
}

/** `paid` conta até a primeira parcela sem pagamento. */
export interface InstallmentProgress {
  total: number;
  paid: number;
  lastDueDate: string;
}

/** O que o veículo custa por ano, rodando ou não. Nulo é o que não foi informado. */
export interface YearlyCosts {
  insurance: string | null;
  /** IPVA. */
  vehicleTax: string | null;
  licensing: string | null;
  otherYearly: string | null;
  /** Os três da desvalorização vêm juntos. */
  purchasePrice: string | null;
  resalePrice: string | null;
  yearsOfUse: number | null;
  /** Km de um dia de trabalho. Nulo em quem informou, antes, os do ano. */
  dailyKm: number | null;
  /** Soma o salário do dono e os encargos, que vêm do cadastro da empresa. */
  includesSalary: boolean;
  extras: ExtraCost[];
}

/** Quanto separar por mês, além do salário do dono. */
export interface SalaryCharges {
  thirteenth: string;
  vacation: string;
  /** Nulo se a empresa não é MEI. */
  das: string | null;
  total: string;
}

export interface OwnerPay extends SalaryCharges {
  salary: string;
}

export type ReserveKind = 'THIRTEENTH' | 'VACATION' | 'DAS';

/** Entrada (positiva) ou saída (negativa) do dinheiro reservado. */
export interface ReserveMovement {
  id: string;
  kind: ReserveKind;
  amount: string;
  date: string;
  /** Despesa paga com a reserva. */
  entryId: string | null;
  /** A despesa foi estornada, e o valor voltou para a reserva. */
  undone: boolean;
}

/** Quem trabalha no MEI como dono. */
export interface Owner {
  id: string;
  name: string;
  document: string | null;
  phone: string | null;
  specialty: string | null;
}

/** O dono do MEI como colaborador: o salário, o dia de pagar e o que está reservado. */
export interface OwnerRecord {
  isMei: boolean;
  /** Nulo antes do cadastro. */
  owner: Owner | null;
  salary: string | null;
  daysPerMonth: number | null;
  payDay: number | null;
  charges: (SalaryCharges & { isDasInBills: boolean }) | null;
  /** Conta fixa do salário. Nula se ele é zero. */
  salaryTitle: { id: string; nextDate: string } | null;
  /** Próximo dia em que o sistema separa os encargos. */
  nextReserve: { date: string; amount: string } | null;
  reserves: { kind: ReserveKind; amount: string }[];
  /** Tudo o que está reservado hoje. */
  reserved: string;
  movements: ReserveMovement[];
}

export interface FixedCosts extends YearlyCosts {
  /** Pelos km do dia e os dias de trabalho da empresa, ou o que a pessoa informou. */
  yearlyKm: number;
  /** O que entra por mês, se `includesSalary`. */
  salary: OwnerPay | null;
  extras: (ExtraCost & { perYear: string })[];
  yearlyDepreciation: string | null;
  /** Se está em `perYear`. Fica de fora enquanto há parcelas a pagar. */
  countsDepreciation: boolean;
  /** Tudo somado. */
  perYear: string;
  /** Km por ano em uso na conta: os dos registros ou os informados. */
  kilometers: number;
  isMeasured: boolean;
  costPerKm: string;
}

/** Os custos por km têm até seis casas. */
export interface Vehicle {
  id: string;
  name: string;
  /** Sem traço. */
  plate: string | null;
  /** O mais usado em primeiro: é ele que vale no custo por km. */
  fuels: [VehicleFuel, ...VehicleFuel[]];
  /** Já vem escolhido. Só um em cada empresa. */
  isMain: boolean;
  archived: boolean;
  createdAt: string;
  /** Último km anotado mais as viagens vendidas depois dele. */
  odometer: number;
  lastReading: { date: string; odometer: number };
  /** Quanto rodou desde `since`, e quanto disso foi em viagens vendidas. */
  since: string;
  kilometers: number;
  soldKilometers: number;
  parts: VehiclePart[];
  fixedCosts: FixedCosts | null;
  /** Combustível e desgaste. Nulo se falta o combustível. */
  variableCostPerKm: string | null;
  /** Variável mais fixo. Nulo se falta o combustível. */
  costPerKm: string | null;
}

export interface VehicleLog {
  id: string;
  kind: 'READING' | 'REFUEL' | 'REPLACEMENT';
  date: string;
  odometer: number;
  /** Só no abastecimento. */
  fuel: Fuel | null;
  liters: string | null;
  amount: string | null;
  part: { id: string; name: string } | null;
  expense: { entryId: string | null; titleId: string | null } | null;
}

/** Corrida de um turno. Custo e lucro são nulos se falta o combustível do veículo. */
export interface DriverTrip {
  id: string;
  occurredAt: string;
  amount: string;
  kilometers: string;
  /** O usado nela ou, nas antigas, o do turno. */
  fuel: Fuel | null;
  cost: string | null;
  profit: string | null;
}

/** Turno de quem dirige, registrado no app oMotora. */
export interface DriverShift {
  id: string;
  status: 'OPEN' | 'CLOSED';
  vehicle: { id: string; name: string };
  /** O padrão das corridas e o dos km sem passageiro. */
  fuel: Fuel | null;
  startedAt: string;
  endedAt: string | null;
  startOdometer: number;
  endOdometer: number | null;
  /** Da primeira para a última. */
  trips: DriverTrip[];
  revenue: string;
  /** Do painel. Com o turno aberto, só os das corridas. */
  kilometers: string;
  /** Rodados sem passageiro. Nulo com o turno aberto. */
  emptyKilometers: string | null;
  /** Nulo, como os três seguintes, se falta o combustível do veículo. */
  costPerKm: string | null;
  cost: string | null;
  profit: string | null;
  /** Receita menos combustível e desgaste: é o que se compara com a meta. */
  leftover: string | null;
  sale: { entryId: string | null; titleId: string | null } | null;
}

/** Quanto precisa sobrar por dia de trabalho. Tudo nulo, menos as contas, enquanto não há meta. */
export interface DriverGoal {
  /** Salário do dono. */
  monthlyIncome: string | null;
  daysPerMonth: number | null;
  /** Contas fixas, custos do ano dos veículos por mês e encargos do salário. */
  monthlyBills: string;
  /** Só para as contas. */
  dailyMinimum: string | null;
  /** Para as contas e para a pessoa. */
  dailyTarget: string | null;
  recurringBills: string;
  /** Um doze avos de cada custo do ano. */
  vehicleBills: { vehicle: string; name: string; amount: string }[];
  /** `isDasInBills`: já é uma conta fixa e não entra de novo. */
  charges: (SalaryCharges & { isDasInBills: boolean }) | null;
  /** Um dia do veículo principal. Nulo se falta algum número. */
  driving: { kilometers: number; cost: string; revenue: string } | null;
}

/** Quanto ganhar com um veículo. Os valores por km têm até seis casas; nulos se falta algum dado. */
export interface KilometerGoal {
  id: string;
  name: string;
  isMain: boolean;
  /** Nulo se falta o combustível. */
  vehicleCostPerKm: string | null;
  /** Contas, salário e encargos fora do custo do veículo. Nulo se faltam os km. */
  companyCostPerKm: string | null;
  costPerKm: string | null;
  profitPerKm: string | null;
  /** Quanto faturar por km para pagar tudo: o custo sem a perda de valor. */
  billsPerKm: string | null;
  /** O objetivo: custo mais lucro. */
  pricePerKm: string | null;
  kilometersPerDay: number | null;
  costPerDay: string | null;
  perDay: string | null;
  perHour: string | null;
  perMinute: string | null;
}

/** O lucro que a empresa quer, em % sobre o custo, e o preço a que ele leva. */
export interface ProfitGoal {
  profitPercent: string | null;
  hoursPerDay: string | null;
  daysPerMonth: number | null;
  /** O custo do veículo já tem o salário do dono e os encargos. */
  isSalaryInVehicle: boolean;
  /** Por mês, fora do custo dos veículos. */
  companyCosts: { bills: string; salary: string | null; charges: string; total: string };
  /** Só os ativos, com o principal em primeiro. */
  vehicles: KilometerGoal[];
  /** O que é vendido e tem lucro desejado. */
  products: {
    productId: string;
    profitPercent: string;
    /** O lucro é só deste item. */
    isOwn: boolean;
    cost: string | null;
    /** Viagem, com o custo por km do veículo principal. */
    isFromVehicle: boolean;
    price: string | null;
  }[];
}

export type AppointmentStatus = 'PENDING' | 'CONFIRMED' | 'DONE' | 'MISSED' | 'CANCELLED';

/** Compromisso da agenda. Os horários são HH:MM, no relógio de quem marcou. */
export interface Appointment {
  id: string;
  contact: { id: string; name: string } | null;
  /** O que vai ser feito. */
  title: string;
  date: string;
  start: string;
  end: string;
  /** De quem é o horário. */
  collaborator: { id: string; name: string } | null;
  /** Quem vai atender, se não está no cadastro. */
  assignee: string | null;
  place: string | null;
  notes: string | null;
  status: AppointmentStatus;
  /** Valor do serviço, base da comissão. */
  amount: string | null;
  /** Situação, valor e colaborador não mudam mais. */
  commissionPaid: boolean;
}

/** Como um terceiro recebe. */
export type SelfEmployedKind = 'MEI' | 'INDIVIDUAL';

export interface RatePlan {
  workAs: SelfEmployedKind;
  desiredPay: string;
  /** Por mês: material, transporte, aluguel do espaço. */
  workExpenses: string;
  daysPerMonth: number;
  /** "7.5" */
  hoursPerDay: string;
}

/** Quanto um terceiro precisa cobrar. `null` antes de informar o plano. */
export type HourlyRate = {
  plan: RatePlan;
  result: {
    vacation: string;
    thirteenth: string;
    das: string;
    socialSecurity: string;
    incomeTax: string;
    /** Quanto cobrar por mês. */
    total: string;
    hours: string;
    daily: string;
    hourly: string;
    /** Quanto da hora sobra para a pessoa. */
    payPerHour: string;
    contributionPercent: string;
    /** A empresa desconta o INSS do pagamento. */
    withheld: boolean;
    meiDas: string;
    meiAnnualLimit: string;
    isAboveMeiLimit: boolean;
    /** De que ano são o teto do INSS e a tabela do imposto de renda. */
    tablesYear: number;
    sources: { name: string; url: string }[];
  };
} | null;

export interface CollaboratorCost {
  collaboratorId: string;
  bond: CollaboratorBond;
  salary: string;
  /** Dos serviços concluídos nos últimos 30 dias. */
  commission: string;
  thirteenth: string;
  vacationBonus: string;
  fgts: string;
  socialSecurity: string;
  total: string;
}

/** Estimativa de quanto a equipe custa por mês, com os encargos. */
export interface TeamCosts {
  /** Em `UNSUPPORTED`, `items` vem vazio. */
  regime: 'MEI' | 'SIMPLES' | 'UNSUPPORTED';
  /** Colaboradores CLT ativos. */
  employees: number;
  /** Quantos um MEI pode ter; `null` nos outros regimes. */
  maxEmployees: number | null;
  rule: {
    minimumWage: string;
    fgtsPercent: string;
    employerPercent: string;
    legalBasis: string;
    sourceName: string;
    sourceUrl: string;
  };
  /** A próxima regra, se começa em breve. */
  next: { from: string; minimumWage: string } | null;
  items: CollaboratorCost[];
}

/** Comissões de um colaborador pelos serviços concluídos na agenda. */
export interface Commissions {
  pending: {
    id: string;
    title: string;
    date: string;
    contact: { id: string; name: string } | null;
    amount: string;
    /** Percentual de quando o serviço foi concluído. */
    rate: string;
    commission: string;
  }[];
  total: string;
  /** Serviços concluídos sem valor, que ficam fora da soma. */
  withoutAmount: number;
  payments: {
    id: string;
    services: number;
    amount: string;
    expense: { entryId: string | null; titleId: string | null };
    createdAt: string;
    cancelled: boolean;
  }[];
}

export type AgreementKind =
  'SERVICE' | 'MAINTENANCE' | 'SUPPLY' | 'RENTAL' | 'LICENSE' | 'WARRANTY' | 'OTHER';

/** Contrato ou garantia com um cliente ou fornecedor. */
export interface Agreement {
  id: string;
  /** Sequencial em cada empresa. */
  number: number;
  party: 'CUSTOMER' | 'SUPPLIER';
  contact: { id: string; name: string };
  kind: AgreementKind;
  /** O que foi combinado. */
  description: string;
  startDate: string;
  /** Último dia. Nulo se não tem prazo, e sempre nulo no tipo `WARRANTY`. */
  endDate: string | null;
  warrantyUntil: string | null;
  /** Só informado: não cria nada no Financeiro. */
  amount: string | null;
  billing: 'TOTAL' | 'MONTHLY' | null;
  notes: string | null;
  /** Encerrado pela pessoa. Vencer não encerra. */
  ended: boolean;
}

/** Pedido de compra. O estoque só sobe quando a compra chega. */
export interface PurchaseOrder {
  id: string;
  /** Sequencial em cada empresa. */
  number: number;
  status: 'OPEN' | 'RECEIVED' | 'CANCELLED';
  supplier: { id: string; name: string } | null;
  notes: string | null;
  freight: string | null;
  items: {
    productId: string;
    name: string;
    unit: Product['unit'];
    quantity: string;
    /** Embalagem e preço do dia do pedido. */
    package: { name: string; quantity: string } | null;
    price: string | null;
    /** Nulo enquanto não chega. */
    receivedQuantity: string | null;
  }[];
  /** Lançamento, se já paga, ou valor a pagar. Nulo se a pessoa não registrou. */
  expense: { entryId: string | null; titleId: string | null } | null;
  createdAt: string;
  receivedAt: string | null;
  /** Nota de compra que entregou o pedido. */
  invoice: { id: string; number: string | null } | null;
}

/** Nota recebida de um fornecedor. O arquivo não fica guardado. */
export interface PurchaseInvoice {
  id: string;
  source: 'XML' | 'PDF' | 'PHOTO' | 'MANUAL';
  accessKey: string | null;
  number: string | null;
  series: string | null;
  issueDate: string;
  total: string;
  supplier: { id: string; name: string };
  purchaseOrder: { id: string; number: number } | null;
  items: {
    /** Código do fornecedor. */
    code: string | null;
    description: string;
    /** Como está na nota: "CX". */
    unit: string | null;
    quantity: string;
    /** Quanto entrou no estoque a cada unidade da nota. */
    unitsEach: string;
    total: string;
    /** Nulo no que só contou no valor. */
    product: Pick<Product, 'id' | 'name' | 'kind' | 'unit'> | null;
  }[];
  /** Nula se a pessoa não registrou. */
  expense: { entryId: string | null; titleId: string | null } | null;
  createdAt: string;
  /** Desfeita: o estoque e a despesa voltaram atrás. */
  cancelled: boolean;
}

/** Cartão de crédito. Não guarda o número. */
export interface Card {
  id: string;
  name: string;
  /** De 1 a 31. Em mês mais curto, vale o último dia. */
  closingDay: number;
  dueDay: number;
  archived: boolean;
}

export interface Entry {
  id: string;
  kind: CategoryKind;
  amount: string;
  description: string;
  competenceDate: string;
  paymentDate: string;
  account: { id: string; name: string };
  category: { id: string; name: string };
  /** Cliente ou fornecedor, se informado. */
  contact: { id: string; name: string } | null;
  /** Pagamento da fatura do cartão de que este lançamento faz parte. */
  invoicePayment: { id: string; dueDate: string; card: { id: string; name: string } } | null;
  /** Preenchido quando o lançamento é o pagamento de um valor a pagar ou a receber. */
  titleId: string | null;
  reversal: { reason: string; createdAt: string } | null;
}

export interface EntriesMonth {
  income: string;
  expense: string;
  entries: Entry[];
}

/** Pagamento, total ou parcial. O `id` é o do lançamento. */
type SettlementEntry = Pick<Entry, 'id' | 'amount' | 'paymentDate' | 'account' | 'reversal'>;

export interface Settlement extends SettlementEntry {
  /** Juros e multa, parte de `amount`. */
  lateFee: string;
  /** Abatido sem ser pago, fora de `amount`. */
  discount: string;
}

/** Valor a pagar (despesa) ou a receber (receita). */
export interface Title {
  id: string;
  kind: CategoryKind;
  status: 'OPEN' | 'SETTLED' | 'CANCELLED';
  amount: string;
  openAmount: string;
  description: string;
  competenceDate: string;
  dueDate: string;
  /** Igual em todas as parcelas da mesma venda ou compra. */
  installmentPlanId: string | null;
  /** Conta fixa que criou este título. */
  recurringTitleId: string | null;
  /** Cliente ou fornecedor, se informado. */
  contact: { id: string; name: string } | null;
  /** Compra no cartão: é paga com a fatura. */
  card: { id: string; name: string } | null;
  category: { id: string; name: string };
  settlements: Settlement[];
  cancellation: { reason: string; createdAt: string } | null;
}

/** Conta fixa: um valor que se repete todo mês. */
export interface RecurringTitle {
  id: string;
  kind: CategoryKind;
  amount: string;
  description: string;
  /** Primeiro vencimento ou, no cartão, primeira compra. O dia se repete. */
  startDate: string;
  /** Próximo mês que ainda não apareceu. O valor novo vale a partir dele. */
  nextDate: string;
  category: { id: string; name: string };
  contact: { id: string; name: string } | null;
  card: { id: string; name: string } | null;
  /** Nulo se repete sem limite. */
  installments: InstallmentProgress | null;
  /** Veículo em que a conta foi informada. */
  vehicle: { id: string; name: string } | null;
}

export interface Titles {
  receivable: string;
  payable: string;
  titles: Title[];
}

/** Orçamento. Aprovado, traz a venda que criou no Financeiro. */
export interface Quote {
  id: string;
  /** Sequencial em cada empresa. */
  number: number;
  status: 'OPEN' | 'APPROVED' | 'DECLINED';
  contact: Pick<Contact, 'id' | 'name' | 'document'>;
  issueDate: string;
  validUntil: string | null;
  discount: string;
  notes: string | null;
  /** Das viagens: o custo de cada km é o dele. */
  vehicle: { id: string; name: string } | null;
  items: {
    description: string;
    /** Produto da lista que esta venda baixa do estoque. */
    productId: string | null;
    quantity: string;
    unitPrice: string;
    total: string;
  }[];
  total: string;
  /** Só para a empresa. Com o custo de hoje ou, depois de vendido, o do dia da venda. */
  result: {
    cost: string;
    profit: string;
    /** Só nas viagens. Com até seis casas. */
    perKm: { kilometers: string; price: string; cost: string; profit: string } | null;
    /** Itens sem custo conhecido, que ficaram de fora. */
    withoutCost: string[];
  };
  /** Lançamento, se já recebida, ou valor a receber. */
  sale: { entryId: string | null; titleId: string | null; date: string } | null;
}

/** Saldo no início, o que entrou e saiu, e o saldo no fim do mês. */
export interface Balance {
  opening: string;
  income: string;
  expense: string;
  closing: string;
}

export interface CashFlow {
  total: Balance;
  accounts: AccountBalance[];
}

/** Saldo de uma conta, com o que veio de outras contas e foi para elas. */
export interface AccountBalance extends Balance {
  id: string;
  name: string;
  openingDate: string;
  transferredIn: string;
  transferredOut: string;
}

/** Dinheiro que passou de uma conta para outra. Não é receita nem despesa. */
export interface Transfer {
  id: string;
  amount: string;
  transferDate: string;
  from: { id: string; name: string };
  to: { id: string; name: string };
  reversal: Entry['reversal'];
}

/** Movimento de uma conta. Positivo entra; negativo sai. */
export interface BankMovement {
  id: string;
  date: string;
  amount: string;
  description: string;
}

/** O que já está registrado e pode ser uma linha do extrato. */
export interface BankRecord extends BankMovement {
  kind: 'ENTRY' | 'TRANSFER' | 'INVOICE_PAYMENT';
}

export interface BankLine extends BankMovement {
  status: 'PENDING' | 'MATCHED' | 'IGNORED';
  record: BankRecord | null;
  /** Qual de `records` parece ser o mesmo movimento. */
  suggestedId: string | null;
  records: BankRecord[];
  /** Contas em aberto de mesmo valor. `date` é o vencimento. */
  titles: (BankMovement & { contact: { id: string; name: string } | null })[];
}

export interface BankStatement {
  id: string;
  startDate: string;
  endDate: string;
  importedAt: string;
  lineCount: number;
}

/** O extrato do banco ao lado do que está registrado em uma conta. */
export interface BankReview {
  statements: BankStatement[];
  /** De todos os meses. */
  pendingCount: number;
  balance: { date: string; bank: string; recorded: string; difference: string } | null;
  lines: BankLine[];
  /** Registrado nos dias dos extratos, mas fora deles. */
  missing: BankRecord[];
}

/** Receitas menos despesas do mês, pela data da venda ou da compra. */
export interface Result {
  income: string;
  expense: string;
  result: string;
  categories: {
    id: string;
    name: string;
    kind: CategoryKind;
    /** A categoria pai também está na lista. */
    parentId: string | null;
    /** Só o que foi registrado nela mesma. */
    amount: string;
    /** Com tudo o que está nas subcategorias. */
    total: string;
  }[];
  /** Juros, multas e descontos dos pagamentos do mês, já somados nos totais. */
  adjustments: { type: 'LATE_FEE' | 'DISCOUNT'; kind: CategoryKind; amount: string }[];
}

export type RevenueActivity = 'COMMERCE' | 'INDUSTRY' | 'SERVICE' | 'NOT_GROSS_REVENUE';

/** Receita bruta por atividade. `pending` é a receita de categorias ainda sem classificação. */
export interface RevenueAmounts {
  commerce: string;
  industry: string;
  service: string;
  total: string;
  pending: string;
}

export interface RevenueCategory {
  id: string;
  name: string;
  archived: boolean;
  activity: RevenueActivity | null;
  amount: string;
}

/** Limite do MEI no ano e o quanto dele a receita bruta já usou. */
export interface MeiLimit {
  amount: string;
  /** Meses que formaram o limite: menos de 12 no ano de abertura. */
  months: number;
  usedPercent: string;
  /** Negativo depois do limite. */
  remaining: string;
  status: 'WITHIN' | 'NEAR' | 'EXCEEDED' | 'EXCEEDED_TOLERANCE';
  tolerancePercent: number;
  legalBasis: string;
  sourceUrl: string;
}

/** Obrigação do MEI. `doneOn` é o que o usuário informou; nada vem da Receita Federal. */
export interface Obligation {
  obligation: 'DAS' | 'DASN_SIMEI';
  /** Primeiro dia do mês ou do ano a que se refere. */
  period: string;
  dueDate: string;
  doneOn: string | null;
  status: 'DONE' | 'PENDING' | 'PAST_DUE';
  sourceName: string;
  sourceUrl: string;
}

export interface GrossRevenue extends RevenueAmounts {
  /** Comércio mais indústria, juntos como na declaração anual. */
  goods: string;
  /** `null` se a empresa não era MEI no fim do ano ou se não há limite cadastrado. */
  meiLimit: MeiLimit | null;
  months: (RevenueAmounts & { month: string })[];
  categories: RevenueCategory[];
}

/** Lê a API com o cookie do usuário. Devolve `null` sem sessão ou se a API responder `missing`. */
async function read<T>(path: string, missing?: number): Promise<T | null> {
  const cookie = (await headers()).get('cookie');
  if (!cookie) return null;
  const response = await fetch(`${API_URL}/v1/${path}`, { headers: { cookie }, cache: 'no-store' });
  if (response.status === 401 || response.status === missing) return null;
  if (!response.ok) throw new Error(`A API respondeu ${response.status}`);
  return (await response.json()) as T;
}

/** Usuário da sessão atual, ou `null` se não houver. Só para componentes de servidor. */
export const getMe = () => read<Me>('me');

/** Aparelhos que entram sem a senha. Só para componentes de servidor. */
export const getTrustedDevices = async () =>
  (await read<TrustedDevice[]>('auth/passkey/list-user-passkeys')) ?? [];

/** Contrato e recursos do tenant ativo. Só para componentes de servidor. */
export const getContract = () => read<Contract>('contract');

/** Assinatura do tenant ativo e planos à venda. Só para o dono. */
export const getSubscription = () =>
  read<{ subscription: Subscription | null; plans: Plan[] }>('subscription');

/** Clientes do EloideERP. Só para quem o administra, como as três seguintes. */
export const getCustomers = async () => (await read<Customer[]>('admin/customers')) ?? [];
export const getCustomer = (id: string) => read<CustomerDetails>(`admin/customers/${id}`, 404);
export const getPlans = async () =>
  (await read<(Plan & { archived: boolean })[]>('admin/plans')) ?? [];
/** Dias de teste grátis de quem se cadastra. Nulo não tem prazo. */
export const getTrialDays = async () =>
  (await read<{ days: number | null }>('admin/plans/trial'))?.days ?? null;

/** Quando a exclusão dos dados foi pedida, ou `null` sem pedido aberto. Só para o dono. */
export const getDeletionRequest = async () =>
  (await read<{ requestedAt: string | null }>('deletion-request'))?.requestedAt ?? null;

/** Empresas do tenant ativo. Só para componentes de servidor. */
export const getCompanies = async () => (await read<Company[]>('companies')) ?? [];

/** Perfis da empresa, do mais recente para o mais antigo. Só para componentes de servidor. */
export const getProfiles = async (companyId: string) =>
  (await read<Profile[]>(`companies/${companyId}/profiles`)) ?? [];

/** Contas financeiras, com as arquivadas. Só para componentes de servidor. */
export const getAccounts = async (companyId: string) =>
  (await read<Account[]>(`companies/${companyId}/financial-accounts`)) ?? [];

/** Categorias de receita e despesa, com as arquivadas. Só para componentes de servidor. */
export const getCategories = async (companyId: string) =>
  (await read<Category[]>(`companies/${companyId}/financial-categories`)) ?? [];

/** Cartões de crédito, com os arquivados. Só para componentes de servidor. */
export const getCards = async (companyId: string) =>
  (await read<Card[]>(`companies/${companyId}/credit-cards`)) ?? [];

/** Contas fixas que ainda se repetem. Só para componentes de servidor. */
export const getRecurringTitles = async (companyId: string) =>
  (await read<RecurringTitle[]>(`companies/${companyId}/recurring-titles`)) ?? [];

/** Clientes e fornecedores, com os arquivados. Só para componentes de servidor. */
export const getContacts = cache(
  async (companyId: string) => (await read<Contact[]>(`companies/${companyId}/contacts`)) ?? [],
);

export const getCollaborators = cache(
  async (companyId: string) =>
    (await read<Contact[]>(`companies/${companyId}/contacts?role=collaborator`)) ?? [],
);

export async function getHourlyRate(
  companyId: string,
  collaboratorId: string,
): Promise<HourlyRate> {
  const rate = await read<NonNullable<HourlyRate> | { plan: null; result: null }>(
    `companies/${companyId}/collaborators/${collaboratorId}/hourly-rate`,
  );
  return rate?.plan ? rate : null;
}

export const getTeamCosts = (companyId: string) =>
  read<TeamCosts>(`companies/${companyId}/team-costs`);

export const getCommissions = (companyId: string, collaboratorId: string) =>
  read<Commissions>(`companies/${companyId}/collaborators/${collaboratorId}/commissions`);

/** Produtos e serviços, com os arquivados. Só para componentes de servidor. */
export const getProducts = cache(async (companyId: string) =>
  ((await read<Product[]>(`companies/${companyId}/products`)) ?? []).sort((a, b) =>
    a.name.localeCompare(b.name, 'pt-BR'),
  ),
);

/** Veículos, com os arquivados e o principal em primeiro. Só para componentes de servidor. */
export const getVehicles = cache(
  async (companyId: string) => (await read<Vehicle[]>(`companies/${companyId}/vehicles`)) ?? [],
);

/** Km, abastecimentos e trocas, do mais novo para o mais antigo. Só para componentes de servidor. */
export const getVehicleLogs = async (companyId: string, id: string) =>
  (await read<VehicleLog[]>(`companies/${companyId}/vehicles/${id}/logs`)) ?? [];

/**
 * Agendamentos do primeiro ao último dia, com os cancelados, na ordem do relógio. Até 366 dias. Só
 * para componentes de servidor.
 */
export const getAppointments = async (companyId: string, from: string, to: string) =>
  (await read<Appointment[]>(
    `companies/${companyId}/appointments?${new URLSearchParams({ from, to })}`,
  )) ?? [];

/** Quem atende, em ordem alfabética, com os arquivados. Só para componentes de servidor. */

/** Contratos e garantias, do mais novo para o mais antigo. Só para componentes de servidor. */
export const getAgreements = cache(
  async (companyId: string) => (await read<Agreement[]>(`companies/${companyId}/agreements`)) ?? [],
);

/** Pedidos de compra, do mais novo para o mais antigo. Só para componentes de servidor. */
export const getPurchaseOrders = cache(
  async (companyId: string) =>
    (await read<PurchaseOrder[]>(`companies/${companyId}/purchase-orders`)) ?? [],
);

/** `null` se o pedido não é desta empresa. Só para componentes de servidor. */
export const getPurchaseOrder = (companyId: string, id: string) =>
  read<PurchaseOrder>(`companies/${companyId}/purchase-orders/${encodeURIComponent(id)}`, 404);

/** Notas de compra, com as desfeitas, da mais nova para a mais antiga. Só para o servidor. */
export const getPurchaseInvoices = async (companyId: string) =>
  (await read<PurchaseInvoice[]>(`companies/${companyId}/purchase-invoices`)) ?? [];

/** `null` se a nota não é desta empresa. Só para componentes de servidor. */
export const getPurchaseInvoice = (companyId: string, id: string) =>
  read<PurchaseInvoice>(`companies/${companyId}/purchase-invoices/${encodeURIComponent(id)}`, 404);

/** O que entrou e saiu do estoque, do mais novo para o mais antigo. Só para componentes de servidor. */
export const getStockMovements = async (companyId: string, productId: string) =>
  (await read<StockMovement[]>(`companies/${companyId}/products/${productId}/stock-movements`)) ??
  [];

/** Quantos movimentos o estoque teve no mês e os mais novos dele, de todos os produtos. */
export interface StockMonth {
  count: number;
  latest: (StockMovement & { product: Pick<Product, 'id' | 'name' | 'unit'> })[];
}

/** Movimentos do mês (AAAA-MM). Só para componentes de servidor. */
export const getStockMonth = (companyId: string, month: string) =>
  read<StockMonth>(`companies/${companyId}/stock-movements?month=${month}`);

/** Entrada, saída ou valor a pagar ou a receber achado pela busca geral. */
export interface FoundMovement {
  id: string;
  type: 'ENTRY' | 'TITLE';
  kind: CategoryKind;
  description: string;
  amount: string;
  /** Do pagamento ou do vencimento. */
  date: string;
  contact: string | null;
  /** Estornado ou cancelado. */
  cancelled: boolean;
}

/** De todos os meses, do mais novo para o mais antigo, até 50. Só para componentes de servidor. */
export const searchMovements = async (companyId: string, text: string) =>
  (await read<FoundMovement[]>(
    `companies/${companyId}/financial-search?${new URLSearchParams({ text })}`,
  )) ?? [];

/** Orçamentos de uma situação, do mais novo ao mais antigo. Só para componentes de servidor. */
export const getQuotes = async (companyId: string, status: Quote['status']) =>
  (await read<Quote[]>(`companies/${companyId}/quotes?status=${status}`)) ?? [];

const isUuid = (id: string) => /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);

/**
 * Turnos que começaram no mês (AAAA-MM) e os que ainda estão abertos, do mais novo para o mais
 * antigo. Só para componentes de servidor.
 */
export const getDriverShifts = async (companyId: string, month: string) =>
  (await read<DriverShift[]>(`companies/${companyId}/driver-shifts?month=${month}`)) ?? [];

/** Um turno, ou `null` se não existe nesta empresa. Só para componentes de servidor. */
export const getDriverShift = async (companyId: string, id: string) =>
  isUuid(id) ? read<DriverShift>(`companies/${companyId}/driver-shifts/${id}`, 404) : null;

/** A meta de quem dirige. Só para componentes de servidor. */
/** O dono do MEI e o dinheiro reservado para os encargos dele. Só para componentes de servidor. */
export const getOwnerRecord = cache((companyId: string) =>
  read<OwnerRecord>(`companies/${companyId}/owner-pay`),
);

/** As contas fixas sem o salário do dono, que a meta soma à parte. */
export async function getMonthlyBills(companyId: string) {
  const [bills, record] = await Promise.all([
    getRecurringTitles(companyId),
    getOwnerRecord(companyId),
  ]);
  return bills.filter(({ id }) => id !== record?.salaryTitle?.id);
}

export const getDriverGoal = (companyId: string) =>
  read<DriverGoal>(`companies/${companyId}/driver-goal`);

export const getProfitGoal = (companyId: string) =>
  read<ProfitGoal>(`companies/${companyId}/profit-goal`);

/** Um orçamento, ou `null` se não existe nesta empresa. Só para componentes de servidor. */
export const getQuote = async (companyId: string, id: string) =>
  isUuid(id) ? read<Quote>(`companies/${companyId}/quotes/${id}`, 404) : null;

/** Lançamentos do mês (AAAA-MM), ou `null` sem sessão. Só para componentes de servidor. */
export const getEntries = (companyId: string, month: string) =>
  read<EntriesMonth>(`companies/${companyId}/financial-entries?month=${month}`);

/**
 * Títulos em aberto ou, com `month` (AAAA-MM), os que vencem nele. Com `contactId`, só os desse
 * cliente ou fornecedor. Só para componentes de servidor.
 */
export const getTitles = (companyId: string, filter: { month?: string; contactId?: string } = {}) =>
  read<Titles>(`companies/${companyId}/financial-titles?${new URLSearchParams(filter)}`);

/** Transferências do mês (AAAA-MM), ou `null` sem sessão. Só para componentes de servidor. */
export const getTransfers = (companyId: string, month: string) =>
  read<Transfer[]>(`companies/${companyId}/financial-transfers?month=${month}`);

/** Linhas do mês ou, sem mês, as que faltam conferir. Só para componentes de servidor. */
export const getBankReview = (companyId: string, accountId: string, month?: string) =>
  read<BankReview>(
    `companies/${companyId}/bank-statements?${new URLSearchParams({ accountId, ...(month && { month }) })}`,
  );

/** Totais de um mês: o que entrou, o que saiu e a diferença. */
export interface MonthResult {
  month: string;
  income: string;
  expense: string;
  result: string;
}

/** O mesmo resultado, somado do primeiro ao último mês. Só para componentes de servidor. */
export const getPeriodResult = (companyId: string, { from, to }: Months) =>
  read<Result>(
    `companies/${companyId}/financial-result/period?${new URLSearchParams({ from, to })}`,
  );

/** Resultado de cada mês, em ordem. Só para componentes de servidor. */
export const getMonthResults = async (companyId: string, { from, to }: Months) =>
  (await read<MonthResult[]>(
    `companies/${companyId}/financial-result/months?${new URLSearchParams({ from, to })}`,
  )) ?? [];

/** Saldo de todas as contas em cada mês, em ordem. Só para componentes de servidor. */
export const getMonthBalances = async (companyId: string, { from, to }: Months) =>
  (await read<(Balance & { month: string })[]>(
    `companies/${companyId}/financial-cash-flow/months?${new URLSearchParams({ from, to })}`,
  )) ?? [];

/** Fluxo de caixa do mês (AAAA-MM), ou `null` sem sessão. Só para componentes de servidor. */
export const getCashFlow = (companyId: string, month: string) =>
  read<CashFlow>(`companies/${companyId}/financial-cash-flow?month=${month}`);

/** Resultado do mês (AAAA-MM), ou `null` sem sessão. Só para componentes de servidor. */
export const getResult = (companyId: string, month: string) =>
  read<Result>(`companies/${companyId}/financial-result?month=${month}`);

/** Receita bruta do ano, ou `null` sem sessão. Só para componentes de servidor. */
export const getGrossRevenue = (companyId: string, year: number) =>
  read<GrossRevenue>(`companies/${companyId}/gross-revenue?year=${year}`);

/**
 * Obrigações do MEI que vencem no ano ou, sem ele, todas até as que vencem em breve. Só para
 * componentes de servidor.
 */
export const getObligations = async (companyId: string, year?: number) =>
  (await read<Obligation[]>(
    `companies/${companyId}/mei-obligations${year ? `?year=${year}` : ''}`,
  )) ?? [];
