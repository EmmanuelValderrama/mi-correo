import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  LogOut,
  Moon,
  RefreshCw,
  Shield,
  Sun,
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
    <div className="h-full min-h-0 flex-1 overflow-y-auto bg-[var(--bg-canvas)]">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8 sm:py-8">
        <div className="border-b border-[var(--border-subtle)] pb-5">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Ajustes
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Configura tu OAuth Client ID de Google Cloud, conecta tus dos cuentas de Gmail y personaliza la apariencia.
          </p>
        </div>

        <div className="mt-6 space-y-6">
          {/* Origin URL for Google Cloud Console */}
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              1. Origen autorizado para Google Cloud
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Copia esta dirección exacta y agrégala en <strong>Orígenes de JavaScript autorizados</strong> dentro de tu credencial OAuth 2.0 (tipo Aplicación web) en Google Cloud Console.
            </p>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <code className="block flex-1 overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-2.5 font-mono text-xs text-[var(--text-primary)] select-all">
                {currentOrigin}
              </code>
              <button
                type="button"
                onClick={handleCopyOrigin}
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-transparent px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
              >
                {copiedOrigin ? (
                  <>
                    <Check className="h-4 w-4 text-[var(--accent-strong)]" />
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
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              2. OAuth Client ID de Google
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              El Client ID es un identificador público para aplicaciones de navegador. Asegúrate de habilitar la <strong>Gmail API</strong> en tu proyecto y agregar tus dos correos como usuarios de prueba si la pantalla de consentimiento está en modo prueba.
            </p>

            <form onSubmit={handleSave} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="oauth-client-id"
                  className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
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
                    className="min-h-[42px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-5 py-2 text-sm font-medium text-[var(--btn-primary-text)] transition-colors hover:bg-[var(--btn-primary-hover)] whitespace-nowrap"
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
                  <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                    El formato habitual termina en <span className="font-mono">.apps.googleusercontent.com</span>.
                  </p>
                )}
              </div>
            </form>
          </section>

          {/* Connected Accounts */}
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              3. Cuentas de Gmail (máximo 2)
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Cada cuenta se autoriza por separado con el selector oficial de Google.
            </p>

            {authError && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#a1554d]/40 bg-[#8f3a32]/10 px-3.5 py-3 text-xs text-[#6f2721] dark:border-[#c97c74]/40 dark:bg-[#c97c74]/15 dark:text-[#f5c7c1]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <div className="mt-4 divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)]">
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
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: isSlotTwo
                              ? 'var(--account-2-dot)'
                              : 'var(--account-1-dot)',
                          }}
                          aria-hidden="true"
                        />
                        <span
                          className="text-sm font-semibold"
                          style={{
                            color: isSlotTwo ? 'var(--account-2-fg)' : 'var(--account-1-fg)',
                          }}
                        >
                          Cuenta {slotId}
                        </span>
                        <span className="text-xs text-[var(--text-secondary)]">
                          · {account ? (account.needsReconnect ? 'Sesión vencida' : 'Conectada') : 'Sin conectar'}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-sm text-[var(--text-primary)]">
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
                            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-transparent px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50 whitespace-nowrap"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${isConnecting ? 'animate-spin' : ''}`} />
                            <span>{account.needsReconnect ? 'Reconectar' : 'Cambiar'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDisconnect(account)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#a1554d]/50 bg-transparent px-3.5 py-2 text-xs font-medium text-[#7e2f28] transition-colors hover:bg-[#8f3a32]/10 whitespace-nowrap dark:border-[#c97c74]/55 dark:text-[#f3c0ba] dark:hover:bg-[#c97c74]/15"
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
                          className="inline-flex min-h-[42px] items-center gap-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] shadow-xs transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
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
              <p className="mt-3 text-xs text-[var(--text-secondary)]">
                Guarda primero tu OAuth Client ID arriba para habilitar los botones de conexión.
              </p>
            )}
          </section>

          {/* Appearance & PWA */}
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Apariencia e instalación
            </h2>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)]">Tema de la interfaz</p>
                <p className="text-xs text-[var(--text-secondary)]">Elige entre modo claro y oscuro.</p>
              </div>
              <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-surface-muted)] p-1">
                <button
                  type="button"
                  onClick={() => onSetTheme('light')}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    !isDark
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" />
                  <span>Oscuro</span>
                </button>
              </div>
            </div>

            <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
              <PWAInstallButton />
            </div>
          </section>

          {/* Privacy & Permissions summary */}
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <Shield className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-strong)]" />
              <div className="space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Privacidad y seguridad
                </h2>
                <p>
                  Los tokens de acceso se guardan <strong>únicamente en la memoria</strong> de esta pestaña: no se envían a ningún servidor propio ni se almacenan en el disco del navegador. Al recargar o cerrar la pestaña deberás reconectar tus cuentas.
                </p>
                <p>
                  Nunca se piden contraseñas. Solo se solicitan los permisos{' '}
                  <span className="font-mono text-[var(--text-primary)]">gmail.modify</span> y{' '}
                  <span className="font-mono text-[var(--text-primary)]">gmail.settings.basic</span>{' '}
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
