import { Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../../shared/database/database.service.ts';

/** Quem administra o EloideERP. A permissão é dada e tirada por `pnpm admin:grant`. */
@Injectable()
export class PlatformAdminsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async includes(userId: string): Promise<boolean> {
    return (await this.database.operation.platformAdmin.count({ where: { userId } })) > 0;
  }
}
