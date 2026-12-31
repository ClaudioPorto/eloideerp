# ADR-0008: App sem internet, com envio automático

- Status: **Aceita** por Claudio em 26/12/2026, com o merge da MOB-04
- Data: 2026-12-25

## Contexto

O app só funcionava com internet (MOB-01), à espera de definir o que fazer com os conflitos. Claudio pediu que ele opere sem internet e sincronize quando a conexão voltar.

## Decisão

A API continua sendo a única fonte da verdade. O aparelho guarda duas coisas:

1. **Uma cópia do que o app mostra:** os números do mês, os valores em aberto, as obrigações e as listas dos formulários. É trocada inteira a cada sincronização.
2. **Uma fila de registros.** Todo registro entra na fila e é gravado antes de ser enviado, mesmo com internet. Cada item é o próprio pedido à API, com um `id` criado no aparelho. Repetir o envio não duplica, porque a API já reconhece o `id` repetido; os cadastros (clientes e fornecedores, contas, cartões e categorias) passaram a aceitar o `id` de quem envia.

As telas mostram a cópia mais a fila. O que ainda não foi enviado aparece marcado. A receita bruta e o limite do MEI não são recalculados no aparelho: só contam o que já foi enviado.

## Quando sincroniza

Ao abrir o app, ao voltar para ele, depois de cada registro, quando o aparelho entra em uma rede e, se algo ficou pendente, de tempos em tempos (de 15 segundos a 5 minutos). Vale qualquer internet, Wi-Fi ou dados móveis. Estar ligado a um Wi-Fi não basta: o que conta é a API responder.

Só acontece com o app aberto.

## Conflitos

O app só acrescenta registros; não edita nem estorna. Por isso, quase não há o que conciliar:

| Situação                                                             | O que acontece                                                                                                                       |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| A resposta se perde no caminho                                       | O mesmo pedido vai de novo, e a API devolve o que já gravou                                                                          |
| O valor já foi pago ou cancelado no site, ou a conta foi arquivada   | A API recusa; o app mostra o motivo e deixa tentar de novo ou apagar                                                                 |
| A fatura mudou depois que a pessoa viu o total                       | Igual ao anterior                                                                                                                    |
| A mesma obrigação foi marcada nos dois lugares                       | Vale o último envio                                                                                                                  |
| O cadastro de um cliente é recusado                                  | Os registros que o citam esperam; se o cadastro for apagado, seguem sem ele                                                          |
| O cadastro de uma conta, um cartão ou uma categoria é recusado       | Os registros que o citam esperam; se o cadastro for apagado, a API também os recusa, com o motivo                                    |
| O mesmo registro é editado de novo antes do envio                    | As edições vão em ordem, e vale a última                                                                                             |
| O orçamento ou uma mudança dele é recusada                           | A aprovação e a recusa dele esperam; se o registro for apagado, a aprovação segue, e a API responde pelo orçamento como estiver nela |
| O cadastro de um produto é recusado                                  | O que o cita espera; se ele for apagado, o orçamento segue com o nome e o preço, sem baixar o estoque                                |
| O cadastro de um fornecedor é recusado                               | O que o cita espera; se ele for apagado, a embalagem e o preço dele saem junto, e o pedido segue sem fornecedor                      |
| A embalagem de um fornecedor muda e o mesmo produto é citado depois  | Vai em ordem, porque o primeiro fornecedor vira o principal                                                                          |
| Contagem, produção, venda e chegada de compra mexem no mesmo estoque | Vão uma de cada vez, na ordem em que foram feitas, porque uma contagem fora da ordem daria outro saldo                               |
| Uma corrida ou a abertura de um turno é recusada                     | O resto do turno espera; se o registro for apagado, segue sem ele, e a API responde pelo que tiver                                   |
| O contrato terminou                                                  | A fila espera o contrato voltar                                                                                                      |
| A sessão venceu                                                      | O app só descobre com internet e pede para entrar; a fila espera a mesma pessoa                                                      |
| Outra pessoa entra no mesmo aparelho                                 | Não vê a cópia nem a fila de quem estava antes                                                                                       |
| A pessoa quer apagar um registro cujo envio já começou               | Não pode: a API pode ter gravado. Corrige depois, no site                                                                            |

## Proteção

- O arquivo é cifrado com AES-GCM de 256 bits, na pasta do app, fora do backup do aparelho. A chave fica no Keychain do iOS ou no Keystore do Android.
- Dos orçamentos, só os que esperam resposta entram na cópia; dos pedidos de compra, só os que ainda não chegaram.
- O cadastro de uma empresa nova (EMP-02) fica no mesmo arquivo cifrado enquanto a pessoa preenche, fora da fila: só é enviado quando ela confere e salva, com internet. Inclui o CNPJ, o nome, o CPF e o telefone do dono. É apagado ao salvar, ao sair da conta ou em “Começar de novo”.
- Documento, e-mail e telefone de clientes e fornecedores não entram na cópia. Os de um cadastro novo ficam na fila só até o envio. O pedido mínimo e o frete do fornecedor entram, porque os pedidos precisam deles.
- Sair apaga a cópia e a fila. Se há algo não enviado, o app avisa antes.
- Se a chave ou o arquivo se perder, o que não tinha sido enviado se perde junto, e o app avisa.

## Alternativas

| Alternativa                                     | Por que não                                                                                                                 |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Banco local com sincronização nos dois sentidos | Exigiria repetir as regras da API no aparelho e conciliar edições, para um app que só acrescenta registros                  |
| Só leitura sem internet                         | Não atende ao pedido: quem vende sem sinal precisa registrar                                                                |
| Enviar com o app fechado                        | O Android e o iOS limitam e atrasam essas tarefas, e o iOS ainda não foi testado. Pode ser acrescentado sem mudar o desenho |

## Consequências

- O app de quem dirige (MOT-01) usa a mesma cópia e a mesma fila, com os turnos no lugar dos orçamentos, dos pedidos de compra e das obrigações.
- As contas do app (`lib/offline/projection.dart`) repetem parte das da API. `test_live` compara as duas a cada execução do CI.
- Rota nova usada pelo app para gravar precisa aceitar um `id` de quem envia e reconhecer a repetição.
- Depois de sete dias sem entrar, a sessão vence. O app continua abrindo sem internet, mas pede para entrar quando ela volta.
