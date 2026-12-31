import { readCsv } from './csv';
import { isOfx, readOfx } from './ofx';
import { type ReadStatement, UnreadableStatementError } from './types';

const MAX_BYTES = 5 * 1024 * 1024;

/** O arquivo não diz direito em que codificação está: o UTF-8 inválido denuncia a antiga. */
function decodeText(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Lê o extrato no próprio aparelho: o arquivo não é enviado nem guardado. */
export function readStatement(bytes: ArrayBuffer): ReadStatement {
  if (bytes.byteLength > MAX_BYTES) {
    throw new UnreadableStatementError('Este arquivo é grande demais. Baixe um período menor.');
  }
  const start = new TextDecoder('latin1').decode(bytes.slice(0, 1024));
  if (start.includes('%PDF-')) {
    throw new UnreadableStatementError(
      'O PDF ainda não serve para conferir. No banco, escolha OFX ou CSV ao exportar o extrato.',
    );
  }
  // Uma planilha do Excel é um arquivo compactado, ou o formato antigo dele.
  if (start.startsWith('PK') || start.startsWith('ÐÏ')) {
    throw new UnreadableStatementError(
      'A planilha do Excel ainda não serve para conferir. Escolha OFX ou CSV ao exportar o extrato.',
    );
  }
  const text = decodeText(bytes);
  if (/<OFC>/i.test(text)) {
    throw new UnreadableStatementError(
      'Este é o formato OFC, mais antigo. No banco, escolha OFX ao exportar o extrato.',
    );
  }
  const statement = isOfx(text) ? readOfx(text) : readCsv(text);
  if (statement.lines.length === 0) {
    throw new UnreadableStatementError('Este extrato não tem nenhum movimento.');
  }
  return statement;
}
