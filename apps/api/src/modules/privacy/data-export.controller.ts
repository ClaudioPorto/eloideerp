import { Readable } from 'node:stream';
import { Controller, HttpCode, Inject, Post, StreamableFile } from '@nestjs/common';
import { ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Access } from '../../shared/http/access.ts';
import { todayInBrazil } from '../../shared/time/civil-date.ts';
import type { Identity } from '../identity/index.ts';
import { CurrentIdentity } from '../platform/index.ts';
import { DataExportService } from './data-export.service.ts';

const CHUNK = 64 * 1024;

@ApiTags('privacidade')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@Controller('data-export')
export class DataExportController {
  constructor(@Inject(DataExportService) private readonly exports: DataExportService) {}

  /**
   * Cópia de todos os dados da pessoa e dos clientes de que ela é dona. Exige só a sessão: o
   * direito aos próprios dados não depende de empresa, papel ou contrato.
   */
  @Post()
  @HttpCode(200)
  @Access('user')
  @ApiOkResponse({ schema: { type: 'object' }, description: 'Arquivo JSON' })
  async export(@CurrentIdentity() { userId }: Identity): Promise<StreamableFile> {
    const content = Buffer.from(await this.exports.export(userId));
    // Em partes: a Vercel recusa uma resposta inteira com mais de 4,5 MB.
    return new StreamableFile(Readable.from(chunks(content)), {
      type: 'application/json; charset=utf-8',
      disposition: `attachment; filename="eloideerp-dados-${todayInBrazil()}.json"`,
    });
  }
}

function* chunks(content: Buffer): Generator<Buffer> {
  for (let start = 0; start < content.length; start += CHUNK) {
    yield content.subarray(start, start + CHUNK);
  }
}
