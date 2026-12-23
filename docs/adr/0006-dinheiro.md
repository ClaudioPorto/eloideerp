# ADR-0006: Representação de dinheiro

- Status: **Aceita** por Claudio em 23/12/2026, com arredondamento para o centavo par
- Data: 2026-12-23

## Contexto

Ponto flutuante binário não representa centavos com exatidão. O Prompt Mestre exige `Decimal` e uma política de arredondamento e de serialização.

## Decisão

1. No banco, valores em reais são `DECIMAL(15,2)`. No código, `Prisma.Decimal`; nunca `number`.
2. Na API, o valor é texto com ponto e duas casas, como `"1234.56"`. Número JSON é recusado na entrada.
3. Entrada com mais de duas casas é recusada, não arredondada.
4. Quando um cálculo exigir arredondamento, ele ocorre uma vez, no resultado final, com meio centavo para o centavo par mais próximo (`ROUND_HALF_EVEN`): 1,005 vira 1,00 e 1,015 vira 1,02. Regra fiscal com arredondamento próprio prevalece sobre esta.
5. A web formata com `Intl.NumberFormat`, que aceita texto, e não faz contas com dinheiro.

## Alternativas

| Alternativa                     | Por que não                                                   |
| ------------------------------- | ------------------------------------------------------------- |
| Centavos em inteiro             | Exato, mas exige conversão em toda leitura, relatório e SQL   |
| `number` em JSON                | Passa por ponto flutuante em JavaScript                       |
| Meio centavo para longe do zero | Mais conhecido, mas soma um viés para cima em muitos cálculos |

## Consequências

- O limite por valor é R$ 9.999.999.999.999,99.
- O `Decimal` do Prisma e o `round()` do PostgreSQL arredondam para longe do zero por padrão. Todo arredondamento precisa informar o modo e não pode ser feito com `round()` no SQL.
- Só há reais. Outra moeda exige nova decisão.
