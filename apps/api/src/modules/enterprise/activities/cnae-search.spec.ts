import { expect, it } from 'vitest';
import { searchCnaes } from './cnae-search.ts';

const all = [
  { code: '4399103', name: 'Obras de alvenaria' },
  { code: '9602501', name: 'Cabeleireiros, manicure e pedicure' },
  { code: '9602502', name: 'Atividades de estética e outros serviços de cuidados com a beleza' },
];
const codes = (text: string, max = 10) => searchCnaes(all, text, max).map(({ code }) => code);

it.each([
  ['nome popular', 'pedreiro', ['4399103']],
  ['sem acento', 'salao beleza', ['9602501', '9602502']],
  ['nome oficial', 'ESTÉTICA', ['9602502']],
  ['código com pontuação', '9602-5/01', ['9602501']],
  ['começo do código', '96', ['9602501', '9602502']],
  ['nada', 'foguete', []],
])('acha por %s', (_name, text, found) => {
  expect(codes(text)).toEqual(found);
});

it('respeita o máximo', () => {
  expect(codes('96', 1)).toEqual(['9602501']);
});
