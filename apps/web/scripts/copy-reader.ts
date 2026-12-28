import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Copia para `public/leitor` o que lê PDF e foto. O navegador busca estes arquivos no próprio
 * sistema, e só quando a pessoa importa uma nota: nada vem de outro site nem vai para um.
 */
const target = resolve(import.meta.dirname, '../public/leitor');
const folderOf = (file: string) => dirname(fileURLToPath(import.meta.resolve(file)));

const pdf = resolve(folderOf('pdfjs-dist/package.json'));
const core = folderOf('tesseract.js-core/package.json');
const files: Record<string, string> = {
  'pdf.worker.min.mjs': join(pdf, 'legacy/build/pdf.worker.min.mjs'),
  // Imagens de documentos digitalizados.
  wasm: join(pdf, 'wasm'),
  'worker.min.js': join(folderOf('tesseract.js/package.json'), 'dist/worker.min.js'),
  'por.traineddata.gz': join(
    folderOf('@tesseract.js-data/por/package.json'),
    '4.0.0_best_int/por.traineddata.gz',
  ),
  // O leitor escolhe a mais rápida que o aparelho aceita.
  ...Object.fromEntries(
    ['', '-simd', '-relaxedsimd'].map((variant) => {
      const name = `tesseract-core${variant}-lstm.wasm.js`;
      return [name, join(core, name)];
    }),
  ),
};

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const [name, source] of Object.entries(files)) {
  cpSync(source, join(target, name), { recursive: true });
}
