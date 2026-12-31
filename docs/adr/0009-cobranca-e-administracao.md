# ADR-0009: Cobrança pelo Stripe e administração dos clientes

- Status: **Proposta**. Claudio escolheu o Stripe, os preços e o teste grátis em 31/12/2026; o resto desta decisão é aceito com o merge da COB-01
- Data: 2026-12-31

## Contexto

O EloideERP é um SaaS. Claudio pediu para gerenciar os cadastros, controlar as licenças e cobrar pelo Stripe. A licença já existia (SAA-01), mas só mudava por um comando, e a API não tinha como ler mais de um cliente por vez ([ADR-0003](0003-isolamento-multi-tenant.md)).

Ele definiu: 90 dias grátis, um plano mensal de R$ 49,90 e um anual de R$ 479,00, pago à vista.

## Decisão

### Cobrança

- **O Stripe é a fonte da verdade da assinatura; o banco guarda uma cópia.** O pagamento, a troca de cartão, os recibos e o cancelamento acontecem nas páginas do Stripe. O EloideERP nunca vê o número do cartão.
- **O aviso do Stripe não é usado como dado.** `POST /v1/stripe-notices` confere a assinatura do aviso, lê a situação atual no Stripe e grava. Por isso, avisos repetidos ou fora de ordem não estragam nada.
- **A licença segue a assinatura.** Em dia, em teste ou com pagamento atrasado, os recursos do plano ficam abertos. Sem pagamento, pausada ou encerrada, a licença que veio dela acaba. Nada é apagado.
- **Os planos nascem na tela de administração** e são criados no Stripe pela API. Os recursos e a frequência não mudam depois; um preço novo só vale para assinaturas novas.
- Sem as duas chaves do Stripe, a cobrança fica desligada e o resto funciona.

### Teste grátis

- Não pede cartão e não passa pelo Stripe: é o prazo da licença inicial. Vale para os cadastros novos; quem já usava continua sem prazo.
- Quem assina antes do fim só é cobrado depois dele. O Stripe exige que faltem pelo menos dois dias; com menos, a cobrança é na hora.
- Os dias ficam no banco e mudam pela tela.

### Administração

- Quem administra está em `operation.platform_admin`. Só um comando de quem opera o banco (`pnpm admin:grant`) dá ou tira essa permissão; a API só a lê.
- **O banco decide o que quem administra vê.** Políticas próprias, só de leitura, abrem o cadastro, a licença, a assinatura e o pedido de exclusão de todos os clientes. Lançamentos, contatos e o resto do negócio deles continuam fechados.
- **Exceção à regra “o tenant vem da sessão”:** para mudar uma licença, o cliente vem do endereço. A API só abre o escopo dele depois de o banco confirmar a permissão, e a mudança vai para a auditoria.
- A licença só muda pela função `set_license`, que a API pode chamar e que age no cliente da transação. A API continua sem permissão de escrever em `contract` e `tenant_entitlement`.
- Enquanto há assinatura, a licença não muda à mão: os dois se desencontrariam.

## Alternativas

| Alternativa                                          | Por que não                                                                                               |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Teste grátis do próprio Stripe                       | Exigiria criar uma assinatura para cada cadastro, antes de a pessoa querer pagar                          |
| Consultar o Stripe a cada acesso                     | O sistema pararia junto com o Stripe                                                                      |
| Papel do banco que ignora a RLS para a administração | Um erro mostraria o negócio de todos os clientes                                                          |
| Anual em 12 vezes no cartão                          | O Stripe não oferece parcelamento no cartão para contas do Brasil; Claudio escolheu à vista em 31/12/2026 |

## Consequências

- O Stripe recebe o nome da empresa, o e-mail de quem assina e o identificador do cliente ([dados pessoais](../dados-pessoais.md)).
- Se um aviso se perder, o Stripe tenta de novo por alguns dias; a tela do cliente tem “Atualizar do Stripe”.
- Os planos do ambiente de testes e os da conta de verdade são diferentes no Stripe: ao trocar as chaves, os planos precisam ser criados de novo ([operação](../operacao.md#cobrança-pelo-stripe)).
- Excluir os dados de um cliente exige cancelar antes a assinatura no Stripe.

## Fontes

Consultadas em 31/12/2026: [avisos do Stripe](https://docs.stripe.com/webhooks), [assinaturas](https://docs.stripe.com/billing/subscriptions/overview), [parcelamento no cartão](https://docs.stripe.com/payments/installments) e [preços no Brasil](https://stripe.com/en-br/pricing).
