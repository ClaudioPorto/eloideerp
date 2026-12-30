import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  CnpjRegistry,
  type RegistryAnswer,
} from '../src/modules/enterprise/activities/cnpj-registry.ts';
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

/** No lugar da consulta externa. Por padrão, todo CNPJ é de um taxista, que usa o sistema inteiro. */
export class TestCnpjRegistry extends CnpjRegistry {
  answer: RegistryAnswer = { status: 'found', codes: ['4923001'] };

  activitiesOf(): Promise<RegistryAnswer> {
    return Promise.resolve(this.answer);
  }
}

export interface TestApp {
  app: NestExpressApplication;
  config: AppConfig;
  database: DatabaseService;
  mailer: TestMailer;
  registry: TestCnpjRegistry;
}

/** `controllers` acrescenta rotas que só existem no teste. */
export async function startTestApp(
  options: { config?: Partial<AppConfig>; controllers?: (new () => unknown)[] } = {},
): Promise<TestApp> {
  const config = { ...testConfig(), ...options.config };
  const mailer = new TestMailer();
  const registry = new TestCnpjRegistry();
  const testing = await Test.createTestingModule({
    imports: [AppModule.forRoot(config)],
    controllers: options.controllers ?? [],
  })
    .overrideProvider(Mailer)
    .useValue(mailer)
    .overrideProvider(CnpjRegistry)
    .useValue(registry)
    .compile();
  const app = testing.createNestApplication<NestExpressApplication>({ logger: false });
  await configureApp(app, config).init();
  return { app, config, mailer, registry, database: app.get(DatabaseService) };
}
