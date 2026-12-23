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

## Alternativas

| Alternativa           | Por que não                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| Serviço gerenciado    | Reduz a responsabilidade de segurança, mas deixa dados pessoais com terceiro e pode custar por usuário |
| Implementação própria | Toda a segurança ficaria por nossa conta                                                               |

## Consequências

- Atualizações de segurança da biblioteca precisam ser acompanhadas.
- Será preciso um serviço de envio de e-mail antes da produção. Localmente, as mensagens ficam em uma caixa de teste.
- O login do app Flutter será validado na Sprint 3.
