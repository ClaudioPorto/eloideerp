import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { Capability } from '../../../generated/prisma/enums.ts';
import { todayInBrazil } from '../../../shared/time/civil-date.ts';
import { LICENSE_ORIGINS } from '../licenses/license.ts';
import { capabilitiesSchema } from '../plans/plan.dto.ts';
import { SubscriptionResponse, toSubscriptionResponse } from '../subscriptions/subscription.dto.ts';
import type { Customer, CustomerDetails, LicenseChange } from './customers.service.ts';

export const licenseChangeSchema: z.ZodType<LicenseChange> = z.object(
  {
    capabilities: capabilitiesSchema,
    lastDay: z.iso
      .date('Informe o último dia, ou deixe em branco.')
      .refine((day) => day >= todayInBrazil(), 'O último dia já passou.')
      .refine((day) => day < '2100-01-01', 'O último dia está longe demais.')
      .nullable(),
  },
  'Dados inválidos.',
);

export class LicenseChangeRequest {
  @ApiProperty({ enum: Capability, isArray: true })
  capabilities!: Capability[];

  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'Nulo não tem prazo' })
  lastDay!: string | null;
}

class LicenseResponse {
  @ApiProperty({ enum: LICENSE_ORIGINS })
  origin!: (typeof LICENSE_ORIGINS)[number];

  @ApiProperty({ enum: Capability, isArray: true })
  capabilities!: Capability[];

  @ApiProperty({ type: String, format: 'date-time' })
  validFrom!: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  validTo!: Date | null;
}

class CompanyNameResponse {
  @ApiProperty()
  legalName!: string;

  @ApiProperty({ type: String, nullable: true })
  tradeName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  cnpj!: string | null;
}

class CustomerOwnerResponse {
  @ApiProperty()
  name!: string;

  @ApiProperty({ format: 'email' })
  email!: string;
}

export class CustomerResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: CustomerOwnerResponse, nullable: true })
  owner!: CustomerOwnerResponse | null;

  @ApiProperty({ type: CompanyNameResponse, nullable: true })
  company!: CompanyNameResponse | null;

  @ApiProperty({ type: LicenseResponse, nullable: true, description: 'Nula se nada abre' })
  license!: LicenseResponse | null;

  @ApiProperty({ type: SubscriptionResponse, nullable: true })
  subscription!: SubscriptionResponse | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  deletionRequestedAt!: Date | null;
}

class PastContractResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: Capability, isArray: true })
  capabilities!: Capability[];

  @ApiProperty({ type: String, format: 'date-time' })
  validFrom!: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  validTo!: Date | null;

  @ApiProperty({ type: String, nullable: true, description: 'Nulo se foi definida à mão' })
  plan!: string | null;
}

export class CustomerDetailsResponse extends CustomerResponse {
  @ApiProperty({ type: [PastContractResponse] })
  contracts!: PastContractResponse[];
}

export function toCustomerResponse(customer: Customer): CustomerResponse {
  const { tenantId, createdAt, owner, company, license, subscription } = customer;
  return {
    id: tenantId,
    createdAt,
    owner,
    company: company && {
      legalName: company.legalName,
      tradeName: company.tradeName,
      cnpj: company.cnpj,
    },
    license: license && {
      origin: license.origin,
      capabilities: license.capabilities,
      validFrom: license.validFrom,
      validTo: license.validTo,
    },
    subscription: subscription && toSubscriptionResponse(subscription),
    deletionRequestedAt: customer.deletionRequestedAt,
  };
}

export const toCustomerDetails = (customer: CustomerDetails): CustomerDetailsResponse => ({
  ...toCustomerResponse(customer),
  contracts: customer.contracts,
});
