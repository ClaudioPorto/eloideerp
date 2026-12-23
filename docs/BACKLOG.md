# Backlog

## Sprint 1 — Financeiro

| Ordem | ID     | Entrega                                          | Depende de     | Estado                     |
| ----- | ------ | ------------------------------------------------ | -------------- | -------------------------- |
| 1     | FIN-01 | Contas e categorias, com arquivamento            | F0-07          | Concluído                  |
| 2     | FIN-02 | Receitas e despesas rastreáveis                  | FIN-01         | Concluído                  |
| 3     | FIN-03 | Títulos a pagar e a receber, com baixas          | FIN-02         | Em revisão no pull request |
| 4     | FIN-04 | Fluxo de caixa                                   | FIN-02, FIN-03 | A fazer                    |
| 5     | FIN-05 | Resultado gerencial por competência              | FIN-02, FIN-03 | A fazer                    |
| 6     | FIN-06 | Painel com dados reais (numeração deste arquivo) | FIN-04, FIN-05 | A fazer                    |

### Critérios de aceitação

- **FIN-01:** nome não se repete entre ativos; arquivar não apaga e pode ser desfeito; saldo inicial é exato, tem data e não muda; toda mudança gera auditoria.
- **FIN-02:** todo lançamento tem conta, categoria e datas de competência e de pagamento separadas; correção é por estorno, sem apagar nem reescrever; repetir o pedido não duplica; conta ou categoria arquivada não recebe lançamento novo.
- **FIN-03:** título é separado do lançamento; baixas parciais e totais não passam do valor em aberto nem contam em dobro, mesmo simultâneas; estorno da baixa reabre o título.
- **FIN-04:** saldo final = saldo inicial + entradas liquidadas − saídas liquidadas, por conta e período; títulos em aberto não entram; a baixa entra uma vez, pelo lançamento que ela cria.
- **FIN-05:** receitas menos despesas pela data de competência, por categoria; o título conta pelo valor inteiro e as baixas dele não contam de novo; não se confunde com o saldo de caixa nem com a receita bruta fiscal.
- **FIN-06:** o painel mostra só números calculados a partir dos lançamentos; sem dados, mostra o estado vazio.

### Gate

- [ ] Saldos reconciliados em cenários automatizados
- [ ] Precisão e idempotência validadas

## Sprint 0 — Fundação (concluída)

| Ordem | ID    | Entrega                                 | Depende de    | Estado                                       |
| ----- | ----- | --------------------------------------- | ------------- | -------------------------------------------- |
| 1     | F0-01 | Stack e ADRs                            | —             | Concluído                                    |
| 2     | F0-02 | Workspace, web, API e CI                | F0-01         | Concluído; CI aprovado no Linux e no Windows |
| 3     | F0-03 | PostgreSQL e migrações                  | F0-02         | Concluído; CI aprovado com PostgreSQL 18     |
| 4     | F0-04 | Identidade, tenant, membership e escopo | F0-03         | Concluído                                    |
| 5     | F0-05 | Cadastro atômico da empresa             | F0-04         | Concluído                                    |
| 6     | F0-06 | Perfil temporal e catálogo MEI          | F0-05         | Concluído                                    |
| 7     | F0-07 | Capacidades e autorização               | F0-04, F0-06  | Concluído                                    |
| 8     | F0-08 | Consolidação dos testes negativos       | F0-04 a F0-07 | Concluído                                    |
| 9     | F0-09 | Shell web e onboarding                  | F0-05, F0-07  | Concluído                                    |

### Critérios de aceitação

- **F0-04:** cadastro, entrada, saída e recuperação de senha funcionam; o escopo vem da sessão; `tenantId` enviado pelo cliente não concede acesso. Começa por uma prova do Better Auth com o NestJS (ADR-0005).
- **F0-05:** Tenant, Organization, Company e Establishment nascem na mesma transação; falha não deixa registros; repetição não duplica; CNPJ alfanumérico aceito.
- **F0-06:** o banco recusa vigências sobrepostas; natureza, enquadramento, porte e regime são campos separados; mudar de MEI para ME preserva o histórico.
- **F0-07:** rota sem permissão declarada é negada; permissão, capacidade e direito contratual são verificados separadamente; ações sensíveis geram auditoria.
- **F0-08:** IDOR, troca de escopo, referência cruzada, rollback e vigência cobertos por testes com o papel real do banco.
- **F0-09:** usuário novo chega ao painel vazio; sem rolagem horizontal em 360 px, tablet e desktop; teclado e contraste AA verificados. Símbolo do logotipo: "E" em ondas, a redesenhar em SVG.

### Gate

- [x] Executa localmente a partir de um clone limpo
- [x] Migrações recriam o banco do zero
- [x] Onboarding completo passa em teste ponta a ponta
- [x] Testes de isolamento passam no CI
- [x] ADRs, README e backlog refletem o estado real
