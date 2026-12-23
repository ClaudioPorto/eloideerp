import { Controller, Get, Inject, Logger, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { DatabaseService } from '../../../shared/database/database.service.ts';
import { Access } from '../../../shared/http/access.ts';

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

  /** A API consegue atender, inclusive com acesso ao banco. */
  @Get('ready')
  @ApiOkResponse({ type: HealthResponse })
  @ApiServiceUnavailableResponse({ description: 'Banco de dados indisponível' })
  async ready(): Promise<HealthResponse> {
    try {
      await this.database.ping();
    } catch (error) {
      this.#logger.error('Banco de dados indisponível', error);
      throw new ServiceUnavailableException('Banco de dados indisponível');
    }
    return { status: 'ok' };
  }
}
