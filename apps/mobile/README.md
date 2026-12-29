# App do EloideERP

App Flutter para Android e iOS: entrar, ver o resumo do mês, lançar, montar orçamentos que viram venda, cuidar de produtos, estoque, ficha técnica e compras, do que está a pagar e a receber e acompanhar as obrigações do MEI. Usa a mesma API da web e, depois da primeira entrada, funciona também sem internet: `lib/offline/` guarda os dados e os registros no aparelho e sincroniza ([ADR-0008](../../docs/adr/0008-app-sem-internet.md)).

A pasta `lib/driver/` tem o oMotora, um segundo aplicativo para quem dirige: turno, corridas, meta do dia, abastecimentos e trocas, com a mesma conta e a mesma sincronização.

Como rodar está no [README da raiz](../../README.md#app).
