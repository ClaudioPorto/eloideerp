'use client';

import { InlineForm } from '../../../../../../components/inline-form';
import { undoInvoice } from '../../../../../../lib/sales-client';

interface UndoInvoiceProps {
  companyId: string;
  id: string;
  /** Como "Nota 123". */
  name: string;
}

export function UndoInvoice({ companyId, id, name }: UndoInvoiceProps) {
  return (
    <InlineForm
      label="Desfazer"
      item={name}
      submitLabel="Desfazer a importação"
      submit={() => undoInvoice(companyId, id)}
    >
      <p>
        O que ela pôs no estoque sai, e a despesa é cancelada ou estornada. O fornecedor e os
        produtos cadastrados continuam. Depois, você pode importar a nota de novo.
      </p>
    </InlineForm>
  );
}
