import type { FiscalDocumentKind } from '../../../generated/prisma/enums.ts';

/** O que ainda falta para a pessoa conseguir emitir a nota. */
export const PENDING = ['SERVICE_CODE', 'RECIPIENT', 'RECIPIENT_DOCUMENT'] as const;
export type Pending = (typeof PENDING)[number];

/**
 * A NF-e exige o destinatário com CPF ou CNPJ. Na NFS-e e na NFC-e ele pode não se identificar, mas
 * na NFS-e quem é informado precisa do documento.
 */
export function pendingOf(document: {
  kind: FiscalDocumentKind;
  serviceCode: string | null;
  contact: { document: string | null } | null;
}): Pending[] {
  const { kind, serviceCode, contact } = document;
  const needsDocument = contact !== null && !contact.document && kind !== 'NFCE';
  return [
    ...(kind === 'NFSE' && !serviceCode ? (['SERVICE_CODE'] as const) : []),
    ...(kind === 'NFE' && !contact ? (['RECIPIENT'] as const) : []),
    ...(needsDocument ? (['RECIPIENT_DOCUMENT'] as const) : []),
  ];
}
