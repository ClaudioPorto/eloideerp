# Instruções para agentes

- O Next.js muda entre versões: consulte `apps/web/node_modules/next/dist/docs/` antes de usar uma API dele.

- Escreva documentação, mensagens e testes em português do Brasil. Nomes no código ficam em inglês.
- Leia `docs/adr/` antes de mudar a arquitetura. Decisão aceita só muda com aprovação de Claudio.
- Siga `docs/BACKLOG.md`. Implemente a menor fatia completa, com testes, e atualize o estado.
- Outro módulo só é importado por `src/modules/<módulo>/index.ts`; o lint verifica.
- Toda tabela de negócio tem `tenant_id`, chaves estrangeiras compostas, `ENABLE` e `FORCE ROW LEVEL SECURITY`, política e `GRANT` explícito.
- Acesse o banco por `DatabaseService.withTenant`. O tenant vem da sessão, nunca de dados enviados pelo cliente.
- Toda rota declara `@Access`; sem isso, é negada. Prefira permissão e recurso; use `'public'`, `'user'` ou `'member'` só com motivo claro.
- Ação sensível grava `AuditService.record` na mesma transação, sem dados pessoais.
- Dinheiro usa `Decimal`. Limites fiscais ficam no banco, com vigência e fonte.
- CNPJ e CPF são texto. O CNPJ pode ter letras.
- Cores vêm dos tokens em `apps/web/src/app/globals.css`.
- Não publique preço, período gratuito ou recurso que não exista.
- Antes de concluir: `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration` e `pnpm build`.
- No app (`apps/mobile`): `dart format`, `flutter analyze` e `flutter test`. As cores repetem as da web.
