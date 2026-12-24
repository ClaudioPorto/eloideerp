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

## Alternativas

| Alternativa           | Por que não                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| Serviço gerenciado    | Reduz a responsabilidade de segurança, mas deixa dados pessoais com terceiro e pode custar por usuário |
| Implementação própria | Toda a segurança ficaria por nossa conta                                                               |

## Consequências

- Atualizações de segurança da biblioteca precisam ser acompanhadas.
- Será preciso um serviço de envio de e-mail antes da produção. Localmente, as mensagens ficam em uma caixa de teste.
- O login do app Flutter será validado na Sprint 3.
