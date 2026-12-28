import { createHash, type KeyObject, sign } from 'node:crypto';
import { type Dps, dpsId, dpsInfo, NFSE_NAMESPACE } from './dps.ts';

const DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const C14N = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315';

export interface Signer {
  privateKey: KeyObject;
  /** Certificado de quem assina, em DER. */
  certificate: Buffer;
}

/**
 * Monta a DPS assinada (XMLDSig, dentro do próprio documento). O texto já nasce na forma canônica,
 * então não é preciso uma biblioteca de XML perto da chave privada.
 *
 * O manual integrado 1.00.02 ainda cita SHA-1. Usamos SHA-256; só o ambiente de testes do governo
 * confirma qual deles vale hoje.
 */
export function signedDps(dps: Dps, { privateKey, certificate }: Signer): string {
  const info = dpsInfo(dps);
  const digest = createHash('sha256').update(info).digest('base64');
  const signedInfo =
    `<SignedInfo xmlns="${DSIG}">` +
    `<CanonicalizationMethod Algorithm="${C14N}"></CanonicalizationMethod>` +
    '<SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"></SignatureMethod>' +
    `<Reference URI="#${dpsId(dps)}"><Transforms>` +
    `<Transform Algorithm="${DSIG}enveloped-signature"></Transform>` +
    `<Transform Algorithm="${C14N}"></Transform></Transforms>` +
    '<DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></DigestMethod>' +
    `<DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const signature = sign('sha256', Buffer.from(signedInfo), privateKey).toString('base64');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    `<DPS xmlns="${NFSE_NAMESPACE}" versao="1.02">${info}` +
    `<Signature xmlns="${DSIG}">${signedInfo}<SignatureValue>${signature}</SignatureValue>` +
    `<KeyInfo><X509Data><X509Certificate>${certificate.toString('base64')}</X509Certificate>` +
    '</X509Data></KeyInfo></Signature></DPS>'
  );
}
