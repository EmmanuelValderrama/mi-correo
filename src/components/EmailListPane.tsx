import React, { useState } from 'react';
import {
  Paperclip,
  RefreshCw,
  Search,
  X,
  AlertCircle,
  Inbox,
  MailOpen,
} from 'lucide-react';
import type { AccountSlotId, MailAccount, MailFolder, MailSummary } from '../providers';
import { formatMailDate } from '../utils/formatters';

export type ScopeView = 'UNIFIED' | AccountSlotId;

interface EmailListPaneProps {
  scopeView: ScopeView;
  folder: MailFolder;
  accounts: MailAccount[];
  messages: MailSummary[];
  selectedKey: string | null;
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

function getMessageKey(msg: MailSummary): string {
  return `${msg.accountSlotId}:${msg.id}`;
}

export const EmailListPane: React.FC<EmailListPaneProps> = ({
  scopeView,
  folder,
  accounts,
  messages,
  selectedKey,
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

  return (
    <section className="flex h-full min-h-0 w-full flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      {/* Header & Search */}
      <div className="shrink-0 border-b border-slate-200 px-4 pb-3 pt-4 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {scopeTitle}
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {scopeSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            aria-label="Actualizar correos"
            title="Actualizar"
            className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={draftSearch}
              onChange={(e) => setDraftSearch(e.target.value)}
              placeholder="Buscar en Gmail (ej: from:banco)"
              aria-label="Buscar correos"
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
            />
            {draftSearch && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="min-h-[40px] shrink-0 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Buscar
          </button>
        </form>
      </div>

      {/* Expired session notices */}
      {expiredAccounts.length > 0 && (
        <div className="shrink-0 space-y-2 border-b border-amber-200 bg-amber-50/90 px-4 py-3 dark:border-amber-900/60 dark:bg-amber-950/40">
          {expiredAccounts.map((acc) => (
            <div key={acc.slotId} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-amber-900 dark:text-amber-200">
                Sesión vencida: <strong>{acc.email}</strong>
              </span>
              <button
                type="button"
                onClick={() => onReconnectAccount(acc.slotId)}
                className="shrink-0 rounded-md bg-amber-700 px-2.5 py-1 font-medium text-white hover:bg-amber-800 whitespace-nowrap dark:bg-amber-600 dark:hover:bg-amber-500"
              >
                Reconectar
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div className="shrink-0 border-b border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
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
            <Inbox className="h-9 w-9 text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
              No hay cuentas conectadas
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Configura tu OAuth Client ID y conecta hasta dos cuentas de Gmail desde Ajustes.
            </p>
            <button
              type="button"
              onClick={onOpenSettings}
              className="mt-4 min-h-[40px] rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              Ir a Ajustes
            </button>
          </div>
        ) : isLoading && messages.length === 0 ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="space-y-2 px-4 py-3.5 animate-pulse">
                <div className="flex items-center justify-between gap-4">
                  <div className="h-3.5 w-36 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3 w-12 rounded bg-slate-200 dark:bg-slate-800" />
                </div>
                <div className="h-3.5 w-4/5 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800/70" />
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <MailOpen className="h-9 w-9 text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
              {searchQuery ? 'Sin resultados para tu búsqueda' : 'No hay correos en esta vista'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {searchQuery
                ? 'Prueba con otras palabras o limpia el filtro.'
                : 'Cuando lleguen mensajes reales de Gmail aparecerán aquí.'}
            </p>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800/80" role="list">
              {messages.map((msg) => {
                const key = getMessageKey(msg);
                const isSelected = selectedKey === key;
                const isAccountTwo = msg.accountSlotId === 2;
                const accountLabel =
                  folder === 'SENT' ? `Para: ${msg.to || '—'}` : msg.from.name || msg.from.email;

                return (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => onSelectMessage(msg)}
                      className={`block w-full px-4 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-600 ${
                        isSelected
                          ? 'bg-blue-50/80 dark:bg-blue-950/35'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`truncate text-sm ${
                            msg.isUnread
                              ? 'font-semibold text-slate-900 dark:text-white'
                              : 'font-medium text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {accountLabel}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                          {formatMailDate(msg.dateMs)}
                        </span>
                      </div>

                      <div className="mt-0.5 flex items-center gap-1.5">
                        {msg.isUnread && (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600 dark:bg-blue-400"
                            aria-label="No leído"
                          />
                        )}
                        <span
                          className={`truncate text-sm ${
                            msg.isUnread
                              ? 'font-semibold text-slate-900 dark:text-slate-100'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {msg.subject}
                        </span>
                        {msg.hasAttachments && (
                          <Paperclip
                            className="h-3.5 w-3.5 shrink-0 text-slate-400"
                            aria-label="Tiene adjuntos"
                          />
                        )}
                      </div>

                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {msg.snippet || 'Sin vista previa'}
                      </p>

                      {scopeView === 'UNIFIED' && (
                        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span
                            className={`font-medium ${
                              isAccountTwo
                                ? 'text-teal-700 dark:text-teal-400'
                                : 'text-blue-700 dark:text-blue-400'
                            }`}
                          >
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
              <div className="border-t border-slate-100 p-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onLoadMore}
                  disabled={isLoadingMore}
                  className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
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
