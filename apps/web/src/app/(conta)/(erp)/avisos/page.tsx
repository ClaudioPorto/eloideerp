import {
  Bell,
  Car,
  CircleCheck,
  ClipboardPen,
  Clock,
  Hammer,
  PackageX,
  ShoppingCart,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../components/area';
import { IconTile } from '../../../../components/icon-tile';
import { PageHeader } from '../../../../components/page-header';
import { cardClass, rowActionClass } from '../../../../components/ui';
import { NOTICE_GROUPS, type Notice, type NoticeGroup } from '../../../../lib/notices';
import { getNotices } from '../../../../lib/notices-of-company';
import type { Company } from '../../../../lib/session';
import { requireWorkspace } from '../../../../lib/workspace';

export const metadata: Metadata = { title: 'Avisos' };

const LOOKS = {
  missing: { icon: PackageX, tone: 'action' },
  low: { icon: PackageX, tone: 'warning' },
  vehicle: { icon: Car, tone: 'warning' },
  production: { icon: Hammer, tone: 'warning' },
  purchase: { icon: ShoppingCart, tone: 'neutral' },
  late: { icon: Clock, tone: 'action' },
  registry: { icon: ClipboardPen, tone: 'warning' },
} as const;

export default async function NoticesPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader icon={Bell} title="Avisos">
        O que precisa da sua atenção. Cada aviso some sozinho quando você resolve.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Notices key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Notices({ company }: { company: Company }) {
  const notices = await getNotices(company.id);
  if (notices.length === 0) {
    return (
      <p className={`${cardClass} flex items-center gap-4`}>
        <IconTile icon={CircleCheck} tone="success" />
        Tudo em dia. Nenhum aviso agora.
      </p>
    );
  }
  return (Object.keys(NOTICE_GROUPS) as NoticeGroup[]).map((group) => {
    const items = notices.filter((notice) => notice.group === group);
    return items.length > 0 && <Group key={group} group={group} items={items} />;
  });
}

function Group({ group, items }: { group: NoticeGroup; items: Notice[] }) {
  const { icon, tone } = LOOKS[group];
  return (
    <section aria-labelledby={group} className={`${cardClass} flex flex-col gap-3`}>
      <div className="flex items-center gap-3">
        <IconTile icon={icon} tone={tone} />
        <h2 id={group} className="text-lg font-semibold">
          {NOTICE_GROUPS[group]} ({items.length})
        </h2>
      </div>
      <ul className="flex flex-col divide-y divide-areia">
        {items.map(({ id, title, text, href, action }) => (
          <li
            key={id}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3 last:pb-0"
          >
            <div className="min-w-0 flex-1 basis-64 wrap-anywhere">
              <h3 className="font-semibold">{title}</h3>
              <p className="text-sm">{text}</p>
            </div>
            <Link href={href} aria-label={`${action}: ${title}`} className={rowActionClass}>
              {action}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
