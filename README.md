# EloideERP

Gestão para microempreendedores individuais (MEI), em desenvolvimento.

**Estado atual:** Sprint 3 (SaaS e mobile), com o ambiente de testes hospedado, contratos e a primeira versão do app. Já pronto na Sprint 2 (Fiscal MEI): a receita bruta por mês e ano e o limite do MEI e o acompanhamento de obrigações, ainda sem revisão de contador. Na Sprint 1 (Financeiro): contas financeiras, categorias, receitas, despesas, clientes, fornecedores e colaboradores (com salário, comissão ou aluguel do espaço, e a estimativa dos encargos e do valor da hora), valores a pagar e a receber, orçamentos que viram venda, produtos e serviços, estoque com ficha técnica e pedidos de compra, conferência com o extrato do banco, fluxo de caixa e resultado por competência. Da fundação: ADRs, workspace, banco com isolamento entre clientes, contas de usuário (cadastro, entrada e recuperação de senha), cadastro da empresa com perfil de MEI por período e telas de início, empresa e conta. O painel resume esses números. O andamento está em [docs/BACKLOG.md](docs/BACKLOG.md).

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

**Já tinha o projeto?** Copie para o seu `.env` as variáveis novas do `.env.example` e rode `pnpm install` e `pnpm db:migrate`.

**Sem Docker:** pule `pnpm db:up`. No `.env`, deixe `SMTP_URL=` vazia, para que os e-mails apareçam no log da API, e coloque em `ADMIN_DATABASE_URL` o usuário e a senha do PostgreSQL instalado. Caracteres especiais na senha precisam ser codificados para URL; por exemplo, `@` vira `%40`.

| Endereço                              | O que é                   |
| ------------------------------------- | ------------------------- |
| http://localhost:3000                 | Web                       |
| http://localhost:3001/v1/health/ready | API e banco funcionando   |
| http://localhost:3001/docs            | Contrato da API (OpenAPI) |
| http://localhost:8025                 | Caixa de teste de e-mails |

## Comandos

| Comando                 | Função                                                                                                      |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- |
| `pnpm lint`             | ESLint e fronteiras entre módulos                                                                           |
| `pnpm typecheck`        | Verificação de tipos                                                                                        |
| `pnpm test`             | Testes unitários, sem banco                                                                                 |
| `pnpm test:integration` | API e isolamento entre clientes; exige banco migrado                                                        |
| `pnpm test:e2e`         | Navegador em 360 px, tablet e desktop, com regras WCAG AA; exige `pnpm build`, banco migrado e `pnpm db:up` |
| `pnpm db:check`         | Compara o banco migrado com `schema.prisma`                                                                 |
| `pnpm format`           | Formata os arquivos                                                                                         |

Antes do primeiro `test:e2e`, instale o navegador: `pnpm --filter @eloide/web exec playwright install chromium-headless-shell`.

Dois testes de integração descobrem sozinhos o que verificar. Uma tabela nova sem linhas de exemplo ou uma rota nova com identificador faz o teste falhar até ser incluída:

- `tenant-tables.integration.spec.ts`: em toda tabela de negócio, um tenant não lê, altera, apaga nem referencia dados de outro.
- `routes.integration.spec.ts`: toda rota fora da lista pública exige sessão e trata o identificador de outro tenant como inexistente.

Os testes de integração e de navegador criam usuários e tenants fictícios e não os apagam, porque a aplicação não tem permissão para isso. Use-os apenas em banco local.

## Estrutura

```text
apps/web    Next.js: interface, sem acesso ao banco
apps/api    NestJS: regras de negócio, API REST em /v1 e migrações
apps/mobile Apps Flutter: o de gestão e, em lib/driver, o oMotora, para quem dirige
docs/adr    Decisões de arquitetura
docs        Backlog, operação e inventário de dados pessoais
```

## App

O app usa a mesma API da web, pelo endereço do site. Depois da primeira entrada, também funciona sem internet: mostra os últimos dados, guarda os registros no aparelho e envia quando a conexão volta ([ADR-0008](docs/adr/0008-app-sem-internet.md)). Entrar e sair exigem internet. A conta e a empresa podem ser cadastradas no app ou no site; o cadastro passo a passo também exige internet. A senha é trocada no site. Clientes, fornecedores, contas financeiras, cartões e categorias podem ser cadastrados no app, a partir de um formulário, e são editados no site. No app, dá para trocar a conta, a categoria e o cliente ou fornecedor de um registro já enviado. Estornos, cancelamentos e mudanças em contas fixas também são feitos no site.

Quem marca "Lembrar minha senha" abre o app com a digital, o rosto ou o PIN do celular. No site, a mesma entrada é ativada no convite do painel ou em Conta. Como funciona: [ADR-0005](docs/adr/0005-autenticacao.md#senha-lembrada-e-biometria-seg-02-25122026).

**Para testar no celular:** abra https://eloideerp.vercel.app/app e baixe. O app acessa o ambiente de testes hospedado: use só dados fictícios.

- Depois de cada merge que muda `apps/mobile`, o CI publica o APK como uma [release](https://github.com/ClaudioPorto/eloideerp/releases), e a página passa a oferecer a versão nova em poucos minutos. Ela instala por cima da anterior.
- O oMotora sai na mesma release: [omotora.apk](https://github.com/ClaudioPorto/eloideerp/releases/latest/download/omotora.apk). A página `/app` oferece os dois.
- Para testar um PR antes do merge, abra a execução em Actions e baixe o artefato `eloideerp-android`, com os dois apps. Ele exige login no GitHub.
- A chave de assinatura (`apps/mobile/android/app/teste.p12`) é só de testes e está no repositório de propósito: qualquer pessoa pode assinar com ela. Instale apenas o que vier da página ou do CI. A chave de publicação será outra e nunca entra no Git.
- Se o repositório ficar privado, o download da página para de funcionar e o arquivo precisa ir para outro lugar.
- A partir de 2027, o Android deve exigir o [cadastro do desenvolvedor](https://developer.android.com/developer-verification) também para apps baixados fora das lojas.

**Para desenvolver**, instale o [Flutter 3.50.4](https://docs.flutter.dev/get-started) e, em `apps/mobile`:

```
flutter run --dart-define=SITE_URL=http://10.0.2.2:3000
```

- Para o oMotora no Android, use `ORG_GRADLE_PROJECT_motorista=true flutter run --target lib/driver/main.dart`. A variável troca o nome, o ícone e o identificador; sem ela, um app instala por cima do outro.
- `10.0.2.2` é o computador visto pelo emulador do Android. Sem `SITE_URL`, o app usa o ambiente hospedado.
- `flutter test` não precisa de rede. `flutter test test_live` conversa com a API de verdade e exige `pnpm dev` e `pnpm db:up`.
- O projeto do iOS existe, mas ainda não foi compilado nem testado: isso exige um Mac.

## Configuração

As variáveis da API estão em `.env.example`. `CNPJ_LOOKUP_URL` é a consulta que diz o nome e as atividades de um CNPJ: vazia, usa a Minha Receita; `off` desliga. Em produção, a API só inicia com `WEB_ORIGIN` em HTTPS, `AUTH_SECRET` próprio e `SMTP_URL`. O servidor web lê `API_URL`, por padrão `http://localhost:3001`; o valor precisa estar definido também no build. Na Vercel, sem `API_URL`, as telas de conta e os botões da página inicial ficam desativados.

## Ambiente de testes hospedado

Web e API ficam na Vercel, e o banco, no Supabase ([ADR-0007](docs/adr/0007-hospedagem.md)). Use só dados fictícios.

1. No Supabase, crie um projeto novo na região East US (North Virginia), a mesma da API e da web na fase de testes. Na criação, desligue a Data API.
2. Rode `pnpm db:setup:hosted`. Na primeira vez, ele cria o arquivo `.env.hospedagem`; preencha e rode de novo.
3. Na Vercel, no projeto da API (pasta `apps/api`), importe o arquivo `.env.vercel` em Settings > Environment Variables, só para Production, e publique de novo.
4. No projeto da web, defina `API_URL` com o endereço da API e publique de novo.

Rode o passo 2 de novo sempre que houver migração. Se você guardou o `.env.vercel`, a senha da API não muda, e o passo 3 não precisa ser repetido. Os arquivos `.env.*` têm senhas e ficam fora do Git.

### Backup e restauração

O plano gratuito do Supabase não faz backup. `pnpm db:backup:hosted` copia o banco para uma pasta com data em `backups/`, fora do Git. Precisa do Docker aberto ou do PostgreSQL instalado, na versão do servidor ou mais nova. Guarde uma cópia fora do computador: ela tem dados pessoais e não é cifrada.

Para restaurar, ou para levar os dados a um projeto em outra região:

1. Se o banco atual ainda responde, rode `pnpm db:backup:hosted`.
2. Crie um projeto novo no Supabase e troque o `ADMIN_DATABASE_URL` no `.env.hospedagem`.
3. Rode `pnpm db:setup:hosted --restaurar backups/<data>`. O comando só aceita um banco vazio e compara cada tabela com o backup.
4. Importe o `.env.vercel` de novo no projeto da API e publique.
5. Confira o site antes de apagar o projeto antigo.

As sessões não entram no backup: todos precisam entrar de novo. O que mudou depois do backup se perde.

### Alertas e retorno à versão anterior

O GitHub confere o ambiente a cada 30 minutos e abre uma issue quando algo falha. O que cada aviso quer dizer, como voltar à versão anterior e o que falta para a produção estão em [docs/operacao.md](docs/operacao.md).

## Licenças e cobrança

Quem cadastra a empresa usa todos os recursos durante o teste grátis, sem cartão. Depois, assina um plano, cobrado pelo Stripe, e a licença segue o pagamento. A decisão está na [ADR-0009](docs/adr/0009-cobranca-e-administracao.md), e como ligar a cobrança, em [docs/operacao.md](docs/operacao.md#cobrança-pelo-stripe).

Quem administra o EloideERP cuida dos clientes, das licenças, dos planos e dos dias de teste em `/admin`. Para dar essa permissão a uma conta que já existe:

```
pnpm admin:grant --email pessoa@exemplo.com
```

Com `--remover`, tira a permissão. Com `--hospedado`, usa o banco do `.env.hospedagem`.

No computador, a cobrança só liga com `STRIPE_SECRET_KEY` (de teste) e `STRIPE_WEBHOOK_SECRET` no `.env`. Para receber os avisos, use a [Stripe CLI](https://docs.stripe.com/stripe-cli): `stripe listen --forward-to localhost:3001/v1/stripe-notices` mostra o segredo.

O contrato define os recursos de um cliente e, se houver, o prazo. Também dá para defini-lo por comando:

```
pnpm contract:set --email pessoa@exemplo.com --recursos financeiro,fiscal --ate 2027-12-31
```

- O e-mail é o de quem cadastrou a empresa. Sem `--ate`, não há prazo.
- O cadastro da empresa entra em todo contrato. Para deixar só ele, use `--recursos nenhum`.
- O contrato vale na hora e substitui o anterior, que fica no histórico. Nenhum dado do cliente é apagado.
- O comando atua no banco local. Com `--hospedado`, usa o banco do `.env.hospedagem`.

A API não escreve no contrato: só o muda pela função `set_license` do banco, por uma assinatura ou por quem administra. Não use o comando em quem tem assinatura aberta. Ele não grava em `audit_event`, que registra ações de usuários; o histórico fica na tabela `contract`.

## Dados do cliente

Em Conta > Seus dados, o cliente baixa uma cópia do que está guardado e pede a exclusão. O pedido só é registrado: nada é apagado ainda. Para ver os pedidos em aberto, rode `pnpm deletion:list`; com `--hospedado`, usa o banco do `.env.hospedagem`. O que é guardado, as fontes e as perguntas para o advogado estão em [docs/dados-pessoais.md](docs/dados-pessoais.md).

Uma tabela de negócio nova precisa entrar em `exported-tables.ts`; um teste falha até isso.

## Acesso e auditoria

Cada rota da API declara o que exige com `@Access`; uma rota sem declaração é negada. Para dados de negócio, são três verificações separadas: a permissão do papel (`permissions.ts`), o recurso ligado para o cliente (`tenant_capability`) e o direito contratual (`tenant_entitlement`). O pedido de exclusão usa `capability: null`: exige a permissão, mas não o contrato, porque é um direito dado por lei. Ações sensíveis ficam em `audit_event`, que a aplicação não altera nem apaga. O cabeçalho `X-Request-Id` da resposta liga a requisição ao registro.

## Logs

Em produção, a API grava uma linha de JSON por registro, com o mesmo identificador de `X-Request-Id` e de `audit_event`. Cada requisição informa método, modelo da rota, resultado e duração. O endereço recebido, o corpo e a mensagem original de um erro ficam de fora, porque podem conter dados pessoais; do erro ficam o tipo, o código e as linhas de chamada. No desenvolvimento, o log é texto e mostra o erro inteiro.

## Dinheiro

Valores trafegam na API como texto, por exemplo `"1234.56"`, e ficam no banco como `DECIMAL(15,2)`. A decisão, com a regra de arredondamento, está na [ADR-0006](docs/adr/0006-dinheiro.md).

## Banco e isolamento

São dois papéis no PostgreSQL. `eloide_owner` é dono das tabelas e só executa migrações. `eloide_app` é usado pela API e obedece à RLS. Consultas de negócio passam sempre por `DatabaseService.withTenant`. O tenant vem da sessão, e o vínculo do usuário é conferido a cada requisição.

Para uma nova migração: edite `apps/api/prisma/schema.prisma`, rode `pnpm --filter @eloide/api db:migrate:dev --create-only --name <nome>` e acrescente ao SQL a RLS, as políticas e as permissões. Atualize também `latest-migration.ts`, que a API usa para perceber um banco desatualizado; um teste confere. A migração só acrescenta, para a [versão anterior continuar funcionando](docs/operacao.md#por-que-o-banco-não-volta). O motivo do isolamento está na [ADR-0003](docs/adr/0003-isolamento-multi-tenant.md).
