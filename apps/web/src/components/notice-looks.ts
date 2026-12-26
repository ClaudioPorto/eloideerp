import { Car, ClipboardPen, Clock, Hammer, PackageX, ShoppingCart } from 'lucide-react';

/** Ícone e cor de cada grupo de avisos, no sino e na página. */
export const NOTICE_LOOKS = {
  missing: { icon: PackageX, tone: 'action' },
  low: { icon: PackageX, tone: 'warning' },
  vehicle: { icon: Car, tone: 'warning' },
  production: { icon: Hammer, tone: 'warning' },
  purchase: { icon: ShoppingCart, tone: 'neutral' },
  late: { icon: Clock, tone: 'action' },
  registry: { icon: ClipboardPen, tone: 'warning' },
} as const;
