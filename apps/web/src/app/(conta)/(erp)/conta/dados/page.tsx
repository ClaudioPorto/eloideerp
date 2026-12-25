import { Database } from 'lucide-react';
import type { Metadata } from 'next';
import { DataRights } from '../../../../../components/data-rights';
import { PageHeader } from '../../../../../components/page-header';
import { getDeletionRequest } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';

export const metadata: Metadata = { title: 'Seus dados' };

export default async function DataPage() {
  const { isOwner } = await requireWorkspace();
  return (
    <>
      <PageHeader icon={Database} title="Seus dados" parent={{ href: '/conta', label: 'Conta' }} />
      <DataRights isOwner={isOwner} requestedAt={isOwner ? await getDeletionRequest() : null} />
    </>
  );
}
