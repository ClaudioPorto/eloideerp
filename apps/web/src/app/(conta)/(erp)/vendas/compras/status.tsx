import { Chip } from '../../../../../components/icon-tile';
import type { PurchaseOrder } from '../../../../../lib/session';

const STATUS = {
  OPEN: { tone: 'warning', label: 'Esperando chegar' },
  RECEIVED: { tone: 'success', label: 'Chegou' },
  CANCELLED: { tone: 'neutral', label: 'Cancelado' },
} as const;

export function OrderStatus({ status }: Pick<PurchaseOrder, 'status'>) {
  const { tone, label } = STATUS[status];
  return (
    <Chip dot tone={tone}>
      {label}
    </Chip>
  );
}
