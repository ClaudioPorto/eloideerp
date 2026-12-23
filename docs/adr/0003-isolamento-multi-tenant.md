# ADR-0003: Banco compartilhado com isolamento por RLS

- Status: **Aceita** por Claudio em 23/12/2026
- Data: 2026-12-23
- Decisão relacionada: D2

## Contexto

Um vazamento de dados entre clientes é o risco mais grave do produto. O modelo precisa ser barato para muitos MEIs e resistir a um filtro esquecido no código.

## Decisão

Um banco PostgreSQL compartilhado, com duas camadas de proteção: autorização na API e Row-Level Security (RLS) no banco.

1. Toda tabela de negócio tem `tenant_id` obrigatório.
2. Chaves estrangeiras entre tabelas de negócio são compostas e incluem `tenant_id`.
3. Toda tabela de negócio usa `ENABLE` e `FORCE ROW LEVEL SECURITY`, com política em `USING` e `WITH CHECK`.
4. A API conecta com um papel que não é dono das tabelas, não é superusuário e não tem `BYPASSRLS`. As migrações usam outro papel.
5. O tenant vem da sessão autenticada e é definido em cada transação com `set_config('app.tenant_id', <id>, true)`. Sem valor definido, nenhuma linha é visível.
6. `tenantId` enviado pelo cliente nunca concede acesso.

A hierarquia é Tenant → Organization → Company → Establishment. O cadastro do MEI cria os quatro níveis em uma transação, e a interface mostra apenas "sua empresa".

Tabelas globais, como usuários e catálogos, não têm `tenant_id`. Cada uma precisa de justificativa e de regra de acesso própria.

## Alternativas

| Alternativa            | Por que não                     |
| ---------------------- | ------------------------------- |
| Só filtro no código    | Um filtro esquecido vaza dados  |
| Um esquema por cliente | Migrações repetidas por cliente |
| Um banco por cliente   | Custo alto para o público MEI   |

## Consequências

- Toda consulta de negócio roda dentro de uma transação com escopo.
- As políticas são SQL escrito nas migrações.
- Verificações de unicidade e de chave estrangeira ignoram a RLS. Índices únicos de negócio incluem `tenant_id` para não revelar dados de outro cliente.

## Testes obrigatórios

- Leitura, alteração e exclusão por identificador de outro tenant.
- Inserção e atualização com `tenant_id` de outro tenant.
- Referência cruzada entre tenants recusada pelo banco.
- Consulta sem tenant definido retorna zero linhas.
- Conexão reutilizada do pool não mantém o tenant anterior.
- Os testes usam o papel real da aplicação.

## Fonte

https://www.postgresql.org/docs/current/ddl-rowsecurity.html
