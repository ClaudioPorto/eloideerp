import { Chip } from '../../../../../components/icon-tile';
import type { FiscalDocument } from '../../../../../lib/session';

/** Situação da nota. O rascunho completo já pode ser emitido no portal. */
export function DocumentStatus({
  document: { status, pending },
}: {
  document: Pick<FiscalDocument, 'status' | 'pending'>;
}) {
  if (status === 'ISSUED') {
    return (
      <Chip dot tone="success">
        Emitida
      </Chip>
    );
  }
  if (status === 'CANCELLED') {
    return (
      <Chip dot tone="action">
        Cancelada
      </Chip>
    );
  }
  return pending.length > 0 ? (
    <Chip dot tone="warning">
      Rascunho incompleto
    </Chip>
  ) : (
    <Chip dot tone="neutral">
      Pronta para emitir
    </Chip>
  );
}
