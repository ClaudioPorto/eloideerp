/** Cada versão do app sai como uma release do repositório: ver `.github/scripts/publish-app.sh`. */
const REPOSITORY = 'ClaudioPorto/eloideerp';

/** `omotora.apk` é o de quem dirige. Os dois saem na mesma release. */
export type ApkName = 'eloideerp.apk' | 'omotora.apk';

/** Baixa sempre a versão mais nova, sem pedir login. */
export const apkUrl = (apk: ApkName): string =>
  `https://github.com/${REPOSITORY}/releases/latest/download/${apk}`;

export interface AppRelease {
  /** "App 0.1.0 (72)". */
  name: string;
  publishedAt: Date;
  bytes: number;
}

/**
 * Versão mais nova do app, `'none'` se ainda não há uma ou `'unknown'` se o GitHub não respondeu.
 * Neste último caso o arquivo pode existir, e a página ainda oferece o download.
 */
export async function latestAppRelease(apk: ApkName): Promise<AppRelease | 'none' | 'unknown'> {
  try {
    const response = await fetch(
      `https://api.github.com/repos/${REPOSITORY}/releases/latest`,
      // Sem login, o GitHub aceita poucas consultas por hora; a resposta serve a todos por 5 min.
      { next: { revalidate: 300 }, signal: AbortSignal.timeout(5000) },
    );
    if (response.status === 404) return 'none';
    if (!response.ok) return 'unknown';
    const release = (await response.json()) as {
      name: string;
      published_at: string;
      assets: { name: string; size: number }[];
    };
    const asset = release.assets.find(({ name }) => name === apk);
    if (!asset) return 'none';
    return { name: release.name, publishedAt: new Date(release.published_at), bytes: asset.size };
  } catch {
    return 'unknown';
  }
}

const MEGABYTES = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

export const formatMegabytes = (bytes: number): string => `${MEGABYTES.format(bytes / 1e6)} MB`;
