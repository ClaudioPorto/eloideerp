import { redirect } from 'next/navigation';
import { setupSteps } from '../../../lib/setup';
import { loadSetup } from '../../../lib/setup-of-company';
import { requireWorkspace } from '../../../lib/workspace';

/** Só quem cadastrou a empresa vê o guia. Cada conta tem uma empresa. */
export async function requireSetup() {
  const { companies, isOwner, capabilities } = await requireWorkspace();
  const [company] = companies;
  if (!isOwner || !company) redirect('/painel');
  const data = await loadSetup(company, capabilities);
  return { company, data, steps: setupSteps(data) };
}
