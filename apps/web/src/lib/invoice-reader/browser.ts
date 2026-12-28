import { keyFromQrCode } from './access-key';
import { removeRules } from './clean-image';
import { readPrinted, straighten, type Word } from './printed';
import { type ReadInvoice, UnreadableInvoiceError } from './types';
import { readXml } from './xml';

/** Copiados por `scripts/copy-reader.ts`. */
const ASSETS = '/leitor';
const MAX_PAGES = 20;
const MAX_BYTES = 30 * 1024 * 1024;

/** Lado maior da imagem lida: letras pequenas somem abaixo disto, e acima só demora. */
const IMAGE_SIZE = 2600;

export type InvoiceFile = { source: 'XML' | 'PDF' | 'PHOTO'; invoice: ReadInvoice };

/**
 * Lê a nota no próprio aparelho: o arquivo não é enviado a ninguém, nem ao nosso servidor.
 * `onProgress` recebe o que está sendo feito, para a tela.
 */
export async function readInvoiceFile(
  file: File,
  onProgress: (text: string) => void,
): Promise<InvoiceFile> {
  if (file.size > MAX_BYTES) {
    throw new UnreadableInvoiceError('Este arquivo é grande demais. O limite é de 30 MB.');
  }
  onProgress('Abrindo o arquivo…');
  const start = new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer());
  // O tipo que o aparelho informa pode faltar; o começo do arquivo não engana.
  if (start.includes('%PDF-')) return { source: 'PDF', invoice: await readPdf(file, onProgress) };
  if (/^\s*(ï»¿)?\s*</.test(start)) {
    return { source: 'XML', invoice: readXml(await file.arrayBuffer()) };
  }
  return { source: 'PHOTO', invoice: await readPhoto(file, onProgress) };
}

async function readPdf(file: File, onProgress: (text: string) => void): Promise<ReadInvoice> {
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  GlobalWorkerOptions.workerSrc = `${ASSETS}/pdf.worker.min.mjs`;
  const task = getDocument({ data: await file.arrayBuffer(), wasmUrl: `${ASSETS}/wasm/` });
  try {
    const pdf = await task.promise.catch((error: unknown) => {
      throw new UnreadableInvoiceError(
        error instanceof Error && error.name === 'PasswordException'
          ? 'Este PDF tem senha. Salve uma cópia sem senha e tente de novo.'
          : 'Não foi possível abrir este PDF. Baixe-o de novo e tente outra vez.',
      );
    });
    const numbers = Array.from({ length: Math.min(pdf.numPages, MAX_PAGES) }, (_, i) => i + 1);
    const pages: Word[][] = [];
    for (const number of numbers) {
      const page = await pdf.getPage(number);
      const { height } = page.getViewport({ scale: 1 });
      const { items } = await page.getTextContent();
      pages.push(items.flatMap((item) => ('str' in item ? splitWords(item, height) : [])));
    }
    if (pages.flat().length > 20) return readPrinted(pages);

    // Digitalizado: cada página é uma imagem.
    const canvases: HTMLCanvasElement[] = [];
    for (const number of numbers.slice(0, 3)) {
      const page = await pdf.getPage(number);
      const { width, height } = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: IMAGE_SIZE / Math.max(width, height) });
      const canvas = createCanvas(viewport.width, viewport.height);
      await page.render({ canvas, viewport }).promise;
      canvases.push(canvas);
    }
    return await readImages(canvases, onProgress);
  } finally {
    await task.destroy();
  }
}

interface PdfText {
  str: string;
  width: number;
  height: number;
  /** Escala, inclinação e posição, que cresce para cima. */
  transform: number[];
}

/** Um trecho do PDF pode ter várias palavras: a posição de cada uma é proporcional às letras. */
function splitWords({ str, width, height, transform }: PdfText, pageHeight: number): Word[] {
  const [, slant = 0, , , x = 0, y = 0] = transform;
  // O canhoto de alguns modelos é impresso de lado.
  if (Math.abs(slant) > 0.1) return [];
  const letter = width / Math.max(str.length, 1);
  return [...str.matchAll(/\S+/g)].map(({ 0: text, index }) => ({
    text,
    left: x + index * letter,
    right: x + (index + text.length) * letter,
    top: pageHeight - y - height,
    bottom: pageHeight - y,
  }));
}

async function readPhoto(file: File, onProgress: (text: string) => void): Promise<ReadInvoice> {
  // Já gira a foto conforme a câmera marcou.
  const image = await createImageBitmap(file).catch(() => {
    throw new UnreadableInvoiceError(
      'Este arquivo não é um XML, um PDF nem uma foto que dê para abrir. Escolha outro.',
    );
  });
  const scale = IMAGE_SIZE / Math.max(image.width, image.height);
  const canvas = createCanvas(image.width * scale, image.height * scale);
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return readImages([canvas], onProgress);
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  return canvas;
}

async function readImages(
  canvases: HTMLCanvasElement[],
  onProgress: (text: string) => void,
): Promise<ReadInvoice> {
  onProgress('Procurando o QR code…');
  const key = await findQrKey(canvases);
  onProgress('Lendo a imagem… 0%');
  const { createWorker, PSM } = await import('tesseract.js');
  let done = 0;
  const worker = await createWorker('por', 1, {
    workerPath: `${ASSETS}/worker.min.js`,
    corePath: ASSETS,
    langPath: ASSETS,
    workerBlobURL: false,
    logger: ({ status, progress }) => {
      if (status !== 'recognizing text') return;
      onProgress(`Lendo a imagem… ${Math.round(((done + progress) / canvases.length) * 100)}%`);
    },
  }).catch(() => {
    throw new UnreadableInvoiceError(
      'Não foi possível abrir o leitor de fotos. Verifique a internet e tente de novo.',
    );
  });
  try {
    await worker.setParameters({
      // A nota é lida linha a linha, como um bloco só.
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      // Contraste por região, porque a foto tem sombra.
      thresholding_method: '2',
      // Sem isto, o leitor chuta a resolução.
      user_defined_dpi: '300',
    } as Parameters<typeof worker.setParameters>[0]);
    const pages: Word[][] = [];
    for (const canvas of canvases) {
      const context = canvas.getContext('2d')!;
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      removeRules(pixels);
      context.putImageData(pixels, 0, 0);
      const { data } = await worker.recognize(canvas, {}, { blocks: true });
      done += 1;
      const lines = (data.blocks ?? []).flatMap(({ paragraphs }) =>
        paragraphs.flatMap(({ lines }) => lines),
      );
      pages.push(
        straighten(
          lines.map(({ words }) =>
            words.map(({ text, bbox: { x0, x1, y0, y1 } }) => ({
              ...{ text, left: x0, right: x1, top: y0, bottom: y1 },
            })),
          ),
        ),
      );
    }
    return readPrinted(pages, key);
  } finally {
    await worker.terminate();
  }
}

/** O QR code pode ser pequeno na foto: tenta em mais de um tamanho. */
async function findQrKey(canvases: HTMLCanvasElement[]): Promise<string | null> {
  const { default: readQrCode } = await import('jsqr');
  for (const canvas of canvases) {
    for (const scale of [0.5, 1, 0.3]) {
      const width = Math.round(canvas.width * scale);
      const height = Math.round(canvas.height * scale);
      const context = createCanvas(width, height).getContext('2d')!;
      context.drawImage(canvas, 0, 0, width, height);
      const code = readQrCode(context.getImageData(0, 0, width, height).data, width, height);
      const key = code && keyFromQrCode(code.data);
      if (key) return key;
    }
  }
  return null;
}
