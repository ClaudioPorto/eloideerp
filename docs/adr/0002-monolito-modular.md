# ADR-0002: Monólito modular com web e API separadas

- Status: **Aceita** por Claudio em 23/12/2026
- Data: 2026-12-23
- Decisão relacionada: D1

## Contexto

O EloideERP começa pelo MEI e deve crescer para ME, EPP e empresas maiores sem reescrever o núcleo. Um app Flutter está previsto para a Sprint 3 e consumirá a mesma API. O projeto nasce do zero.

## Decisão

Um único repositório com dois aplicativos:

- `apps/web`: Next.js com App Router. Não acessa o banco.
- `apps/api`: NestJS, com REST versionada em `/v1` e contrato OpenAPI. Concentra as regras de negócio.

A API é um monólito modular. Cada domínio (Platform, Enterprise, Financial, Fiscal, Commercial, Billing) é um módulo:

- Um módulo só usa outro pelo serviço que ele expõe, nunca pelas tabelas.
- As dependências têm direção única: Platform ← Enterprise ← Financial ← Fiscal. Commercial (orçamentos, desde a COM-02, e produtos, serviços, estoque e compras) depende de Financial, e Fiscal e Commercial não se conhecem. Billing depende de Platform.
- Uma regra de lint no CI impede importações internas entre módulos.
- Módulos e pastas só são criados quando têm código.

## Alternativas

| Alternativa     | Por que não                                                                |
| --------------- | -------------------------------------------------------------------------- |
| Tudo no Next.js | Mais barato de operar, mas a API do app móvel teria de ser separada depois |
| Microsserviços  | Custo operacional alto e transações difíceis, sem necessidade comprovada   |

## Consequências

- Uma transação pode envolver mais de um módulo, o que simplifica o cadastro atômico (F0-05).
- São dois processos para publicar e monitorar.
- Redis, mensageria e outbox ficam de fora até existir um requisito que os justifique.

## Revisar quando

O app móvel sair dos planos, ou um módulo precisar escalar ou ser publicado separadamente.
