import React, { useState } from 'react';
import {
  Check,
  Copy,
  LogOut,
  Moon,
  RefreshCw,
  Shield,
  Sun,
  AlertCircle,
} from 'lucide-react';
import type { AccountSlotId, MailAccount } from '../providers';
import { isLikelyGoogleClientId } from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  clientId: string;
  onSaveClientId: (value: string) => void;
  accounts: MailAccount[];
  connectingSlot: AccountSlotId | null;
  authError: string | null;
  onConnectAccount: (slotId: AccountSlotId) => void;
  onDisconnectAccount: (slotId: AccountSlotId) => void;
  isDark: boolean;
  onSetTheme: (mode: 'light' | 'dark') => void;
  onNotify: (msg: string) => void;
}

const GoogleGlyph: React.FC = () => (
  <svg
    viewBox="0 0 48 48"
    className="h-4 w-4 shrink-0"
    aria-hidden="true"
  >
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

export const SettingsView: React.FC<SettingsViewProps> = ({
  clientId,
  onSaveClientId,
  accounts,
  connectingSlot,
  authError,
  onConnectAccount,
  onDisconnectAccount,
  isDark,
  onSetTheme,
  onNotify,
}) => {
  const [draftClientId, setDraftClientId] = useState(clientId);
  const [copiedOrigin, setCopiedOrigin] = useState(false);
  const [savedClientIdFlag, setSavedClientIdFlag] = useState(false);
  const [pendingDisconnect, setPendingDisconnect] = useState<MailAccount | null>(null);

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const trimmedDraft = draftClientId.trim();
  const hasSavedClientId = clientId.trim().length > 0;
  const formatWarning = trimmedDraft.length > 0 && !isLikelyGoogleClientId(trimmedDraft);

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(currentOrigin);
      setCopiedOrigin(true);
      onNotify('Origen copiado al portapapeles.');
      window.setTimeout(() => setCopiedOrigin(false), 2200);
    } catch {
      onNotify('No se pudo copiar automáticamente. Selecciona y copia el texto.');
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveClientId(trimmedDraft);
    setSavedClientIdFlag(true);
    onNotify('OAuth Client ID guardado en este navegador.');
    window.setTimeout(() => setSavedClientIdFlag(false), 2200);
  };

  const slots: AccountSlotId[] = [1, 2];

  return (
    <div className="h-full min-h-0 flex-1 overflow-y-auto bg-[#F7F8FA] dark:bg-[#0B1120]">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8 sm:py-8">
        <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Ajustes
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Configura tu OAuth Client ID de Google Cloud, conecta tus dos cuentas de Gmail y personaliza la apariencia.
          </p>
        </div>

        <div className="mt-6 space-y-6">
          {/* Origin URL for Google Cloud Console */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              1. Origen autorizado para Google Cloud
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Copia esta dirección exacta y agrégala en <strong>Orígenes de JavaScript autorizados</strong> dentro de tu credencial OAuth 2.0 (tipo Aplicación web) en Google Cloud Console.
            </p>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <code className="block flex-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-800 select-all dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                {currentOrigin}
              </code>
              <button
                type="button"
                onClick={handleCopyOrigin}
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedOrigin ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    <span>Copiar origen</span>
                  </>
                )}
              </button>
            </div>
          </section>

          {/* OAuth Client ID */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              2. OAuth Client ID de Google
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              El Client ID es un identificador público para aplicaciones de navegador. Asegúrate de habilitar la <strong>Gmail API</strong> en tu proyecto y agregar tus dos correos como usuarios de prueba si la pantalla de consentimiento está en modo prueba.
            </p>

            <form onSubmit={handleSave} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="oauth-client-id"
                  className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Client ID
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="oauth-client-id"
                    type="text"
                    value={draftClientId}
                    onChange={(e) => setDraftClientId(e.target.value)}
                    placeholder="1234567890-abcdefg.apps.googleusercontent.com"
                    spellCheck={false}
                    autoComplete="off"
                    className="min-h-[42px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    {savedClientIdFlag ? (
                      <>
                        <Check className="h-4 w-4" />
                        <span>Guardado</span>
                      </>
                    ) : (
                      <span>Guardar</span>
                    )}
                  </button>
                </div>
                {formatWarning && (
                  <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">
                    El formato habitual termina en <span className="font-mono">.apps.googleusercontent.com</span>.
                  </p>
                )}
              </div>
            </form>
          </section>

          {/* Connected Accounts */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              3. Cuentas de Gmail (máximo 2)
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Cada cuenta se autoriza por separado con el selector oficial de Google.
            </p>

            {authError && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <div className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {slots.map((slotId) => {
                const account = accounts.find((a) => a.slotId === slotId);
                const isConnecting = connectingSlot === slotId;
                const isSlotTwo = slotId === 2;

                return (
                  <div
                    key={slotId}
                    className="flex flex-wrap items-center justify-between gap-4 p-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-semibold ${
                            isSlotTwo
                              ? 'text-teal-700 dark:text-teal-400'
                              : 'text-blue-700 dark:text-blue-400'
                          }`}
                        >
                          Cuenta {slotId}
                        </span>
                        {account ? (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            · {account.needsReconnect ? 'Sesión vencida' : 'Conectada'}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            · Sin conectar
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-sm text-slate-700 dark:text-slate-300">
                        {account ? account.email : 'Usa el selector de Google para vincular esta cuenta'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {account ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onConnectAccount(slotId)}
                            disabled={!hasSavedClientId || isConnecting}
                            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${isConnecting ? 'animate-spin' : ''}`} />
                            <span>{account.needsReconnect ? 'Reconectar' : 'Cambiar'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDisconnect(account)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 whitespace-nowrap dark:border-red-900/70 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/40"
                          >
                            <LogOut className="h-3.5 w-3.5" />
                            <span>Desconectar</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onConnectAccount(slotId)}
                          disabled={!hasSavedClientId || isConnecting}
                          className="inline-flex min-h-[42px] items-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-xs transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
                        >
                          <GoogleGlyph />
                          <span>{isConnecting ? 'Abriendo Google...' : 'Conectar con Google'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {!hasSavedClientId && (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Guarda primero tu OAuth Client ID arriba para habilitar los botones de conexión.
              </p>
            )}
          </section>

          {/* Appearance & PWA */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Apariencia e instalación
            </h2>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Tema de la interfaz</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Elige entre modo claro y oscuro.</p>
              </div>
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => onSetTheme('light')}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    !isDark
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" />
                  <span>Claro</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetTheme('dark')}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    isDark
                      ? 'bg-slate-950 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" />
                  <span>Oscuro</span>
                </button>
              </div>
            </div>

            <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
              <PWAInstallButton />
            </div>
          </section>

          {/* Privacy & Permissions summary */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <Shield className="mt-0.5 h-5 w-5 shrink-0 text-blue-700 dark:text-blue-400" />
              <div className="space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Privacidad y seguridad
                </h2>
                <p>
                  Los tokens de acceso se guardan <strong>únicamente en la memoria</strong> de esta pestaña: no se envían a ningún servidor propio ni se almacenan en el disco del navegador. Al recargar o cerrar la pestaña deberás reconectar tus cuentas.
                </p>
                <p>
                  Nunca se piden contraseñas. Solo se solicitan los permisos{' '}
                  <span className="font-mono text-slate-800 dark:text-slate-200">gmail.modify</span> y{' '}
                  <span className="font-mono text-slate-800 dark:text-slate-200">gmail.settings.basic</span>{' '}
                  para leer, enviar, archivar, mover a papelera, marcar leídos/no leídos y administrar filtros de bloqueo.
                </p>
                <p>
                  El cuerpo HTML de cada correo se sanea con DOMPurify y se muestra dentro de un iframe aislado sin permisos de ejecución de scripts y con imágenes remotas bloqueadas por defecto.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDisconnect)}
        title="Desconectar cuenta"
        description={
          pendingDisconnect && (
            <>
              Se revocará y eliminará de la memoria el token de acceso de{' '}
              <strong>{pendingDisconnect.email}</strong>.
            </>
          )
        }
        confirmLabel="Desconectar"
        variant="danger"
        onConfirm={() => {
          if (pendingDisconnect) {
            onDisconnectAccount(pendingDisconnect.slotId);
          }
          setPendingDisconnect(null);
        }}
        onCancel={() => setPendingDisconnect(null)}
      />
    </div>
  );
};
