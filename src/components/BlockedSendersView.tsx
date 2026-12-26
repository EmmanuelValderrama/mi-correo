import React, { useState } from 'react';
import { AlertCircle, Ban, RefreshCw, ShieldCheck, Trash2, Plus } from 'lucide-react';
import type { AccountSlotId, BlockedSenderRule, MailAccount } from '../providers';
import { ConfirmDialog } from './ConfirmDialog';

interface BlockedSendersViewProps {
  accounts: MailAccount[];
  rules: BlockedSenderRule[];
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  onBlockManual: (senderEmail: string, targetSlots: AccountSlotId[]) => Promise<void>;
  onUnblock: (rule: BlockedSenderRule) => Promise<void>;
  onOpenSettings: () => void;
}

export const BlockedSendersView: React.FC<BlockedSendersViewProps> = ({
  accounts,
  rules,
  isLoading,
  error,
  onRefresh,
  onBlockManual,
  onUnblock,
  onOpenSettings,
}) => {
  const [accountFilter, setAccountFilter] = useState<'ALL' | AccountSlotId>('ALL');
  const [manualEmail, setManualEmail] = useState('');
  const [manualScope, setManualScope] = useState<'ALL' | AccountSlotId>('ALL');
  const [manualError, setManualError] = useState<string | null>(null);
  const [pendingManualBlock, setPendingManualBlock] = useState<{
    email: string;
    slots: AccountSlotId[];
  } | null>(null);
  const [pendingUnblock, setPendingUnblock] = useState<BlockedSenderRule | null>(null);
  const [busy, setBusy] = useState(false);

  const visibleRules =
    accountFilter === 'ALL'
      ? rules
      : rules.filter((r) => r.accountSlotId === accountFilter);

  const handlePrepareManualBlock = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);
    const cleaned = manualEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setManualError('Introduce una dirección de correo válida (por ejemplo: boletin@dominio.com).');
      return;
    }
    const targetSlots: AccountSlotId[] =
      manualScope === 'ALL'
        ? accounts.map((a) => a.slotId)
        : accounts.some((a) => a.slotId === manualScope)
          ? [manualScope]
          : accounts.map((a) => a.slotId);
    if (targetSlots.length === 0) {
      setManualError('Conecta al menos una cuenta de Gmail para crear filtros.');
      return;
    }
    setPendingManualBlock({ email: cleaned, slots: targetSlots });
  };

  const handleConfirmManualBlock = async () => {
    if (!pendingManualBlock) return;
    setBusy(true);
    try {
      await onBlockManual(pendingManualBlock.email, pendingManualBlock.slots);
      setManualEmail('');
      setPendingManualBlock(null);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmUnblock = async () => {
    if (!pendingUnblock) return;
    setBusy(true);
    try {
      await onUnblock(pendingUnblock);
      setPendingUnblock(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full min-h-0 flex-1 overflow-y-auto bg-[#F7F8FA] dark:bg-[#0B1120]">
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              Bloqueados
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Filtros reales de Gmail que envían correos del remitente directo a la papelera y los quitan de Recibidos.
            </p>
          </div>
          {accounts.length > 0 && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Actualizar lista</span>
            </button>
          )}
        </div>

        {accounts.length === 0 ? (
          <div className="mt-8 rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <Ban className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
            <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
              Conecta una cuenta para ver tus filtros
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
              Los bloqueos se almacenan directamente en los filtros de tu cuenta de Gmail usando el permiso de configuración básica.
            </p>
            <button
              type="button"
              onClick={onOpenSettings}
              className="mt-5 min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              Ir a Ajustes
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            {/* Manual block form */}
            <form
              onSubmit={handlePrepareManualBlock}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Bloquear una dirección manualmente
              </h2>
              <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
                <input
                  type="email"
                  value={manualEmail}
                  onChange={(e) => setManualEmail(e.target.value)}
                  placeholder="remitente@ejemplo.com"
                  aria-label="Dirección de correo a bloquear"
                  className="min-h-[42px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                {accounts.length > 1 && (
                  <select
                    value={manualScope}
                    onChange={(e) =>
                      setManualScope(
                        e.target.value === 'ALL'
                          ? 'ALL'
                          : (Number(e.target.value) as AccountSlotId)
                      )
                    }
                    aria-label="Cuenta donde aplicar el bloqueo"
                    className="min-h-[42px] rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="ALL">Las dos cuentas</option>
                    {accounts.map((acc) => (
                      <option key={acc.slotId} value={acc.slotId}>
                        Solo Cuenta {acc.slotId}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="submit"
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 whitespace-nowrap dark:bg-red-600 dark:hover:bg-red-500"
                >
                  <Plus className="h-4 w-4" />
                  <span>Bloquear</span>
                </button>
              </div>
              {manualError && (
                <p className="mt-2 text-xs text-red-700 dark:text-red-400">{manualError}</p>
              )}
            </form>

            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Account filter tabs */}
            {accounts.length > 1 && (
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 w-fit dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => setAccountFilter('ALL')}
                  className={`min-h-[34px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    accountFilter === 'ALL'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Todas ({rules.length})
                </button>
                {accounts.map((acc) => {
                  const count = rules.filter((r) => r.accountSlotId === acc.slotId).length;
                  return (
                    <button
                      key={acc.slotId}
                      type="button"
                      onClick={() => setAccountFilter(acc.slotId)}
                      className={`min-h-[34px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                        accountFilter === acc.slotId
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                      }`}
                    >
                      Cuenta {acc.slotId} ({count})
                    </button>
                  );
                })}
              </div>
            )}

            {/* Rules list */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              {isLoading && visibleRules.length === 0 ? (
                <div className="divide-y divide-slate-100 p-4 dark:divide-slate-800">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="flex items-center justify-between py-3 animate-pulse">
                      <div className="space-y-1.5">
                        <div className="h-4 w-56 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3 w-40 rounded bg-slate-100 dark:bg-slate-800/70" />
                      </div>
                      <div className="h-9 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                    </div>
                  ))}
                </div>
              ) : visibleRules.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <ShieldCheck className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
                  <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
                    No hay remitentes bloqueados
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Usa el botón «Bloquear remitente» al abrir un correo o agrégalo arriba.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800" role="list">
                  {visibleRules.map((rule) => {
                    const isAccountTwo = rule.accountSlotId === 2;
                    return (
                      <li
                        key={`${rule.accountSlotId}:${rule.filterId}`}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-mono text-sm font-medium text-slate-900 dark:text-slate-100">
                            {rule.senderPattern}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                            <span
                              className={
                                isAccountTwo
                                  ? 'font-medium text-teal-700 dark:text-teal-400'
                                  : 'font-medium text-blue-700 dark:text-blue-400'
                              }
                            >
                              Cuenta {rule.accountSlotId}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{rule.accountEmail}</span>
                            <span aria-hidden="true">·</span>
                            <span>Acción: omitir Recibidos y mover a Papelera</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setPendingUnblock(rule)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Trash2 className="h-3.5 w-3.5 shrink-0" />
                          <span>Desbloquear</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Confirm manual block */}
      <ConfirmDialog
        open={Boolean(pendingManualBlock)}
        title="Confirmar bloqueo de remitente"
        description={
          pendingManualBlock && (
            <>
              Se creará un filtro en Gmail para <strong>{pendingManualBlock.email}</strong> que
              omite Recibidos y envía los correos futuros a la Papelera en{' '}
              <strong>
                {pendingManualBlock.slots.length === 2
                  ? 'ambas cuentas conectadas'
                  : `Cuenta ${pendingManualBlock.slots[0]}`}
              </strong>
              .
            </>
          )
        }
        confirmLabel="Bloquear remitente"
        variant="danger"
        busy={busy}
        onConfirm={handleConfirmManualBlock}
        onCancel={() => setPendingManualBlock(null)}
      />

      {/* Confirm unblock */}
      <ConfirmDialog
        open={Boolean(pendingUnblock)}
        title="Desbloquear remitente"
        description={
          pendingUnblock && (
            <>
              Se eliminará el filtro de Gmail para{' '}
              <strong className="font-mono">{pendingUnblock.senderPattern}</strong> en{' '}
              <strong>{pendingUnblock.accountEmail}</strong>. Los correos futuros volverán a entrar en Recibidos.
            </>
          )
        }
        confirmLabel="Desbloquear"
        busy={busy}
        onConfirm={handleConfirmUnblock}
        onCancel={() => setPendingUnblock(null)}
      />
    </div>
  );
};
