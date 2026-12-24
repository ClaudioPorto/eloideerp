import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.ts';
import { configureApp } from '../src/configure-app.ts';
import type { AppConfig } from '../src/shared/config/config.ts';
import { DatabaseService } from '../src/shared/database/database.service.ts';
import { type MailMessage, Mailer } from '../src/shared/mail/mailer.ts';
import { testConfig } from './test-config.ts';

/** Guarda as mensagens em memória, no lugar do SMTP. */
export class TestMailer extends Mailer {
  readonly messages: MailMessage[] = [];

  send(message: MailMessage): Promise<void> {
    this.messages.push(message);
    return Promise.resolve();
  }

  to(email: string): MailMessage[] {
    return this.messages.filter((message) => message.to === email);
  }
}

export interface TestApp {
  app: NestExpressApplication;
  config: AppConfig;
  database: DatabaseService;
  mailer: TestMailer;
}

/** `controllers` acrescenta rotas que só existem no teste. */
export async function startTestApp(
  options: { config?: Partial<AppConfig>; controllers?: (new () => unknown)[] } = {},
): Promise<TestApp> {
  const config = { ...testConfig(), ...options.config };
  const mailer = new TestMailer();
  const testing = await Test.createTestingModule({
    imports: [AppModule.forRoot(config)],
    controllers: options.controllers ?? [],
  })
    .overrideProvider(Mailer)
    .useValue(mailer)
    .compile();
  const app = testing.createNestApplication<NestExpressApplication>({ logger: false });
  await configureApp(app, config).init();
  return { app, config, mailer, database: app.get(DatabaseService) };
}
