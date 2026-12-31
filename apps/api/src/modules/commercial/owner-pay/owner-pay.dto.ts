import { ApiProperty } from '@nestjs/swagger';

const MONEY = { example: '272.73', description: 'Para separar em cada mês' };

export class SalaryChargesResponse {
  @ApiProperty(MONEY)
  thirteenth!: string;

  @ApiProperty({ ...MONEY, description: 'O mês parado e mais um terço, por mês' })
  vacation!: string;

  @ApiProperty({ type: String, nullable: true, example: '92.15', description: 'Nulo fora do MEI' })
  das!: string | null;

  @ApiProperty({ ...MONEY, description: 'Só os encargos, sem o salário' })
  total!: string;
}

export class SalaryResponse extends SalaryChargesResponse {
  @ApiProperty({ example: '3000.00', description: 'Do cadastro da empresa' })
  salary!: string;
}
