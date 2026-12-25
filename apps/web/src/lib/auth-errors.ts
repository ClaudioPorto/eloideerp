const MESSAGES: Record<string, string> = {
  ACCOUNT_RATE_LIMITED:
    'Muitas tentativas nesta conta. Aguarde 15 minutos ou redefina a senha para entrar agora.',
  INVALID_EMAIL: 'Informe um e-mail válido.',
  INVALID_EMAIL_OR_PASSWORD: 'E-mail ou senha incorretos.',
  EMAIL_NOT_VERIFIED: 'Confirme seu e-mail antes de entrar. Enviamos um novo link para você.',
  PASSWORD_TOO_SHORT: 'A senha precisa ter pelo menos 10 caracteres.',
  PASSWORD_TOO_LONG: 'A senha pode ter no máximo 128 caracteres.',
  INVALID_TOKEN: 'Este link não é válido ou já foi usado.',
  TOKEN_EXPIRED: 'Este link venceu.',
  SESSION_NOT_FRESH: 'Por segurança, saia da conta, entre de novo e ative em seguida.',
  PASSKEY_NOT_FOUND:
    'A entrada por digital, rosto ou PIN não vale mais neste aparelho. Entre com a senha e ative de novo.',
};

/** Converte a resposta de erro da API em uma mensagem para o usuário. */
export function authErrorMessage(status: number, code?: string): string {
  if (status === 429 && code !== 'ACCOUNT_RATE_LIMITED')
    return 'Muitas tentativas. Aguarde um minuto e tente de novo.';
  return (code && MESSAGES[code]) || 'Não foi possível concluir. Tente de novo em instantes.';
}
