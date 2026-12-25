import { findProblems } from './lib/health-check.ts';

/**
 * Confere se o ambiente hospedado está funcionando. Não usa senha nem dependência instalada: o
 * GitHub roda este arquivo a cada 30 minutos (.github/workflows/monitor.yml).
 */
const origin = new URL(process.argv[2] ?? 'https://eloideerp.vercel.app').origin;
const problems = await findProblems(origin);
console.log(problems.length ? problems.join('\n') : `Tudo certo em ${origin}.`);
if (problems.length) process.exitCode = 1;
