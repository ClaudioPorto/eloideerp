import {
  CalendarDays,
  Car,
  ClipboardPen,
  Clock,
  FileText,
  Hammer,
  PackageX,
  ShoppingCart,
} from 'lucide-react';

/** Ícone e cor de cada grupo de avisos, no sino e na página. */
export const NOTICE_LOOKS = {
  appointment: { icon: CalendarDays, tone: 'warning' },
  missing: { icon: PackageX, tone: 'action' },
  low: { icon: PackageX, tone: 'warning' },
  vehicle: { icon: Car, tone: 'warning' },
  production: { icon: Hammer, tone: 'warning' },
  purchase: { icon: ShoppingCart, tone: 'neutral' },
  late: { icon: Clock, tone: 'action' },
  agreement: { icon: FileText, tone: 'warning' },
  registry: { icon: ClipboardPen, tone: 'warning' },
} as const;
