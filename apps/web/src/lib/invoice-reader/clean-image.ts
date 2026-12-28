export interface Pixels {
  width: number;
  height: number;
  /** Vermelho, verde, azul e transparência de cada ponto. */
  data: Uint8ClampedArray;
}

/** Vizinhança que diz a cor do papel em cada ponto, por causa das sombras. */
const RADIUS = 24;
/** Traços mais compridos e mais finos do que uma letra são bordas da tabela. */
const MIN_LENGTH = 70;
const MAX_THICKNESS = 12;

/**
 * Deixa a imagem em cinza e apaga as linhas das tabelas com a cor do papel em volta. O leitor de
 * texto confunde essas linhas com letras e perde os itens da nota.
 */
export function removeRules({ width, height, data }: Pixels): void {
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = (data[i * 4]! * 77 + data[i * 4 + 1]! * 150 + data[i * 4 + 2]! * 29) >> 8;
  }
  const paper = localMean(gray, width, height);
  const dark = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) dark[i] = gray[i]! < paper[i]! * 0.88 ? 1 : 0;

  const rule = new Uint8Array(gray.length);
  markRuns(dark, rule, { lines: height, length: width, across: width, along: 1 });
  markRuns(dark, rule, { lines: width, length: height, across: 1, along: width });
  for (let i = 0; i < gray.length; i++) {
    // A borda do traço é meio cinza: apaga também o vizinho.
    const near =
      rule[i] || rule[i - 1] || rule[i + 1] || rule[i - width] || rule[i + width] ? 1 : 0;
    // A média inclui o próprio traço, então o papel é um pouco mais claro que ela.
    const value = near ? Math.min(255, paper[i]! * 1.08) : gray[i]!;
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = value;
  }
}

interface Direction {
  /** Quantas linhas há e quantos pontos cada uma tem. */
  lines: number;
  length: number;
  /** Quanto somar ao índice para passar à próxima linha e ao próximo ponto. */
  across: number;
  along: number;
}

/** Marca as sequências escuras compridas e finas em uma direção. */
function markRuns(
  dark: Uint8Array,
  rule: Uint8Array,
  { lines, length, across, along }: Direction,
): void {
  const thickness = (index: number) => {
    let size = 1;
    for (let i = index - across; dark[i] && size <= MAX_THICKNESS; i -= across) size++;
    for (let i = index + across; dark[i] && size <= MAX_THICKNESS; i += across) size++;
    return size;
  };
  for (let line = 0; line < lines; line++) {
    const start = line * across;
    let run = 0;
    for (let point = 0; point <= length; point++) {
      if (point < length && dark[start + point * along]) {
        run++;
        continue;
      }
      if (run >= MIN_LENGTH) {
        for (let back = point - run; back < point; back++) {
          const index = start + back * along;
          // Onde uma letra encosta na linha, ela é mais grossa e fica.
          if (thickness(index) <= MAX_THICKNESS) rule[index] = 1;
        }
      }
      run = 0;
    }
  }
}

/** Média dos vizinhos de cada ponto, com somas acumuladas para não depender do tamanho da janela. */
function localMean(gray: Uint8Array, width: number, height: number): Uint8Array {
  const sums = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += gray[y * width + x]!;
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1]! + row;
    }
  }
  const mean = new Uint8Array(gray.length);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - RADIUS) * (width + 1);
    const bottomRow = Math.min(height, y + RADIUS + 1);
    const bottom = bottomRow * (width + 1);
    const rows = bottomRow - Math.max(0, y - RADIUS);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - RADIUS);
      const right = Math.min(width, x + RADIUS + 1);
      const sum =
        sums[bottom + right]! - sums[top + right]! - sums[bottom + left]! + sums[top + left]!;
      mean[y * width + x] = sum / (rows * (right - left));
    }
  }
  return mean;
}
