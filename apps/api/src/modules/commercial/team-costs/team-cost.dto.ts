import { ApiProperty } from '@nestjs/swagger';
import { CollaboratorBond } from '../../../generated/prisma/enums.ts';
import { PAYROLL_REGIMES, type PayrollRegime } from './team-costs.service.ts';

class CollaboratorCost {
  @ApiProperty({ format: 'uuid' })
  collaboratorId!: string;

  @ApiProperty({ enum: CollaboratorBond, enumName: 'CollaboratorBond' })
  bond!: CollaboratorBond;

  @ApiProperty({ example: '1743.00', description: 'Despesas de todo mês com a pessoa' })
  salary!: string;

  @ApiProperty({ example: '0.00', description: 'Dos serviços concluídos nos últimos 30 dias' })
  commission!: string;

  @ApiProperty({ example: '145.25', description: 'Um doze avos' })
  thirteenth!: string;

  @ApiProperty({ example: '48.42', description: 'Terço de férias, um doze avos' })
  vacationBonus!: string;

  @ApiProperty({ example: '154.93' })
  fgts!: string;

  @ApiProperty({ example: '58.10', description: 'INSS pago pela empresa, sem o do empregado' })
  socialSecurity!: string;

  @ApiProperty({ example: '2149.70' })
  total!: string;
}

class PayrollRuleResponse {
  @ApiProperty({ example: '1743.00' })
  minimumWage!: string;

  @ApiProperty({ example: '8' })
  fgtsPercent!: string;

  @ApiProperty({ example: '3', description: 'INSS pago pela empresa' })
  employerPercent!: string;

  @ApiProperty()
  legalBasis!: string;

  @ApiProperty()
  sourceName!: string;

  @ApiProperty()
  sourceUrl!: string;
}

class NextPayrollRule {
  @ApiProperty({ format: 'date' })
  from!: string;

  @ApiProperty({ example: '1743.00' })
  minimumWage!: string;
}

export class TeamCostsResponse {
  @ApiProperty({ enum: PAYROLL_REGIMES, description: 'Em `UNSUPPORTED`, `items` vem vazio' })
  regime!: PayrollRegime;

  @ApiProperty({ description: 'Colaboradores CLT ativos' })
  employees!: number;

  @ApiProperty({ type: Number, nullable: true, description: 'Quantos um MEI pode ter' })
  maxEmployees!: number | null;

  @ApiProperty({ type: PayrollRuleResponse })
  rule!: PayrollRuleResponse;

  @ApiProperty({ type: NextPayrollRule, nullable: true, description: 'Se começa em até 60 dias' })
  next!: NextPayrollRule | null;

  @ApiProperty({ type: [CollaboratorCost] })
  items!: CollaboratorCost[];
}
