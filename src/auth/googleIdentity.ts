import type { AccountSlotId } from '../providers/MailProvider';

export const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.settings.basic',
].join(' ');

export interface TokenResult {
  accessToken: string;
  expiresAt: number;
  scope: string;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GisErrorResponse {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

interface GoogleIdentityGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (response: GisTokenResponse) => void;
        error_callback?: (error: GisErrorResponse) => void;
      }) => GisTokenClient;
      revoke: (token: string, done?: () => void) => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentityGlobal;
  }
}

/**
 * Almacén de tokens estrictamente en memoria (nunca localStorage, sessionStorage ni cookies).
 */
const memoryTokens = new Map<AccountSlotId, TokenResult>();

export function getInMemoryToken(slotId: AccountSlotId): string | null {
  const entry = memoryTokens.get(slotId);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    return null;
  }
  return entry.accessToken;
}

export function getRawMemoryToken(slotId: AccountSlotId): TokenResult | null {
  return memoryTokens.get(slotId) ?? null;
}

export function setInMemoryToken(slotId: AccountSlotId, token: TokenResult): void {
  memoryTokens.set(slotId, token);
}

export function clearInMemoryToken(slotId: AccountSlotId): void {
  memoryTokens.delete(slotId);
}

export function revokeAndClearToken(slotId: AccountSlotId): Promise<void> {
  const entry = memoryTokens.get(slotId);
  memoryTokens.delete(slotId);
  if (!entry || !window.google?.accounts?.oauth2?.revoke) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    try {
      window.google!.accounts!.oauth2!.revoke(entry.accessToken, () => resolve());
    } catch {
      resolve();
    }
  });
}

function waitForGis(timeoutMs = 8000): Promise<NonNullable<GoogleIdentityGlobal['accounts']>['oauth2']> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      const oauth2 = window.google?.accounts?.oauth2;
      if (oauth2 && typeof oauth2.initTokenClient === 'function') {
        resolve(oauth2);
        return;
      }
      if (Date.now() - start >= timeoutMs) {
        reject(
          new Error(
            'No se pudo cargar Google Identity Services. Verifica tu conexión a internet o si un bloqueador impide cargar accounts.google.com.'
          )
        );
        return;
      }
      window.setTimeout(check, 150);
    };
    check();
  });
}

export async function requestAccountAccessToken(
  clientId: string,
  options?: { hint?: string; forceConsent?: boolean }
): Promise<TokenResult> {
  const trimmedClientId = clientId.trim();
  if (!trimmedClientId) {
    throw new Error('Primero configura tu OAuth Client ID en la pantalla de Ajustes.');
  }

  const oauth2 = await waitForGis();
  if (!oauth2) {
    throw new Error('Google Identity Services no está disponible en este navegador.');
  }

  return new Promise((resolve, reject) => {
    let settled = false;

    const finishResolve = (res: TokenResult) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };
    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: trimmedClientId,
        scope: GMAIL_SCOPES,
        callback: (response) => {
          if (response.error) {
            const desc = response.error_description || response.error;
            if (response.error === 'access_denied') {
              finishReject(new Error('Acceso denegado. Cancela o acepta los permisos solicitados para conectar la cuenta.'));
            } else {
              finishReject(new Error(`Google rechazó la autorización: ${desc}`));
            }
            return;
          }
          if (!response.access_token) {
            finishReject(new Error('Google no devolvió un token de acceso válido.'));
            return;
          }
          const expiresInSec = Number(response.expires_in) || 3599;
          // Margen de seguridad de 60 segundos antes de la expiración real
          const expiresAt = Date.now() + Math.max(expiresInSec - 60, 60) * 1000;
          finishResolve({
            accessToken: response.access_token,
            expiresAt,
            scope: response.scope || GMAIL_SCOPES,
          });
        },
        error_callback: (err) => {
          if (err.type === 'popup_closed') {
            finishReject(new Error('Se cerró la ventana de Google antes de completar la conexión.'));
          } else if (err.type === 'popup_failed_to_open') {
            finishReject(
              new Error('El navegador bloqueó la ventana emergente. Permite las ventanas emergentes para este sitio e inténtalo de nuevo.')
            );
          } else {
            finishReject(new Error(err.message || 'No se pudo completar la autenticación con Google.'));
          }
        },
      });

      const prompt = options?.forceConsent ? 'select_account consent' : 'select_account';
      tokenClient.requestAccessToken({
        prompt,
        ...(options?.hint ? { hint: options.hint } : {}),
      });
    } catch (e) {
      finishReject(
        e instanceof Error
          ? e
          : new Error('Error inesperado al iniciar el selector de cuentas de Google.')
      );
    }
  });
}

export function verifyGrantedScopes(scopeString: string): {
  hasModify: boolean;
  hasSettingsBasic: boolean;
} {
  const scopes = scopeString.split(/\s+/).filter(Boolean);
  return {
    hasModify: scopes.includes('https://www.googleapis.com/auth/gmail.modify'),
    hasSettingsBasic: scopes.includes('https://www.googleapis.com/auth/gmail.settings.basic'),
  };
}
