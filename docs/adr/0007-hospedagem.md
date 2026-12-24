# ADR-0007: Hospedagem de teste na Vercel com banco no Supabase

- Status: **Aceita** por Claudio em 24/12/2026 para a API, o banco e o e-mail, em modo de teste. A produção continua em aberto
- Data: 2026-12-24
- Alterada em 24/12/2026: na fase de testes, API e web rodam perto do banco, fora do Brasil

## Contexto

A web já está na Vercel, mas a API e o banco só rodam localmente. Por isso, entrar e criar conta ainda não funcionam no site. O projeto exige:

- Node.js 26 e PostgreSQL.
- Dois papéis no banco, sendo o da aplicação sem `BYPASSRLS` (ADR-0003).
- Servidores no Brasil, de preferência: menos latência e menos transferência internacional de dados pessoais.

## Decisão

- **API e web:** Vercel, plano gratuito, no leste dos Estados Unidos (`iad1`), perto do banco. São dois projetos ligados ao mesmo repositório.
- **Banco:** Supabase, plano gratuito, no projeto já criado por Claudio. É usado só como PostgreSQL: a Data API e o Supabase Auth não são usados. O login continua no Better Auth (ADR-0005).
- **E-mail:** Resend, plano gratuito. Sem domínio próprio, só o dono da conta recebe as mensagens, então só essa pessoa consegue criar acesso.
- **Só dados fictícios.** O ambiente é de teste e não recebe clientes.

## Limites do plano gratuito

| Serviço  | Limite                                                                             |
| -------- | ---------------------------------------------------------------------------------- |
| Supabase | Pausa após uma semana sem uso, 500 MB, sem backup automático, dois projetos ativos |
| Vercel   | Só uso pessoal e não comercial; uma hora de logs                                   |

Antes do primeiro cliente, os dois precisam de plano pago: Vercel Pro (US$ 20 por mês) e Supabase Pro (a partir de US$ 25 por mês, com backup diário guardado por 7 dias). A restauração para um momento exato custa mais US$ 100 por mês no Supabase. A abertura da produção será decidida à parte.

## Como fica

- `pnpm db:setup:hosted` cria os papéis, aplica as migrações, confere o isolamento e grava as variáveis da API em um arquivo local. As senhas não passam pelo repositório nem pela conversa do projeto.
- A API entra no banco com `eloide_app` pelo pooler por transação, e as migrações usam `eloide_owner` em conexão de sessão. O papel administrador do Supabase nunca vai para a Vercel.
- A conexão é cifrada e confere o certificado do servidor.
- O comando se recusa a usar um banco que já tenha tabelas de outro sistema.
- O Supabase usa PostgreSQL 17; a documentação consultada não oferece a versão 18, do ambiente local. Por isso, o CI testa as duas, em vez da versão única prevista na ADR-0004.

## Backup

- `pnpm db:backup:hosted` usa o `pg_dump` e grava, do mesmo instante, o número de linhas e um resumo do conteúdo de cada tabela. A restauração recalcula os dois e falha se houver diferença.
- A cópia inclui permissões, políticas e o histórico de migrações, mas não senhas do banco, sessões nem códigos temporários. Os papéis são criados de novo na restauração.
- **Perda máxima:** tudo o que mudou desde o último backup. Ele é manual, o que só serve para dados fictícios.
- **Tempo medido** em 24/12/2026, entre dois bancos locais que imitam o Supabase: 1 s com 62 mil linhas e 10 s com 562 mil. Pela internet demora mais; falta medir com o Supabase.
- Na produção, o backup precisa ser automático, cifrado e guardado em outro fornecedor.

## A provar no ambiente hospedado

| Prova                                                                                                   | Resultado em 24/12/2026                                                                                         |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 1. Cadastro, confirmação de e-mail, entrada e saída funcionam pelo site                                 | Provado: teste de Claudio, com entrada e saída nos logs                                                         |
| 2. O isolamento entre clientes vale com o papel real                                                    | Provado: `pnpm db:setup:hosted` só gera as variáveis se o papel da API, sem cliente definido, não enxergar nada |
| 3. O limite de tentativas usa o IP de quem acessa, embora a web chame a API por outro projeto da Vercel | Em parte: bloqueou na 11ª tentativa; falta provar que outra rede não é bloqueada junto                          |
| 4. Nenhuma resposta da API fica em cache                                                                | Provado nas rotas testadas: `cache-control: no-store` e `x-vercel-cache: MISS`                                  |
| 5. O e-mail sai mesmo depois de a resposta ter sido enviada                                             | Provado: Claudio recebeu a confirmação e entrou                                                                 |

## Região na fase de testes

O plano era usar São Paulo, mas o projeto do Supabase foi criado em outra região, e Claudio decidiu mantê-lo durante o desenvolvimento. Cada tela faz várias consultas em sequência, então a distância entre a API e o banco pesa mais do que a distância até o usuário. Por isso, a API e a web foram para perto do banco.

| API                    | Consulta mais simples ao banco, com a conexão aberta |
| ---------------------- | ---------------------------------------------------- |
| São Paulo (`gru1`)     | 116 e 126 ms                                         |
| Leste dos EUA (`iad1`) | 5 e 6 ms                                             |

Os 5 ms indicam que o banco está em `us-east-1`. Com dados fictícios, não há transferência internacional de dados de clientes. Na produção, a preferência continua sendo o Brasil, com banco, API e web na mesma região.

## Alternativas

| Alternativa                  | Custo inicial por mês                  | Por que não agora                                                                                |
| ---------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Neon no lugar do Supabase    | Gratuito; em produção, cerca de US$ 20 | Era a recomendação, por ter PostgreSQL 18 e restauração mais barata; Claudio escolheu o Supabase |
| Google Cloud Run e Cloud SQL | US$ 38 só pelo banco `g1-small`        | Não tem opção gratuita e exige mais operação                                                     |
| Fly.io                       | A partir de US$ 4                      | Vai fechar São Paulo entre janeiro e março de 2027                                               |
| Render e Railway             | Não comparado                          | Não têm região na América do Sul                                                                 |

## Consequências

- A Vercel e o Supabase operam os dados. Antes de receber dados reais, os contratos e a eventual transferência internacional precisam de análise jurídica (LGPD e [Resolução CD/ANPD 19/2024](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-19-de-23-de-agosto-de-2024)).
- A região do banco não muda depois de criada.
- A API continua um servidor NestJS comum, e o banco, PostgreSQL comum. Trocar de fornecedor não exige reescrever o código.

## Revisar quando

For a hora de abrir a produção, ou o plano gratuito atrapalhar os testes.

## Fontes

Consultadas em 24/12/2026:

- Vercel: [plano gratuito](https://vercel.com/docs/plans/hobby), [plano Pro](https://vercel.com/docs/plans/pro-plan), [NestJS](https://vercel.com/docs/frameworks/backend/nestjs), [Node.js](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions), [cabeçalhos](https://vercel.com/docs/headers/request-headers) e [cache em rewrites](https://vercel.com/docs/rewrites)
- Supabase: [preços](https://supabase.com/pricing), [regiões](https://supabase.com/docs/guides/platform/regions), [conexões](https://supabase.com/docs/guides/database/connecting-to-postgres), [TLS](https://supabase.com/docs/guides/platform/ssl-enforcement) e [versões](https://supabase.com/docs/guides/platform/migrating-and-upgrading-projects)
- [Planos do Neon](https://neon.com/docs/introduction/plans)
- [Fechamento de regiões da Fly.io](https://fly.io/changelog/2027-region-consolidation.md)
- Regiões do [Render](https://render.com/docs/regions) e do [Railway](https://docs.railway.com/deployments/regions)
- [Preço do Cloud SQL em São Paulo](https://www.bytebase.com/dbcost/cloudsql/instance/db-g1-small.md) (fonte secundária)
