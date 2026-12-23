# ADR-0004: Stack e versões iniciais

- Status: **Aceita** por Claudio em 23/12/2026
- Data: 2026-12-23
- Decisão relacionada: D3

## Decisão

| Tecnologia                             | Versão inicial             | Observação                                        |
| -------------------------------------- | -------------------------- | ------------------------------------------------- |
| Node.js                                | 26 LTS                     | Suporte até abril de 2029                         |
| TypeScript                             | 6.0.x                      | Não usar a 7 por enquanto                         |
| pnpm                                   | 12.x                       | Workspaces; lockfile obrigatório                  |
| Next.js e React                        | 16.5.x e 19.x              | Web                                               |
| Tailwind CSS, shadcn/ui e lucide-react | Tailwind 4.3.x             | Interface e ícones                                |
| NestJS                                 | 12.7.x                     | API                                               |
| Prisma                                 | 7.10.x                     | Fixar `prisma` e `@prisma/client` na mesma versão |
| PostgreSQL                             | A definir com a hospedagem | Local e produção na mesma versão principal        |

As versões exatas são fixadas no lockfile durante a F0-02.

## Motivos

- **Prisma 7:** a 8.0.1 saiu no npm em 22/12/2026 e muda o cliente e o formato do esquema. Hoje `npm install prisma` instala a 8, enquanto `@prisma/client` instala a 7.10.1; por isso a versão deve ser explícita.
- **TypeScript 6:** o CLI do NestJS 12.1 depende da 6.0, e o typescript-eslint 8.77 exige versão abaixo de 6.1.

## Consequências

- Haverá uma migração futura para o Prisma 8. O acesso a dados fica restrito aos módulos da API para limitar o impacto.
- Bootstrap não entra agora. A administração do SaaS será decidida na Sprint 3.
- O ambiente local precisa funcionar no Windows 11, com Docker ou com PostgreSQL instalado.

## Revisar quando

O Prisma 8 tiver alguns meses de uso estável, e o NestJS e o typescript-eslint aceitarem o TypeScript 7.

## Fontes

Registro do npm, nodejs.org e https://www.prisma.io/blog/is-prisma-8-ready-for-long-lived-production-apps, consultados em 23/12/2026.
