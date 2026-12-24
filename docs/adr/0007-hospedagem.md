# ADR-0007: Hospedagem da API, do banco e do e-mail

- Status: **Proposta**; aguarda aprovação de Claudio
- Data: 2026-12-24

## Contexto

A web já está na Vercel, mas a API e o banco só rodam localmente. Por isso, entrar e criar conta ainda não funcionam no site. O projeto exige:

- Node.js 26 e PostgreSQL 18, a versão usada nos testes.
- Dois papéis no banco, sendo o da aplicação sem `BYPASSRLS` (ADR-0003).
- Servidores no Brasil, de preferência: menos latência e menos transferência internacional de dados pessoais.
- Restauração do banco para um momento anterior.
- Pouca operação manual e custo baixo no início.

## Proposta

- **API:** Vercel, na região de São Paulo (`gru1`), no mesmo repositório da web.
- **Banco:** Neon, PostgreSQL 18, na região de São Paulo (`aws-sa-east-1`).
- **E-mail:** Resend, por SMTP, que a API já usa.
- **Dois ambientes separados:** homologação, só com dados fictícios, e produção.

A homologação vem primeiro. A produção só abre quando os itens de produção da Sprint 3 estiverem prontos.

## Custo estimado

Em dólares por mês, sem impostos. Preços consultados em 24/12/2026.

| Item                               | Homologação | Produção no início |
| ---------------------------------- | ----------- | ------------------ |
| Vercel (Hobby e depois Pro)        | 0           | 20                 |
| Neon (Free e depois Launch)        | 0           | cerca de 20        |
| Resend (até 3.000 e-mails por mês) | 0           | 0                  |
| **Total**                          | **0**       | **cerca de 40**    |

- O Pro da Vercel inclui US$ 20 de uso, que deve cobrir a API com poucos clientes. É uma estimativa, ainda sem medição.
- O valor do Neon supõe 0,25 CU ligada o mês todo (730 h × 0,25 × US$ 0,106 = US$ 19,35) e 1 GB. O histórico para restauração custa US$ 0,20 por GB.
- O plano Hobby é só para uso pessoal e não comercial. O Pro é necessário antes do primeiro cliente.
- O Resend gratuito limita a 100 e-mails por dia. Acima disso, US$ 20 por mês.

## Alternativas

| Alternativa                  | Custo inicial por mês                        | Por que não agora                                                                               |
| ---------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Google Cloud Run e Cloud SQL | US$ 38 só pelo banco `g1-small`              | Fica em São Paulo e é a melhor saída se a Vercel não servir; exige mais configuração e operação |
| Supabase no lugar do Neon    | US$ 25; restauração por minuto, mais US$ 100 | Tem mais do que o projeto usa, e a consulta não confirmou PostgreSQL 18                         |
| Fly.io                       | A partir de US$ 4                            | Vai fechar São Paulo: as cargas mudam para a Califórnia entre janeiro e março de 2027           |
| Render e Railway             | Não comparado                                | Não têm região na América do Sul                                                                |

## A provar na homologação

Se um destes pontos falhar, a decisão volta para discussão.

1. A API NestJS inicia e atende na Vercel com Node.js 26.
2. `eloide_app`, criado por SQL no Neon, não tem `BYPASSRLS`, e os testes de isolamento passam com ele.
3. O limite de tentativas usa o IP real do cliente. A Vercel sobrescreve `X-Forwarded-For`, e a web chama a API por outro projeto; é preciso conferir qual IP chega.
4. Nenhuma resposta da API fica em cache na CDN.
5. As migrações rodam com `eloide_owner` por conexão direta, sem expor a credencial à API.
6. Um banco é restaurado para um momento anterior, e o tempo é medido.

## Consequências

- A Vercel e o Neon passam a ser operadores de dados pessoais. Os contratos e a eventual transferência internacional precisam de análise jurídica (LGPD e [Resolução CD/ANPD 19/2024](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-19-de-23-de-agosto-de-2024)), mesmo com servidores no Brasil.
- A região do banco não muda depois de criada; trocar exige migrar os dados.
- A API continua um servidor NestJS comum, e o banco, PostgreSQL comum. Sair de um dos dois não exige reescrever o código.
- A Vercel permite juntar web e API em um só projeto (Services), mas isso ainda é beta. Usamos dois projetos.

## Revisar quando

O custo passar de US$ 150 por mês, a API precisar de tarefas longas, ou um dos fornecedores sair de São Paulo.

## Fontes

Consultadas em 24/12/2026:

- Vercel: [preços em São Paulo](https://vercel.com/docs/pricing/regional-pricing/gru1), [plano Pro](https://vercel.com/docs/plans/pro-plan), [NestJS](https://vercel.com/docs/frameworks/backend/nestjs), [Node.js](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions), [cabeçalhos](https://vercel.com/docs/headers/request-headers), [cache em rewrites](https://vercel.com/docs/rewrites) e [Services](https://vercel.com/docs/services)
- Neon: [planos](https://neon.com/docs/introduction/plans), [regiões](https://neon.com/docs/introduction/regions) e [compatibilidade](https://neon.com/docs/reference/compatibility)
- [Preços do Resend](https://resend.com/pricing) e [do Supabase](https://supabase.com/pricing)
- [Fechamento de regiões da Fly.io](https://fly.io/changelog/2027-region-consolidation.md)
- Regiões do [Render](https://render.com/docs/regions) e do [Railway](https://docs.railway.com/deployments/regions)
- [Preço do Cloud SQL em São Paulo](https://www.bytebase.com/dbcost/cloudsql/instance/db-g1-small.md) (fonte secundária)
