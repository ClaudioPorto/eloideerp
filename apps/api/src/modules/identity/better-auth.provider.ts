import { randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { passkey } from '@better-auth/passkey';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import { APP_CONFIG, type AppConfig } from '../../shared/config/config.ts';
import { DatabaseService } from '../../shared/database/database.service.ts';
import { keepAliveUntil } from '../../shared/http/keep-alive.ts';
import { type MailMessage, Mailer } from '../../shared/mail/mailer.ts';
import {
  existingAccountMail,
  passkeyAddedMail,
  passwordResetMail,
  verificationMail,
} from './identity-mails.ts';
import { type Identity, IdentityProvider, type PersonalData } from './identity-provider.ts';
import { ACCOUNT_RULE, SignInLimit } from './sign-in-limit.ts';

/** Preenchido pelo controller com o IP já validado; o valor enviado pelo cliente é descartado. */
export const CLIENT_IP_HEADER = 'x-eloide-client-ip';

const ONE_HOUR = 60 * 60;
const ONE_DAY = 24 * ONE_HOUR;

function createAuth(
  config: AppConfig,
  database: DatabaseService,
  logger: Logger,
  send: (message: MailMessage) => Promise<void>,
  runInBackground: (task: Promise<unknown>) => void,
) {
  const origin = config.WEB_ORIGIN;
  const limit = new SignInLimit(database.identity.rateLimit, config.AUTH_SECRET);
  const signInEmail = ({ path, body }: { path: string; body: unknown }): string | undefined => {
    const email = path === '/sign-in/email' && (body as { email?: unknown } | undefined)?.email;
    return typeof email === 'string' ? email : undefined;
  };
  return betterAuth({
    appName: 'EloideERP',
    baseURL: origin,
    basePath: '/v1/auth',
    secret: config.AUTH_SECRET,
    trustedOrigins: [origin],
    telemetry: { enabled: false },
    logger: {
      level: 'error',
      log: (_level, message) => {
        if (config.NODE_ENV !== 'test') logger.error(message);
      },
    },
    database: prismaAdapter(database.identity, { provider: 'postgresql', transaction: true }),
    emailAndPassword: {
      enabled: true,
      // Com a confirmação obrigatória, o cadastro responde igual para e-mail novo ou existente.
      requireEmailVerification: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: ONE_HOUR,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, token }) => send(passwordResetMail(origin, user.email, token)),
      onPasswordReset: async ({ user }) => {
        await limit.reset(user.email);
        // Quem troca a senha por suspeita precisa tirar todos os acessos, não só as sessões.
        await database.identity.passkey.deleteMany({ where: { userId: user.id } });
      },
      onExistingUserSignUp: ({ user }) => send(existingAccountMail(origin, user.email)),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      expiresIn: ONE_HOUR,
      sendVerificationEmail: ({ user, token }) => send(verificationMail(origin, user.email, token)),
    },
    session: {
      // Prazo fixo: depois de sete dias é preciso entrar de novo, mesmo com uso diário.
      expiresIn: 7 * ONE_DAY,
      disableSessionRefresh: true,
      // Com cache no cookie, uma sessão revogada continuaria aceita por algum tempo.
      cookieCache: { enabled: false },
      additionalFields: {
        activeTenantId: { type: 'string', required: false, input: false },
      },
    },
    verification: { storeIdentifier: 'hashed' },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 60,
      // O padrão (3 a cada 10 s) barra quem erra a senha em sequência e permite mais por hora.
      customRules: {
        '/sign-in/email': { window: 60, max: 10 },
        // Não é uma rota. A biblioteca apaga registros mais antigos que a maior janela daqui.
        '/limite-por-conta': ACCOUNT_RULE,
      },
    },
    hooks: {
      before: createAuthMiddleware(async (context) => {
        const email = signInEmail(context);
        if (email && !(await limit.allow(email))) {
          throw new APIError('TOO_MANY_REQUESTS', {
            code: 'ACCOUNT_RATE_LIMITED',
            message: 'Muitas tentativas nesta conta.',
          });
        }
      }),
      after: createAuthMiddleware(async (context) => {
        const email = signInEmail(context);
        if (email && context.context.newSession) await limit.reset(email);
        const added =
          context.path === '/passkey/verify-registration' &&
          !(context.context.returned instanceof Error);
        const user = context.context.session?.user;
        if (added && user) runInBackground(send(passkeyAddedMail(origin, user.email)));
      }),
    },
    plugins: [
      passkey({
        rpID: new URL(origin).hostname,
        rpName: 'EloideERP',
        origin,
        // Só o próprio aparelho, sempre com digital, rosto ou PIN: a chave substitui a senha.
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          residentKey: 'required',
          userVerification: 'required',
        },
        advanced: { webAuthnChallengeCookie: 'passkey_challenge' },
      }),
    ],
    advanced: {
      cookiePrefix: 'eloide',
      // Explícito porque a biblioteca desliga esta verificação quando detecta testes.
      disableOriginCheck: false,
      useSecureCookies: origin.startsWith('https:'),
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      database: { generateId: () => randomUUID() },
      // O e-mail sai depois da resposta: o tempo não revela se a conta existe.
      backgroundTasks: { handler: runInBackground },
    },
  });
}

@Injectable()
export class BetterAuthProvider extends IdentityProvider implements OnApplicationShutdown {
  readonly #logger = new Logger(BetterAuthProvider.name);
  readonly #pending = new Set<Promise<unknown>>();
  readonly #auth: ReturnType<typeof createAuth>;
  readonly #handler: ReturnType<typeof toNodeHandler>;

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(Mailer) private readonly mailer: Mailer,
  ) {
    super();
    this.#auth = createAuth(
      config,
      database,
      this.#logger,
      (message) => this.#send(message),
      (task) => {
        const tracked = task.finally(() => this.#pending.delete(tracked));
        this.#pending.add(tracked);
        keepAliveUntil(tracked);
      },
    );
    this.#handler = toNodeHandler(this.#auth);
  }

  async authenticate(headers: IncomingHttpHeaders): Promise<Identity | null> {
    const result = await this.#auth.api.getSession({ headers: fromNodeHeaders(headers) });
    if (!result) return null;
    const { session, user } = result;
    return {
      sessionId: session.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      activeTenantId: session.activeTenantId ?? null,
    };
  }

  async setActiveTenant(sessionId: string, tenantId: string): Promise<void> {
    await this.database.identity.session.update({
      where: { id: sessionId },
      data: { activeTenantId: tenantId },
    });
  }

  personalData(userId: string): Promise<PersonalData> {
    return this.database.identity.user.findUniqueOrThrow({
      where: { id: userId },
      // Lista fechada: uma coluna nova só sai daqui se for incluída.
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        image: true,
        createdAt: true,
        updatedAt: true,
        accounts: { select: { providerId: true, createdAt: true, updatedAt: true } },
        passkeys: { select: { name: true, createdAt: true } },
        sessions: {
          select: { ipAddress: true, userAgent: true, createdAt: true, expiresAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    return this.#handler(request, response);
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.allSettled(this.#pending);
  }

  async #send(message: MailMessage): Promise<void> {
    try {
      await this.mailer.send(message);
    } catch (error) {
      this.#logger.error(`Falha ao enviar e-mail: ${message.subject}`, error);
    }
  }
}
