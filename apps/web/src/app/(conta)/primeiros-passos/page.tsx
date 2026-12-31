import { redirect } from 'next/navigation';
import { resumeAt, stepPath } from '../../../lib/setup';
import { requireSetup } from './require-setup';

/** Continua de onde a pessoa parou. */
export default async function SetupPage() {
  const { steps } = await requireSetup();
  redirect(stepPath(resumeAt(steps)));
}
