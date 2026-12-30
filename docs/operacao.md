# Operação

O que fazer quando algo falha no ambiente hospedado e o que falta para abrir a produção.

## Alertas

A cada 30 minutos, o GitHub confere o site, a tela de entrada, a API com o banco e os erros da última hora ([monitor.yml](../.github/workflows/monitor.yml)). Se algo falhar em três tentativas:

1. Abre uma issue com o rótulo `fora-do-ar`, atribuída ao dono do repositório. O GitHub avisa por e-mail, conforme as [preferências de notificação](https://github.com/settings/notifications).
2. Atualiza a mesma issue enquanto a falha durar, sem mandar outro e-mail.
3. Fecha a issue quando tudo volta.

Para conferir na hora, abra Actions > Monitor > Run workflow, ou rode `node apps/api/scripts/check-hosted.ts`.

Limites:

- A falha pode levar mais de 30 minutos para aparecer: o GitHub às vezes atrasa as execuções.
- Em repositório público, o GitHub desliga a verificação após 60 dias sem atividade. Em repositório privado, ela gasta cerca de 1.440 minutos por mês da cota do plano.
- A issue é pública, como o repositório. Ela mostra rotas e identificadores de requisição, nunca dados de clientes.
- Falhas só do navegador, ou de uma tela depois da entrada sem erro na API, não são percebidas.

Os erros do servidor (5xx) ficam na tabela `operation.server_error` por 30 dias, sem mensagem, usuário ou empresa. `GET /v1/health/errors` mostra os da última hora.

## O que cada falha quer dizer

| Aviso                                       | Causa provável                              | O que fazer                                                                                                                    |
| ------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Falta aplicar migração no banco de dados    | O merge saiu antes de atualizar o banco     | Na `main` atualizada, rode `pnpm db:setup:hosted`                                                                              |
| Banco de dados indisponível                 | Supabase pausado ou fora do ar              | No painel do Supabase, retome o projeto; veja também https://status.supabase.com                                               |
| Página ou API não responde, ou responde 5xx | Publicação com defeito ou Vercel fora do ar | Se começou depois de um merge, [volte à versão anterior](#voltar-à-versão-anterior); veja também https://www.vercel-status.com |
| Erros na última hora                        | Defeito em uma rota                         | Procure o identificador nos logs da API na Vercel, que duram uma hora; se for depois de um merge, volte à versão anterior      |

## Voltar à versão anterior

Site e API são dois projetos na Vercel: volte **os dois**, para não misturar versões. O banco não volta.

1. No projeto [eloideerp-api](https://vercel.com/claudioportos-projects/eloideerp-api), em Production Deployment, escolha **Instant Rollback** e confirme.
2. Repita no projeto [eloideerp](https://vercel.com/claudioportos-projects/eloideerp).
3. Em Actions > Monitor > Run workflow, confira se tudo voltou.
4. Corrija em um PR. **Depois de voltar, a Vercel para de publicar a `main` sozinha.**
5. Com a correção publicada e testada, escolha **Manage** em cada projeto, promova a publicação nova e confirme. Isso também religa a publicação automática.

No plano gratuito, só dá para voltar à publicação imediatamente anterior. Para ir mais longe, reverta os merges em um PR.

### Por que o banco não volta

A versão anterior precisa funcionar com o banco novo. Por isso, uma migração só acrescenta. Para remover ou renomear uma coluna, são dois PRs: o primeiro para de usar, e o segundo, depois de publicado o primeiro, remove. É a mesma regra que permite atualizar o banco antes do merge.

**Exceção:** a migração `20261230230000_pessoas` (COM-07) renomeia tabelas, porque nesta fase só há dados de teste. A versão anterior não funciona com ela: faça o merge logo depois de atualizar o banco e, se algo falhar, corrija em um PR em vez de voltar.

Se uma migração estragar dados, use o backup: [Backup e restauração](../README.md#backup-e-restauração).

### Ensaio

- **Em 25/12/2026, no computador de desenvolvimento:** o código anterior (PR 27) rodou com o banco já migrado para esta versão. Passaram 408 dos 409 testes de integração. O que falhou é a lista de tabelas do backup, que o código antigo não conhece: use sempre o comando de backup da versão mais nova.
- **Na Vercel:** ainda não ensaiado, porque troca o que está no ar.

Para repetir quando um PR tiver migração: aplique-a no banco local, abra a `main` em outra pasta com `git worktree add ../anterior origin/main`, copie o `.env`, e rode `pnpm install` e `pnpm test:integration` lá.

## O que falta para abrir a produção

Decisões de Claudio:

- [ ] Hospedagem paga. O plano gratuito da Vercel proíbe uso comercial, e o do Supabase pausa e não faz backup ([ADR-0007](adr/0007-hospedagem.md))
- [ ] Região do banco, da API e da web; a preferência é o Brasil
- [ ] Domínio próprio, exigido também para mandar e-mail a clientes
- [ ] Planos, preços e fornecedor de cobrança, ou abertura sem cobrança (COB-01)

Revisões de profissionais:

- [ ] Contador: avisos e cálculos fiscais ([fontes e limites](BACKLOG.md#sprint-2--fiscal-mei))
- [ ] Advogado: guarda e exclusão de dados, termos de uso e política de privacidade ([perguntas](dados-pessoais.md#perguntas-para-o-advogado))

Técnico:

- [ ] Ambiente de produção separado do de testes, com banco e segredos próprios
- [ ] Backup automático, cifrado e em outro fornecedor, com uma restauração ensaiada
- [ ] Retorno à versão anterior ensaiado na Vercel
- [ ] Exclusão definitiva dos dados, depois da revisão jurídica
- [ ] Limite de tentativas conferido a partir de duas redes (ADR-0007, prova 3)
- [ ] App testado em aparelho e publicado com assinatura definitiva, se entrar na abertura
- [x] Alerta de falha do site, da API, do banco e de migração pendente
- [x] Plano de retorno escrito e testado com o banco local

## Fontes

Consultadas em 25/12/2026: [Instant Rollback da Vercel](https://vercel.com/docs/instant-rollback), [agendamento do GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) e [pausa de projetos do Supabase](https://supabase.com/docs/guides/platform/free-project-pausing).
