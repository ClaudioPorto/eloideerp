import type { MailMessage } from '../../shared/mail/mailer.ts';

const link = (origin: string, path: string, token: string) =>
  `${origin}${path}?token=${encodeURIComponent(token)}`;

export function verificationMail(origin: string, to: string, token: string): MailMessage {
  return {
    to,
    subject: 'Confirme seu e-mail no EloideERP',
    text: [
      'Para concluir o cadastro no EloideERP, confirme seu e-mail:',
      link(origin, '/confirmar-email', token),
      'O link vale por 1 hora. Se você não fez este cadastro, ignore esta mensagem.',
    ].join('\n\n'),
  };
}

export function passwordResetMail(origin: string, to: string, token: string): MailMessage {
  return {
    to,
    subject: 'Redefina sua senha do EloideERP',
    text: [
      'Recebemos um pedido para trocar a senha da sua conta. Para continuar, acesse:',
      link(origin, '/redefinir-senha', token),
      'O link vale por 1 hora e só pode ser usado uma vez. Se você não fez o pedido, ignore esta mensagem: sua senha continua a mesma.',
    ].join('\n\n'),
  };
}

/** Avisa o dono da conta, para que ele perceba se não foi ele. */
export function passkeyAddedMail(origin: string, to: string): MailMessage {
  return {
    to,
    subject: 'Entrada com biometria ativada no EloideERP',
    text: [
      'Um aparelho passou a entrar na sua conta com digital, rosto ou PIN, sem a senha.',
      `Para ver ou remover aparelhos, acesse ${origin}/conta.`,
      `Se não foi você, troque a senha em ${origin}/esqueci-senha. Isso remove todos os aparelhos e encerra as sessões.`,
    ].join('\n\n'),
  };
}

/** Enviado no lugar de avisar na tela que o e-mail já tem conta. */
export function existingAccountMail(origin: string, to: string): MailMessage {
  return {
    to,
    subject: 'Você já tem uma conta no EloideERP',
    text: [
      'Alguém tentou criar uma conta com este e-mail, mas ela já existe. Para entrar, acesse:',
      `${origin}/entrar`,
      `Se não lembra a senha, redefina em ${origin}/esqueci-senha. Se não foi você, ignore esta mensagem.`,
    ].join('\n\n'),
  };
}
