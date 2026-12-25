import { Controller, Get, Inject, Logger, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { DatabaseService } from '../../../shared/database/database.service.ts';
import { Access } from '../../../shared/http/access.ts';

const HOUR = 60 * 60 * 1000;

class ServerErrorResponse {
  @ApiProperty({ type: String, format: 'date-time' })
  occurredAt!: Date;

  @ApiProperty()
  method!: string;

  @ApiProperty({ type: String, nullable: true, description: 'Modelo da rota, sem identificadores' })
  route!: string | null;

  @ApiProperty()
  status!: number;

  @ApiProperty({ format: 'uuid', description: 'O mesmo valor do cabeçalho X-Request-Id' })
  requestId!: string;
}

class ServerErrorsResponse {
  @ApiProperty({ description: 'Erros do servidor na última hora' })
  count!: number;

  @ApiProperty({ type: [ServerErrorResponse], description: 'Os dez mais recentes' })
  latest!: ServerErrorResponse[];
}

export class HealthResponse {
  @ApiProperty({ enum: ['ok'] })
  status!: 'ok';
}

@Access('public')
@ApiTags('health')
@Controller('health')
export class HealthController {
  readonly #logger = new Logger(HealthController.name);

  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /** O processo está no ar. */
  @Get('live')
  @ApiOkResponse({ type: HealthResponse })
  live(): HealthResponse {
    return { status: 'ok' };
  }

  /** A API consegue atender: o banco responde e tem as migrações de que o código precisa. */
  @Get('ready')
  @ApiOkResponse({ type: HealthResponse })
  @ApiServiceUnavailableResponse({ description: 'Banco de dados indisponível ou sem migração' })
  async ready(): Promise<HealthResponse> {
    try {
      await this.database.ping();
    } catch (error) {
      this.#logger.error('Banco de dados indisponível', error);
      throw new ServiceUnavailableException('Banco de dados indisponível');
    }
    // Sem permissão para ler o histórico, o banco é anterior à migração que a concede.
    if (!(await this.database.isMigrated().catch(() => false))) {
      this.#logger.error('Falta aplicar migração no banco de dados');
      throw new ServiceUnavailableException('Falta aplicar migração no banco de dados');
    }
    return { status: 'ok' };
  }

  /**
   * Erros do servidor na última hora. É pública para a verificação automática: não há dado de
   * cliente, e as rotas já são conhecidas.
   */
  @Get('errors')
  @ApiOkResponse({ type: ServerErrorsResponse })
  async errors(): Promise<ServerErrorsResponse> {
    const where = { occurredAt: { gte: new Date(Date.now() - HOUR) } };
    const [count, latest] = await Promise.all([
      this.database.operation.serverError.count({ where }),
      this.database.operation.serverError.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        take: 10,
      }),
    ]);
    return { count, latest };
  }
}
