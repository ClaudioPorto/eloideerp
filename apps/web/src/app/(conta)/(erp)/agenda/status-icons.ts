import { Ban, CalendarCheck, CircleCheck, Clock, type LucideIcon, UserX } from 'lucide-react';
import type { AppointmentStatus } from '../../../../lib/session';

/** Fora do arquivo das ações: um objeto de um arquivo de cliente não chega ao servidor. */
export const STATUS_ICONS: Record<AppointmentStatus, LucideIcon> = {
  PENDING: Clock,
  CONFIRMED: CalendarCheck,
  DONE: CircleCheck,
  MISSED: UserX,
  CANCELLED: Ban,
};
