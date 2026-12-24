import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const css = readFileSync(resolve(import.meta.dirname, 'globals.css'), 'utf8');

function token(name: string): string {
  const value = css.match(new RegExp(`--color-${name}: (#[0-9a-f]{6});`))?.[1];
  if (!value) throw new Error(`Token ausente: ${name}`);
  return value;
}

/** Luminância relativa, conforme a WCAG. */
function luminance(hex: string): number {
  const channel = (start: number) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

it.each([
  ['texto', 'fundo'],
  ['texto', 'areia'],
  ['primaria', 'fundo'],
  ['acao', 'fundo'],
  ['primaria', 'primaria-claro'],
  ['texto', 'primaria-claro'],
  ['acao', 'acao-claro'],
  ['sucesso', 'sucesso-claro'],
  ['alerta', 'alerta-claro'],
])('%s sobre %s atende ao contraste AA', (foreground, background) => {
  expect(contrast(token(foreground), token(background))).toBeGreaterThanOrEqual(4.5);
});

it('o ícone do navegador usa as cores da marca', () => {
  const icon = readFileSync(resolve(import.meta.dirname, 'icon.svg'), 'utf8');
  const colors = [...icon.matchAll(/fill="(.+?)"/g)].map(([, color]) => color);
  expect(colors).toEqual([token('destaque'), token('primaria')]);
});

it.each(['primaria', 'acao', 'painel', 'sucesso'])(
  'branco sobre %s atende ao contraste AA',
  (background) => {
    expect(contrast('#ffffff', token(background))).toBeGreaterThanOrEqual(4.5);
  },
);
