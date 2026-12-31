import { ApiProperty, PickType } from '@nestjs/swagger';
import { z } from 'zod';
import { Prisma } from '../../../generated/prisma/client.ts';
import { CollaboratorBond } from '../../../generated/prisma/enums.ts';
import { lineSchema, optionalLineSchema } from '../../../shared/http/line-schema.ts';
import { positiveOrZeroMoneySchema } from '../../../shared/money/money.ts';
import {
  CONTACT_ROLES,
  type ContactChange,
  type ContactCreation,
  type ContactRole,
  MAX_NAME,
  type OwnerData,
  type SupplierData,
} from './contacts.service.ts';
import { parseDocument } from './document.ts';

const MAX_EMAIL = 254;
const MAX_SPECIALTY = 60;

/** Texto que pode ficar vazio. `parse` devolve o que gravar, ou `null` se for inválido. */
const optionalText = (message: string, parse: (value: string) => string | null) =>
  z
    .string(message)
    .trim()
    .nullable()
    .transform((value, context) => {
      if (!value) return null;
      const parsed = parse(value);
      if (parsed === null) context.addIssue({ code: 'custom', message });
      return parsed;
    });

/** Com DDD e sem o código do país. */
function parsePhone(value: string): string | null {
  const digits = value.replace(/^\+55|[\s().-]/g, '');
  return /^\d{10,11}$/.test(digits) ? digits : null;
}

function parseEmail(value: string): string | null {
  return value.length <= MAX_EMAIL && z.email().safeParse(value).success ? value : null;
}

const name = lineSchema(MAX_NAME, `Informe o nome, com até ${MAX_NAME} caracteres.`);
const document = optionalText('CPF ou CNPJ inválido. Confira os caracteres.', parseDocument);
const email = optionalText('E-mail inválido.', parseEmail);
const phone = optionalText('Telefone inválido. Informe com o DDD.', parsePhone);
const minOrder = positiveOrZeroMoneySchema(
  'Informe o pedido mínimo em reais, com até duas casas decimais, ou deixe em branco.',
).nullable();
const freight = positiveOrZeroMoneySchema(
  'Informe o frete em reais, com até duas casas decimais, ou deixe em branco.',
).nullable();
const specialty = optionalLineSchema(
  MAX_SPECIALTY,
  `Diga o que a pessoa faz, com até ${MAX_SPECIALTY} caracteres.`,
);
const RATE_MESSAGE = 'Informe a comissão em porcentagem, maior que 0 e até 100, como 40 ou 12.5.';
const commissionRate = z
  .string(RATE_MESSAGE)
  .regex(/^\d{1,3}(\.\d{1,2})?$/, RATE_MESSAGE)
  .transform((value) => new Prisma.Decimal(value))
  .refine((rate) => rate.gt(0) && rate.lte(100), RATE_MESSAGE)
  .nullable();
const bond = z.enum(CollaboratorBond, 'Vínculo inválido.').nullable();
const rentedSpace = optionalLineSchema(
  MAX_SPECIALTY,
  `Diga o que a pessoa aluga, com até ${MAX_SPECIALTY} caracteres.`,
);
const role = z.boolean('Informe se é cliente, fornecedor ou colaborador.');

/** Uma lista só. Sem dizer qual, clientes e fornecedores, como o app espera. */
export const contactListSchema = z
  .object({ role: z.enum(CONTACT_ROLES, 'Lista inválida.').optional() }, 'Lista inválida.')
  .transform(({ role }): ContactRole[] => (role ? [role] : ['customer', 'supplier']));

export const newContactSchema: z.ZodType<ContactCreation> = z.object(
  {
    id: z.uuid('Identificador inválido.').optional(),
    name,
    document: document.default(null),
    email: email.default(null),
    phone: phone.default(null),
    minOrder: minOrder.default(null),
    freight: freight.default(null),
    isCustomer: role.default(true),
    isSupplier: role.default(true),
    isCollaborator: role.default(false),
    specialty: specialty.default(null),
    bond: bond.default(null),
    commissionRate: commissionRate.default(null),
    rentedSpace: rentedSpace.default(null),
  },
  'Dados inválidos.',
);

/** Só o que uma nota traz do fornecedor. */
export const newSupplierSchema: z.ZodType<SupplierData> = z.object(
  {
    name,
    document: document.default(null),
    email: email.default(null),
    phone: phone.default(null),
  },
  'Informe o nome do fornecedor.',
);

const CPF_MESSAGE = 'Informe o seu CPF. Confira os números.';

/** O dono do MEI, com os dados de pessoa física. */
export const ownerSchema: z.ZodType<OwnerData> = z.object(
  {
    name,
    document: z
      .string(CPF_MESSAGE)
      .transform((value) => parseDocument(value) ?? '')
      .refine((value) => value.length === 11, CPF_MESSAGE),
    phone: phone.default(null),
    specialty: specialty.default(null),
  },
  'Informe os seus dados.',
);

export const contactChangeSchema: z.ZodType<ContactChange> = z
  .object(
    {
      name: name.optional(),
      document: document.optional(),
      email: email.optional(),
      phone: phone.optional(),
      minOrder: minOrder.optional(),
      freight: freight.optional(),
      isCustomer: role.optional(),
      isSupplier: role.optional(),
      isCollaborator: role.optional(),
      specialty: specialty.optional(),
      bond: bond.optional(),
      commissionRate: commissionRate.optional(),
      rentedSpace: rentedSpace.optional(),
      archived: z.boolean('Informe se está arquivado.').optional(),
    },
    'Dados inválidos.',
  )
  .refine(
    (change) => Object.values(change).some((value) => value !== undefined),
    'Informe o que mudar.',
  );

const DOCUMENT = {
  type: String,
  nullable: true,
  required: false,
  example: '52998224725',
  description: 'CPF ou CNPJ, com ou sem pontuação. O CNPJ pode ter letras',
};
const EMAIL = { type: String, nullable: true, required: false, maxLength: MAX_EMAIL };
const PHONE = {
  type: String,
  nullable: true,
  required: false,
  example: '11987654321',
  description: 'Com DDD',
};

const MIN_ORDER = {
  type: String,
  nullable: true,
  required: false,
  example: '150.00',
  description: 'Fornecedor: menor valor de compra que aceita',
};
const FREIGHT = {
  type: String,
  nullable: true,
  required: false,
  example: '20.00',
  description: 'Fornecedor: quanto cobra para entregar uma compra',
};
const IS_CUSTOMER = { required: false, description: 'Aparece na lista de clientes' };
const IS_SUPPLIER = { required: false, description: 'Aparece na lista de fornecedores' };
const IS_COLLABORATOR = { required: false, description: 'Aparece na lista de colaboradores' };
const SPECIALTY = {
  type: String,
  nullable: true,
  required: false,
  maxLength: MAX_SPECIALTY,
  example: 'Cabeleireira',
  description: 'Colaborador: o que a pessoa faz',
};

const BOND = {
  enum: CollaboratorBond,
  enumName: 'CollaboratorBond',
  nullable: true,
  required: false,
  description:
    'Colaborador: empregado CLT, terceiro que recebe comissão ou terceiro que aluga um espaço',
};
const COMMISSION_RATE = {
  type: String,
  nullable: true,
  required: false,
  example: '40',
  description: 'Percentual do valor de cada serviço. Obrigatório em `COMMISSION`',
};
const RENTED_SPACE = {
  type: String,
  nullable: true,
  required: false,
  maxLength: MAX_SPECIALTY,
  example: 'Cadeira de corte',
  description: 'O que a pessoa aluga, em `SPACE_RENTAL`',
};

export class NewContactRequest {
  @ApiProperty({
    format: 'uuid',
    required: false,
    description: 'Gerado por quem envia: repetir o pedido com o mesmo `id` não duplica',
  })
  id?: string;

  @ApiProperty({ maxLength: MAX_NAME })
  name!: string;

  @ApiProperty(DOCUMENT)
  document?: string | null;

  @ApiProperty(EMAIL)
  email?: string | null;

  @ApiProperty(PHONE)
  phone?: string | null;

  @ApiProperty(MIN_ORDER)
  minOrder?: string | null;

  @ApiProperty(FREIGHT)
  freight?: string | null;

  @ApiProperty(IS_CUSTOMER)
  isCustomer?: boolean;

  @ApiProperty(IS_SUPPLIER)
  isSupplier?: boolean;

  @ApiProperty(IS_COLLABORATOR)
  isCollaborator?: boolean;

  @ApiProperty(SPECIALTY)
  specialty?: string | null;

  @ApiProperty(BOND)
  bond?: CollaboratorBond | null;

  @ApiProperty(COMMISSION_RATE)
  commissionRate?: string | null;

  @ApiProperty(RENTED_SPACE)
  rentedSpace?: string | null;
}

export class NewSupplierRequest extends PickType(NewContactRequest, [
  'name',
  'document',
  'email',
  'phone',
]) {}

export class OwnerRequest extends PickType(NewContactRequest, ['name', 'phone', 'specialty']) {
  @ApiProperty({ example: '52998224725', description: 'CPF, com ou sem pontuação' })
  document!: string;
}

/** Só muda o que vier. Texto vazio ou nulo apaga o documento, o e-mail ou o telefone. */
export class ContactChangeRequest {
  @ApiProperty({ maxLength: MAX_NAME, required: false })
  name?: string;

  @ApiProperty(DOCUMENT)
  document?: string | null;

  @ApiProperty(EMAIL)
  email?: string | null;

  @ApiProperty(PHONE)
  phone?: string | null;

  @ApiProperty(MIN_ORDER)
  minOrder?: string | null;

  @ApiProperty(FREIGHT)
  freight?: string | null;

  @ApiProperty(IS_CUSTOMER)
  isCustomer?: boolean;

  @ApiProperty(IS_SUPPLIER)
  isSupplier?: boolean;

  @ApiProperty(IS_COLLABORATOR)
  isCollaborator?: boolean;

  @ApiProperty(SPECIALTY)
  specialty?: string | null;

  @ApiProperty(BOND)
  bond?: CollaboratorBond | null;

  @ApiProperty(COMMISSION_RATE)
  commissionRate?: string | null;

  @ApiProperty(RENTED_SPACE)
  rentedSpace?: string | null;

  @ApiProperty({ required: false, description: 'Falso reativa' })
  archived?: boolean;
}

export class ContactResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true, description: 'CPF ou CNPJ, sem pontuação' })
  document!: string | null;

  @ApiProperty({ type: String, nullable: true })
  email!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Só números, com DDD' })
  phone!: string | null;

  @ApiProperty({ ...MIN_ORDER, required: true })
  minOrder!: string | null;

  @ApiProperty({ ...FREIGHT, required: true })
  freight!: string | null;

  @ApiProperty({ ...IS_CUSTOMER, required: true })
  isCustomer!: boolean;

  @ApiProperty({ ...IS_SUPPLIER, required: true })
  isSupplier!: boolean;

  @ApiProperty({ ...IS_COLLABORATOR, required: true })
  isCollaborator!: boolean;

  @ApiProperty({ ...SPECIALTY, required: true })
  specialty!: string | null;

  @ApiProperty({ ...BOND, required: true })
  bond!: CollaboratorBond | null;

  @ApiProperty({ ...COMMISSION_RATE, required: true })
  commissionRate!: string | null;

  @ApiProperty({ ...RENTED_SPACE, required: true })
  rentedSpace!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty()
  archived!: boolean;
}
