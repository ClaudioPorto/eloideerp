# Backlog da Sprint 0

| Ordem | ID    | Entrega                                 | Depende de    | Estado                                                                 |
| ----- | ----- | --------------------------------------- | ------------- | ---------------------------------------------------------------------- |
| 1     | F0-01 | Stack e ADRs                            | —             | Concluído                                                              |
| 2     | F0-02 | Workspace, web, API e CI                | F0-01         | Concluído localmente no Linux; falta executar o CI, que inclui Windows |
| 3     | F0-03 | PostgreSQL e migrações                  | F0-02         | Concluído localmente com PostgreSQL 16; falta executar na versão 18    |
| 4     | F0-04 | Identidade, tenant, membership e escopo | F0-03         | Próximo                                                                |
| 5     | F0-05 | Cadastro atômico da empresa             | F0-04         | A fazer                                                                |
| 6     | F0-06 | Perfil temporal e catálogo MEI          | F0-05         | A fazer                                                                |
| 7     | F0-07 | Capacidades e autorização               | F0-04, F0-06  | A fazer                                                                |
| 8     | F0-08 | Consolidação dos testes negativos       | F0-04 a F0-07 | A fazer                                                                |
| 9     | F0-09 | Shell web e onboarding                  | F0-05, F0-07  | A fazer                                                                |

## Critérios de aceitação

- **F0-04:** cadastro, entrada, saída e recuperação de senha funcionam; o escopo vem da sessão; `tenantId` enviado pelo cliente não concede acesso. Começa por uma prova do Better Auth com o NestJS (ADR-0005).
- **F0-05:** Tenant, Organization, Company e Establishment nascem na mesma transação; falha não deixa registros; repetição não duplica; CNPJ alfanumérico aceito.
- **F0-06:** o banco recusa vigências sobrepostas; natureza, enquadramento, porte e regime são campos separados; mudar de MEI para ME preserva o histórico.
- **F0-07:** rota sem permissão declarada é negada; permissão, capacidade e direito contratual são verificados separadamente; ações sensíveis geram auditoria.
- **F0-08:** IDOR, troca de escopo, referência cruzada, rollback e vigência cobertos por testes com o papel real do banco.
- **F0-09:** usuário novo chega ao painel vazio; sem rolagem horizontal em 360 px, tablet e desktop; teclado e contraste AA verificados. Símbolo do logotipo: "E" em ondas, a redesenhar em SVG.

## Gate da Sprint 0

- [x] Executa localmente a partir de um clone limpo
- [x] Migrações recriam o banco do zero
- [ ] Onboarding completo passa em teste ponta a ponta
- [ ] Testes de isolamento passam no CI
- [ ] ADRs, README e backlog refletem o estado real
