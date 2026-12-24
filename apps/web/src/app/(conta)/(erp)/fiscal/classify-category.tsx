'use client';

import { SelectField, text } from '../../../../components/form';
import { InlineForm } from '../../../../components/inline-form';
import { classifyCategory } from '../../../../lib/fiscal-client';
import type { RevenueCategory } from '../../../../lib/session';
import { ACTIVITIES } from './activities';

interface ClassifyCategoryProps {
  companyId: string;
  category: RevenueCategory;
  year: number;
}

export function ClassifyCategory({ companyId, category, year }: ClassifyCategoryProps) {
  const { id, name, activity } = category;
  return (
    <InlineForm
      label={activity ? 'Mudar classificação' : 'Classificar'}
      item={activity ? `de ${name}` : name}
      submitLabel="Salvar"
      submit={(data) =>
        classifyCategory(companyId, id, { fromYear: year, activity: text(data, 'activity') })
      }
    >
      <SelectField
        label="Como esta receita conta"
        name="activity"
        defaultValue={activity ?? ''}
        options={{ '': 'Escolha', ...ACTIVITIES }}
      />
      <p className="text-sm">Vale de {year} em diante. Os anos anteriores não mudam.</p>
    </InlineForm>
  );
}
