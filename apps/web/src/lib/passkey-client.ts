import {
  platformAuthenticatorIsAvailable,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import { useEffect, useState } from 'react';
import { type ActionResult, callApi, jsonPost } from './api-client';
import { authErrorMessage } from './auth-errors';
import { remember } from './device-memory';
import { deviceName } from './device-name';

const NOT_CONFIRMED: ActionResult = {
  ok: false,
  message: 'A confirmação não foi feita. Tente de novo.',
};

const errorName = (error: unknown) => (error instanceof Error ? error.name : '');

/** Se o aparelho confirma a pessoa por digital, rosto ou PIN. `undefined` enquanto não se sabe. */
export function useDeviceUnlock(): boolean | undefined {
  const [available, setAvailable] = useState<boolean>();
  useEffect(() => {
    let mounted = true;
    void platformAuthenticatorIsAvailable()
      .catch(() => false)
      .then((value) => mounted && setAvailable(value));
    return () => {
      mounted = false;
    };
  }, []);
  return available;
}

/** Busca o desafio, pede a confirmação ao aparelho e envia a resposta assinada. */
async function ceremony<Options>(
  optionsPath: string,
  verifyPath: string,
  confirm: (options: Options) => Promise<object>,
): Promise<ActionResult> {
  let failure = '';
  const toMessage = (status: number, { code }: { code?: string }) => {
    failure = code ?? '';
    return authErrorMessage(status, code);
  };
  let options: Options | undefined;
  const asked = await callApi(`auth/passkey/${optionsPath}`, {}, toMessage, async (response) => {
    options = (await response.json()) as Options;
  });
  if (!asked.ok) return asked;
  const body = await confirm(options!);
  const result = await callApi(`auth/passkey/${verifyPath}`, jsonPost(body), toMessage);
  // O aparelho foi removido da conta, ou a senha mudou: aqui o botão não serve mais.
  if (failure === 'PASSKEY_NOT_FOUND') remember('biometria', null);
  return result;
}

export async function enableBiometrics(): Promise<ActionResult> {
  try {
    const result = await ceremony<PublicKeyCredentialCreationOptionsJSON>(
      'generate-register-options',
      'verify-registration',
      async (optionsJSON) => ({
        name: deviceName(navigator.userAgent),
        response: await startRegistration({ optionsJSON }),
      }),
    );
    if (result.ok) remember('biometria', 'ativa');
    return result;
  } catch (error) {
    // O aparelho já estava na conta; o navegador é que tinha esquecido.
    if (errorName(error) !== 'InvalidStateError') return NOT_CONFIRMED;
    remember('biometria', 'ativa');
    return { ok: true };
  }
}

export async function signInWithBiometrics(): Promise<ActionResult> {
  try {
    return await ceremony<PublicKeyCredentialRequestOptionsJSON>(
      'generate-authenticate-options',
      'verify-authentication',
      async (optionsJSON) => ({ response: await startAuthentication({ optionsJSON }) }),
    );
  } catch {
    return NOT_CONFIRMED;
  }
}

export const removeDevice = (id: string): Promise<ActionResult> =>
  callApi('auth/passkey/delete-passkey', jsonPost({ id }), (status, { code }) =>
    authErrorMessage(status, code),
  );
