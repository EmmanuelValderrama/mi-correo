import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Inbox,
  Mail,
  MailOpen,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AccountSlotId,
  BulkMailAction,
  MailAccount,
  MailFolder,
  MailSummary,
} from '../providers';
import { formatMailDate } from '../utils/formatters';

export type ScopeView = 'UNIFIED' | AccountSlotId;

interface EmailListPaneProps {
  scopeView: ScopeView;
  folder: MailFolder;
  accounts: MailAccount[];
  messages: MailSummary[];
  selectedKey: string | null;
  checkedKeys: Set<string>;
  onToggleCheck: (msg: MailSummary, shiftKey: boolean) => void;
  onToggleSelectAll: () => void;
  onClearSelection: () => void;
  onBulkAction: (action: BulkMailAction) => void;
  bulkBusy: boolean;
  bulkError: string | null;
  searchQuery: string;
  onSearchSubmit: (q: string) => void;
  onSelectMessage: (msg: MailSummary) => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  hasMore: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: string | null;
  onReconnectAccount: (slotId: AccountSlotId) => void;
  onOpenSettings: () => void;
}

const FOLDER_LABELS: Record<MailFolder, string> = {
  INBOX: 'Recibidos',
  SENT: 'Enviados',
  ALL: 'Todos los correos',
  TRASH: 'Papelera',
};

export function getMessageKey(msg: Pick<MailSummary, 'accountSlotId' | 'id'>): string {
  return `${msg.accountSlotId}:${msg.id}`;
}

export const EmailListPane: React.FC<EmailListPaneProps> = ({
  scopeView,
  folder,
  accounts,
  messages,
  selectedKey,
  checkedKeys,
  onToggleCheck,
  onToggleSelectAll,
  onClearSelection,
  onBulkAction,
  bulkBusy,
  bulkError,
  searchQuery,
  onSearchSubmit,
  onSelectMessage,
  onRefresh,
  onLoadMore,
  hasMore,
  isLoading,
  isLoadingMore,
  error,
  onReconnectAccount,
  onOpenSettings,
}) => {
  const [draftSearch, setDraftSearch] = useState(searchQuery);
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const longPressTimerRef = useRef<number | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);

  useEffect(() => {
    setDraftSearch(searchQuery);
  }, [searchQuery]);

  const loadedKeysCount = messages.reduce(
    (acc, msg) => (checkedKeys.has(getMessageKey(msg)) ? acc + 1 : acc),
    0
  );
  const checkedCount = checkedKeys.size;
  const allLoadedSelected = messages.length > 0 && loadedKeysCount === messages.length;
  const someLoadedSelected = loadedKeysCount > 0 && !allLoadedSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someLoadedSelected;
    }
  }, [someLoadedSelected, allLoadedSelected]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleRowTouchStart = (e: React.TouchEvent, msg: MailSummary) => {
    longPressTriggeredRef.current = false;
    const touch = e.touches[0];
    if (!touch) return;
    touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };

    clearLongPressTimer();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(15);
      }
      onToggleCheck(msg, false);
    }, 500);
  };

  const handleRowTouchMove = (e: React.TouchEvent) => {
    if (!touchStartPosRef.current) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = Math.abs(touch.clientX - touchStartPosRef.current.x);
    const dy = Math.abs(touch.clientY - touchStartPosRef.current.y);
    if (dx > 10 || dy > 10) {
      clearLongPressTimer();
    }
  };

  const handleRowTouchEnd = () => {
    clearLongPressTimer();
    touchStartPosRef.current = null;
  };

  const handleRowClick = (e: React.MouseEvent, msg: MailSummary) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      e.preventDefault();
      return;
    }

    if (e.shiftKey) {
      e.preventDefault();
      onToggleCheck(msg, true);
      return;
    }

    const isMobileViewport =
      typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches;
    if (isMobileViewport && checkedCount > 0) {
      onToggleCheck(msg, false);
      return;
    }

    onSelectMessage(msg);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchSubmit(draftSearch.trim());
  };

  const handleClearSearch = () => {
    setDraftSearch('');
    onSearchSubmit('');
  };

  const scopeTitle =
    scopeView === 'UNIFIED'
      ? FOLDER_LABELS[folder]
      : accounts.find((a) => a.slotId === scopeView)?.label || `Cuenta ${scopeView}`;

  const scopeSubtitle =
    scopeView === 'UNIFIED'
      ? accounts.length > 1
        ? `Bandeja unificada · ${accounts.length} cuentas`
        : accounts.length === 1
          ? accounts[0].email
          : 'Sin cuentas conectadas'
      : `${FOLDER_LABELS[folder]} · ${accounts.find((a) => a.slotId === scopeView)?.email || 'Desconectada'}`;

  const expiredAccounts = accounts.filter(
    (a) => a.needsReconnect && (scopeView === 'UNIFIED' || scopeView === a.slotId)
  );

  const selectedLabel =
    checkedCount === 1 ? '1 seleccionado' : `${checkedCount} seleccionados`;

  return (
    <section className="flex h-full min-h-0 w-full flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      {/* Header & Search */}
      <div className="shrink-0 border-b border-[var(--border-subtle)] px-4 pb-3 pt-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate font-display text-base font-semibold text-[var(--text-primary)]">
              {scopeTitle}
            </h2>
            <p className="truncate text-xs text-[var(--text-secondary)]">
              {scopeSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading || bulkBusy}
            aria-label="Actualizar correos"
            title="Actualizar"
            className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={draftSearch}
              onChange={(e) => setDraftSearch(e.target.value)}
              placeholder="Buscar en Gmail (ej: from:banco)"
              aria-label="Buscar correos"
              className="min-h-[40px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] pl-9 pr-8 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
            {draftSearch && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="min-h-[40px] shrink-0 rounded-lg border border-[var(--border-strong)] bg-transparent px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] whitespace-nowrap"
          >
            Buscar
          </button>
        </form>
      </div>

      {/* Multi-select / Bulk action bar */}
      {accounts.length > 0 && messages.length > 0 && (
        <div
          className={`shrink-0 border-b border-[var(--border-subtle)] px-3 py-2 transition-colors ${
            checkedCount > 0 ? 'bg-[var(--bg-selected)]' : 'bg-[var(--bg-surface-muted)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2.5 px-1 text-xs font-medium text-[var(--text-primary)] select-none">
              <input
                ref={selectAllRef}
                type="checkbox"
                checked={allLoadedSelected}
                onChange={onToggleSelectAll}
                disabled={bulkBusy || messages.length === 0}
                aria-label="Seleccionar todos los correos cargados"
                className="h-4 w-4 cursor-pointer rounded border-[var(--border-strong)] accent-[var(--btn-primary-bg)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
              />
              {checkedCount > 0 ? (
                <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                  {selectedLabel}
                </span>
              ) : (
                <span className="whitespace-nowrap">
                  Seleccionar todos{' '}
                  <span className="font-mono text-[var(--text-secondary)] tabular-nums">
                    ({messages.length})
                  </span>
                </span>
              )}
            </label>

            {checkedCount > 0 && (
              <button
                type="button"
                onClick={onClearSelection}
                disabled={bulkBusy}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-50 whitespace-nowrap"
              >
                <X className="h-3.5 w-3.5" />
                <span>Limpiar</span>
              </button>
            )}
          </div>

          {checkedCount > 0 && (
            <div
              className="mt-1.5 flex flex-wrap items-center gap-1.5"
              role="toolbar"
              aria-label="Acciones sobre correos seleccionados"
            >
              {folder === 'TRASH' ? (
                <button
                  type="button"
                  onClick={() => onBulkAction('restore')}
                  disabled={bulkBusy}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                  <span>Restaurar</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onBulkAction('trash')}
                    disabled={bulkBusy}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#a1554d]/50 bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[#7e2f28] transition-colors hover:bg-[#8f3a32]/10 disabled:opacity-50 whitespace-nowrap dark:border-[#c97c74]/50 dark:text-[#f3c0ba] dark:hover:bg-[#c97c74]/15"
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" />
                    <span>Papelera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onBulkAction('archive')}
                    disabled={bulkBusy}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Archive className="h-3.5 w-3.5 shrink-0" />
                    <span>Archivar</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => onBulkAction('markRead')}
                disabled={bulkBusy}
                title="Marcar como leído"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50 whitespace-nowrap"
              >
                <MailOpen className="h-3.5 w-3.5 shrink-0" />
                <span>Leído</span>
              </button>

              <button
                type="button"
                onClick={() => onBulkAction('markUnread')}
                disabled={bulkBusy}
                title="Marcar como no leído"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50 whitespace-nowrap"
              >
                <Mail className="h-3.5 w-3.5 shrink-0" />
                <span>No leído</span>
              </button>
            </div>
          )}

          {bulkBusy && (
            <p className="mt-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
              Aplicando cambios en Gmail...
            </p>
          )}
        </div>
      )}

      {/* Bulk partial/full error notice */}
      {bulkError && (
        <div className="shrink-0 border-b border-[var(--banner-warn-border)] bg-[var(--banner-warn-bg)] px-4 py-2.5 text-xs text-[var(--banner-warn-text)]">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{bulkError}</span>
          </div>
        </div>
      )}

      {/* Expired session notices */}
      {expiredAccounts.length > 0 && (
        <div className="shrink-0 space-y-2 border-b border-[var(--banner-warn-border)] bg-[var(--banner-warn-bg)] px-4 py-3">
          {expiredAccounts.map((acc) => (
            <div key={acc.slotId} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-[var(--banner-warn-text)]">
                Sesión vencida: <strong>{acc.email}</strong>
              </span>
              <button
                type="button"
                onClick={() => onReconnectAccount(acc.slotId)}
                className="shrink-0 rounded-md bg-[var(--btn-primary-bg)] px-2.5 py-1 font-medium text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] whitespace-nowrap"
              >
                Reconectar
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div className="shrink-0 border-b border-[#a1554d]/40 bg-[#8f3a32]/10 px-4 py-3 text-xs text-[#6f2721] dark:border-[#c97c74]/40 dark:bg-[#c97c74]/15 dark:text-[#f5c7c1]">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        </div>
      )}

      {/* Message list */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {accounts.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <Inbox className="h-9 w-9 text-[var(--text-muted)]" />
            <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
              No hay cuentas conectadas
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-[var(--text-secondary)]">
              Configura tu OAuth Client ID y conecta hasta dos cuentas de Gmail desde Ajustes.
            </p>
            <button
              type="button"
              onClick={onOpenSettings}
              className="mt-4 min-h-[40px] rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-sm font-medium text-[var(--btn-primary-text)] transition-colors hover:bg-[var(--btn-primary-hover)] whitespace-nowrap"
            >
              Ir a Ajustes
            </button>
          </div>
        ) : isLoading && messages.length === 0 ? (
          <div className="divide-y divide-[var(--border-subtle)]">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="space-y-2 px-4 py-3.5 animate-pulse">
                <div className="flex items-center justify-between gap-4">
                  <div className="h-3.5 w-36 rounded bg-[var(--bg-surface-muted)]" />
                  <div className="h-3 w-12 rounded bg-[var(--bg-surface-muted)]" />
                </div>
                <div className="h-3.5 w-4/5 rounded bg-[var(--bg-surface-muted)]" />
                <div className="h-3 w-full rounded bg-[var(--bg-hover)]" />
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <MailOpen className="h-9 w-9 text-[var(--text-muted)]" />
            <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
              {searchQuery ? 'Sin resultados para tu búsqueda' : 'No hay correos en esta vista'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {searchQuery
                ? 'Prueba con otras palabras o limpia el filtro.'
                : 'Cuando lleguen mensajes reales de Gmail aparecerán aquí.'}
            </p>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-[var(--border-subtle)]" role="list">
              {messages.map((msg) => {
                const key = getMessageKey(msg);
                const isSelected = selectedKey === key;
                const isChecked = checkedKeys.has(key);
                const isAccountTwo = msg.accountSlotId === 2;
                const senderOrRecipient =
                  folder === 'SENT' ? `Para: ${msg.to || '—'}` : msg.from.name || msg.from.email;

                return (
                  <li
                    key={key}
                    className={`flex items-stretch transition-colors ${
                      isChecked
                        ? 'bg-[var(--bg-selected)]'
                        : isSelected
                          ? 'bg-[var(--bg-active)]'
                          : 'hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {/* Checkbox column with deterministic 44px tap target and Shift+click support */}
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isChecked}
                      aria-label={`Seleccionar correo: ${msg.subject}`}
                      disabled={bulkBusy}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCheck(msg, e.shiftKey);
                      }}
                      className="flex min-w-[44px] shrink-0 cursor-pointer items-start justify-center pt-3.5 pl-2 pr-1 select-none focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--focus-ring)] disabled:opacity-50"
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-4 w-4 items-center justify-center rounded border transition-colors ${
                          isChecked
                            ? 'border-[var(--btn-primary-bg)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]'
                            : 'border-[var(--border-strong)] bg-[var(--bg-input)]'
                        }`}
                      >
                        {isChecked && (
                          <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M2.5 6.2L4.8 8.5L9.5 3.5" />
                          </svg>
                        )}
                      </span>
                    </button>

                    {/* Message summary button */}
                    <button
                      type="button"
                      onClick={(e) => handleRowClick(e, msg)}
                      onTouchStart={(e) => handleRowTouchStart(e, msg)}
                      onTouchMove={handleRowTouchMove}
                      onTouchEnd={handleRowTouchEnd}
                      onTouchCancel={handleRowTouchEnd}
                      onContextMenu={(e) => {
                        if (longPressTriggeredRef.current) e.preventDefault();
                      }}
                      className="block min-w-0 flex-1 py-3.5 pl-1 pr-4 text-left select-none lg:select-auto focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--focus-ring)]"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`truncate text-sm ${
                            msg.isUnread
                              ? 'font-semibold text-[var(--text-primary)]'
                              : 'font-medium text-[var(--text-secondary)]'
                          }`}
                        >
                          {senderOrRecipient}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                          {formatMailDate(msg.dateMs)}
                        </span>
                      </div>

                      <div className="mt-0.5 flex items-center gap-1.5">
                        {msg.isUnread && (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--unread-dot)]"
                            aria-label="No leído"
                          />
                        )}
                        <span
                          className={`truncate text-sm ${
                            msg.isUnread
                              ? 'font-semibold text-[var(--text-primary)]'
                              : 'text-[var(--text-primary)]/85'
                          }`}
                        >
                          {msg.subject}
                        </span>
                        {msg.hasAttachments && (
                          <Paperclip
                            className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                            aria-label="Tiene adjuntos"
                          />
                        )}
                      </div>

                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {msg.snippet || 'Sin vista previa'}
                      </p>

                      {scopeView === 'UNIFIED' && (
                        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                          <span
                            className="inline-flex items-center gap-1 font-medium"
                            style={{
                              color: isAccountTwo ? 'var(--account-2-fg)' : 'var(--account-1-fg)',
                            }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{
                                backgroundColor: isAccountTwo
                                  ? 'var(--account-2-dot)'
                                  : 'var(--account-1-dot)',
                              }}
                              aria-hidden="true"
                            />
                            Cuenta {msg.accountSlotId}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{msg.accountEmail}</span>
                        </div>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>

            {hasMore && (
              <div className="border-t border-[var(--border-subtle)] p-4">
                <button
                  type="button"
                  onClick={onLoadMore}
                  disabled={isLoadingMore || bulkBusy}
                  className="min-h-[42px] w-full rounded-lg border border-[var(--border-strong)] bg-transparent px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-60"
                >
                  {isLoadingMore ? 'Cargando más correos...' : 'Cargar más correos'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
