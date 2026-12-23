# ADR-0006: Representação de dinheiro

- Status: **Proposta**, aguarda aprovação de Claudio
- Data: 2026-12-23

## Contexto

Ponto flutuante binário não representa centavos com exatidão. O Prompt Mestre exige `Decimal` e uma política de arredondamento e de serialização.

## Decisão

1. No banco, valores em reais são `DECIMAL(15,2)`. No código, `Prisma.Decimal`; nunca `number`.
2. Na API, o valor é texto com ponto e duas casas, como `"1234.56"`. Número JSON é recusado na entrada.
3. Entrada com mais de duas casas é recusada, não arredondada.
4. Quando um cálculo exigir arredondamento, ele ocorre uma vez, no resultado final, com meio centavo para longe do zero (`ROUND_HALF_UP`). Regra fiscal com arredondamento próprio prevalece sobre esta.
5. A web formata com `Intl.NumberFormat`, que aceita texto, e não faz contas com dinheiro.

## Alternativas

| Alternativa         | Por que não                                                 |
| ------------------- | ----------------------------------------------------------- |
| Centavos em inteiro | Exato, mas exige conversão em toda leitura, relatório e SQL |
| `number` em JSON    | Passa por ponto flutuante em JavaScript                     |

## Consequências

- O limite por valor é R$ 9.999.999.999.999,99.
- Só há reais. Outra moeda exige nova decisão.
