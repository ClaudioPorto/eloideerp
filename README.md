# EloideERP

Gestão para microempreendedores individuais (MEI), em desenvolvimento.

**Estado atual:** Sprint 0. Prontos: F0-01 (ADRs), F0-02 (workspace) e F0-03 (banco e migrações). Ainda não há cadastro, login nem telas do sistema. O andamento está em [docs/BACKLOG.md](docs/BACKLOG.md).

## Pré-requisitos

- [Node.js 26 LTS](https://nodejs.org/)
- pnpm: `npm install --global pnpm@12.30.1`
- PostgreSQL 18: pelo Docker Desktop **ou** instalado na máquina

## Primeira execução

No Windows (PowerShell):

```powershell
Copy-Item .env.example .env
pnpm install
pnpm db:up
pnpm db:setup
pnpm db:migrate
pnpm dev
```

No Linux ou macOS, troque a primeira linha por `cp .env.example .env`.

**Sem Docker:** pule `pnpm db:up` e, no `.env`, coloque em `ADMIN_DATABASE_URL` o usuário e a senha do PostgreSQL instalado. Caracteres especiais na senha precisam ser codificados para URL; por exemplo, `@` vira `%40`.

| Endereço                              | O que é                   |
| ------------------------------------- | ------------------------- |
| http://localhost:3000                 | Web                       |
| http://localhost:3001/v1/health/ready | API e banco funcionando   |
| http://localhost:3001/docs            | Contrato da API (OpenAPI) |

## Comandos

| Comando                 | Função                                                    |
| ----------------------- | --------------------------------------------------------- |
| `pnpm lint`             | ESLint e fronteiras entre módulos                         |
| `pnpm typecheck`        | Verificação de tipos                                      |
| `pnpm test`             | Testes unitários, sem banco                               |
| `pnpm test:integration` | API e isolamento entre clientes; exige banco migrado      |
| `pnpm test:e2e`         | Navegador em 360 px, tablet e desktop; exige `pnpm build` |
| `pnpm db:check`         | Compara o banco migrado com `schema.prisma`               |
| `pnpm format`           | Formata os arquivos                                       |

Antes do primeiro `test:e2e`, instale o navegador: `pnpm --filter @eloide/web exec playwright install chromium-headless-shell`.

Os testes de integração criam registros de tenants fictícios e não os apagam, porque a aplicação não tem permissão para excluir tenants. Use-os apenas em banco local.

## Estrutura

```text
apps/web    Next.js: interface, sem acesso ao banco
apps/api    NestJS: regras de negócio, API REST em /v1 e migrações
docs/adr    Decisões de arquitetura
```

## Banco e isolamento

São dois papéis no PostgreSQL. `eloide_owner` é dono das tabelas e só executa migrações. `eloide_app` é usado pela API e obedece à RLS. Consultas de negócio passam sempre por `DatabaseService.withTenant`.

Para uma nova migração: edite `apps/api/prisma/schema.prisma`, rode `pnpm --filter @eloide/api db:migrate:dev --create-only --name <nome>` e acrescente ao SQL a RLS, as políticas e as permissões. O motivo está na [ADR-0003](docs/adr/0003-isolamento-multi-tenant.md).
