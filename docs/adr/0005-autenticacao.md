# ADR-0005: Autenticação com Better Auth na API

- Status: **Aceita** por Claudio em 23/12/2026
- Data: 2026-12-23
- Decisão relacionada: D4

## Contexto

A F0-04 exige identidade na Sprint 0, embora o roadmap deixe a escolha do fornecedor para a Sprint 3.

## Decisão

Usar a biblioteca Better Auth dentro da API, com usuários e sessões no nosso PostgreSQL.

- A biblioteca cuida somente de identidade e sessão. Tenant, membership, papéis e permissões são do módulo Platform.
- O restante do código depende de uma interface própria de identidade, não da biblioteca.
- Sessões na web usam cookie `HttpOnly`, `Secure` e `SameSite`, e podem ser revogadas.
- Entrada e recuperação de senha têm limite de tentativas e não revelam se o e-mail existe.

## Condição para aceitar em definitivo

A integração com o NestJS ainda não foi testada. A F0-04 começa por uma prova que deve demonstrar cadastro, entrada, saída, revogação e recuperação de senha. Se falhar, esta ADR volta para discussão antes de o trabalho continuar.

## Resultado da prova (F0-04, 23/12/2026)

Os cinco fluxos funcionam com Better Auth 1.7, NestJS 12 e Prisma 7. Estão em `apps/api/test/identity.integration.spec.ts` e, no navegador, em `apps/web/e2e/acesso.spec.ts`. Como ficou:

- A web chama a API por `/api`, na mesma origem. O cookie não é compartilhado com outros sites.
- A confirmação do e-mail é obrigatória. Sem ela, o cadastro revelaria quais e-mails já têm conta.
- A sessão dura sete dias, sem renovação, e é lida no banco a cada requisição. A revogação vale na hora.
- Só as rotas listadas em `identity.controller.ts` são publicadas.
- As tabelas ficam no schema `identity`, sem `tenant_id`: a mesma pessoa pode participar de vários tenants.

As tentativas de entrada são limitadas por IP (10 por minuto) e por conta (20 a cada 15 minutos, somando todos os IPs). Entrar ou redefinir a senha zera a contagem da conta.

Limite conhecido: quem conhece um e-mail pode errar a senha de propósito e impedir novas entradas naquela conta por até 15 minutos de cada vez. Quem já está dentro não é afetado, e redefinir a senha libera a entrada. Em produção, o proxy de entrada precisa definir `X-Forwarded-For`, descartando o valor do cliente, e `TRUST_PROXY` precisa listar os proxies.

## O app (MOB-01, 24/12/2026)

O app usa as mesmas rotas e a mesma sessão da web, sem mudança na API:

- Ele chama a API pelo endereço do site (`/api/v1`) e envia o cookie da sessão, que é o único que aproveita da resposta.
- O cookie fica no Keychain do iOS ou é cifrado com uma chave do Keystore do Android, fora do backup do aparelho. A senha só é guardada se a pessoa pedir (SEG-02, abaixo).
- A sessão também dura sete dias. Sair encerra a sessão no servidor; por isso, sair exige internet.
- Uma sessão recusada pela API apaga o cookie do aparelho e volta para a entrada.

A prova está em `apps/mobile/test_live/api_test.dart`, contra a API de verdade: conta sem confirmação, senha errada, entrada, lançamento repetido sem duplicar, resumo, saída e recusa do cookie antigo.

Um token no cabeçalho `Authorization` foi descartado: seria um segundo tipo de credencial para proteger, com o mesmo efeito.

## Senha lembrada e biometria (SEG-02, 25/12/2026)

Pedido de Claudio em 25/12/2026, para o site e o app. A sessão continua com sete dias, sem renovação; o que muda é como entrar de novo.

**No site**, com chaves de acesso (passkeys), pelo plugin oficial do Better Auth:

- A digital, o rosto ou o PIN são conferidos pelo aparelho. O servidor guarda só uma chave pública, em `identity.passkey`.
- Só vale o autenticador do próprio aparelho, sempre com a confirmação da pessoa: a chave substitui a senha.
- Ativar exige ter entrado nas últimas 24 horas e avisa por e-mail. Redefinir a senha remove todas as chaves.
- "Lembrar de mim" vem marcado, como já era: sete dias. Desmarcado, a sessão acaba ao fechar o navegador ou em um dia. O site lembra só o e-mail; quem guarda a senha é o navegador, se a pessoa aceitar.
- A chave vale para o domínio em que foi criada. **Quando o site mudar para o domínio próprio, todos precisam ativar de novo.**

**No app**, com a confirmação do sistema (`local_auth`):

- Se a pessoa marcar "Lembrar minha senha", o e-mail e a senha ficam no mesmo armazenamento cifrado do cookie, fora do backup. Isso muda a regra anterior, de nunca guardar a senha.
- O app passa a pedir a confirmação ao abrir e depois de cinco minutos fora dele. Com a sessão vencida, a mesma confirmação entra com a senha lembrada.
- Sem bloqueio de tela no celular, nada é oferecido. A senha recusada pela API é apagada.
- Sair mantém a senha lembrada; desligar em Conta apaga.

Limite conhecido: a trava é do app, e a senha não está presa à biometria no Keystore. Em um celular adulterado (root), quem controla o sistema pode ler a senha, como já podia ler o cookie.

As chaves de acesso não foram usadas no app porque o Android exige ligar o site à assinatura do app, e a assinatura de testes é pública: qualquer pessoa poderia criar um app aceito como o nosso. Com a assinatura definitiva, vale reavaliar, porque a senha deixaria de ser guardada.

## Alternativas

| Alternativa           | Por que não                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| Serviço gerenciado    | Reduz a responsabilidade de segurança, mas deixa dados pessoais com terceiro e pode custar por usuário |
| Implementação própria | Toda a segurança ficaria por nossa conta                                                               |

## Consequências

- Atualizações de segurança da biblioteca precisam ser acompanhadas.
- Será preciso um serviço de envio de e-mail antes da produção. Localmente, as mensagens ficam em uma caixa de teste.
- O login do app Flutter foi validado na Sprint 3; veja abaixo.
