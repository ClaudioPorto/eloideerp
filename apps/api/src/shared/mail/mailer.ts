import { Inject, Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { APP_CONFIG, type AppConfig } from '../config/config.ts';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export abstract class Mailer {
  abstract send(message: MailMessage): Promise<void>;
}

/** Envia por SMTP. Sem SMTP_URL, o que só ocorre fora de produção, mostra a mensagem no log. */
@Injectable()
export class SmtpMailer extends Mailer {
  readonly #logger = new Logger(SmtpMailer.name);
  readonly #transport: Transporter | undefined;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super();
    if (config.SMTP_URL) this.#transport = createTransport(config.SMTP_URL);
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.#transport) {
      this.#logger.warn(`E-mail não enviado (SMTP_URL vazia): ${message.subject}\n${message.text}`);
      return;
    }
    await this.#transport.sendMail({ from: this.config.MAIL_FROM, ...message });
  }
}
