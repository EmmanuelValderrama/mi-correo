import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Folder,
  Inbox,
  Layers,
  Menu,
  Moon,
  PenSquare,
  Send,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearInMemoryToken,
  getInMemoryToken,
  requestAccountAccessToken,
  revokeAndClearToken,
  setInMemoryToken,
  verifyGrantedScopes,
} from './auth/googleIdentity';
import { BlockedSendersView } from './components/BlockedSendersView';
import { ComposerModal, type ComposerInitialState } from './components/ComposerModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { EmailListPane, type ScopeView } from './components/EmailListPane';
import { EmailReaderPane } from './components/EmailReaderPane';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsView } from './components/SettingsView';
import { useTheme } from './hooks/useTheme';
import {
  getMailProvider,
  type AccountSlotId,
  type BlockedSenderRule,
  type MailAccount,
  type MailAttachment,
  type MailAuthError,
  type MailDetail,
  type MailFolder,
  type MailSummary,
} from './providers';

const CLIENT_ID_STORAGE_KEY = 'mi_correo_oauth_client_id';
const PAGE_SIZE = 20;

type ActiveSection = 'MAIL' | 'BLOCKED' | 'SETTINGS';

function getInitialClientId(): string {
  try {
    return localStorage.getItem(CLIENT_ID_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function isAuthError(err: unknown): err is MailAuthError {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'isAuthError' in err &&
      (err as MailAuthError).isAuthError
  );
}

export default function App() {
  const { isDark, setTheme, toggleTheme } = useTheme();
  const provider = useMemo(() => getMailProvider('gmail'), []);

  // Only non-sensitive Client ID lives in localStorage; tokens stay strictly in memory.
  const [clientId, setClientId] = useState<string>(getInitialClientId);
  const [accounts, setAccounts] = useState<MailAccount[]>([]);
  const [connectingSlot, setConnectingSlot] = useState<AccountSlotId | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Navigation state
  const [activeSection, setActiveSection] = useState<ActiveSection>('MAIL');
  const [scopeView, setScopeView] = useState<ScopeView>('UNIFIED');
  const [folder, setFolder] = useState<MailFolder>('INBOX');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Mailbox state
  const [messages, setMessages] = useState<MailSummary[]>([]);
  const [pageTokens, setPageTokens] = useState<Partial<Record<AccountSlotId, string | null>>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Reading state
  const [selectedMessage, setSelectedMessage] = useState<MailDetail | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Blocked filters state
  const [blockedRules, setBlockedRules] = useState<BlockedSenderRule[]>([]);
  const [isLoadingBlocked, setIsLoadingBlocked] = useState(false);
  const [blockedError, setBlockedError] = useState<string | null>(null);

  // Modals
  const [composerState, setComposerState] = useState<ComposerInitialState | null>(null);
  const [pendingTrash, setPendingTrash] = useState<MailDetail | null>(null);
  const [pendingBlock, setPendingBlock] = useState<{
    message: MailDetail;
    scope: 'SINGLE' | 'BOTH';
  } | null>(null);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const markAccountExpired = useCallback((slotId: AccountSlotId) => {
    clearInMemoryToken(slotId);
    setAccounts((prev) =>
      prev.map((a) => (a.slotId === slotId ? { ...a, needsReconnect: true } : a))
    );
  }, []);

  const saveClientId = useCallback((value: string) => {
    setClientId(value);
    try {
      if (value) localStorage.setItem(CLIENT_ID_STORAGE_KEY, value);
      else localStorage.removeItem(CLIENT_ID_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const activeTargetAccounts = useMemo(() => {
    if (scopeView === 'UNIFIED') return accounts;
    return accounts.filter((a) => a.slotId === scopeView);
  }, [accounts, scopeView]);

  const fetchMessages = useCallback(
    async (options?: { append?: boolean; targetAccounts?: MailAccount[]; overrideQuery?: string; overrideFolder?: MailFolder }) => {
      const append = options?.append ?? false;
      const targets = options?.targetAccounts ?? activeTargetAccounts;
      const currentQuery = options?.overrideQuery ?? searchQuery;
      const currentFolder = options?.overrideFolder ?? folder;

      if (targets.length === 0) {
        if (!append) {
          setMessages([]);
          setPageTokens({});
        }
        return;
      }

      if (append) setIsLoadingMore(true);
      else setIsLoadingList(true);
      setListError(null);

      try {
        const nextTokens: Partial<Record<AccountSlotId, string | null>> = append ? { ...pageTokens } : {};
        const fetchedLists: MailSummary[][] = [];
        const errors: string[] = [];

        await Promise.all(
          targets.map(async (acc) => {
            if (append && pageTokens[acc.slotId] === null) {
              return;
            }
            const token = getInMemoryToken(acc.slotId);
            if (!token) {
              markAccountExpired(acc.slotId);
              return;
            }
            try {
              const res = await provider.listMessages(acc, token, {
                folder: currentFolder,
                query: currentQuery,
                pageSize: PAGE_SIZE,
                pageToken: append ? pageTokens[acc.slotId] || undefined : undefined,
              });
              fetchedLists.push(res.messages);
              nextTokens[acc.slotId] = res.nextPageToken;
            } catch (err) {
              if (isAuthError(err)) {
                markAccountExpired(acc.slotId);
              }
              errors.push(
                `${acc.email}: ${err instanceof Error ? err.message : 'Error al cargar correos.'}`
              );
            }
          })
        );

        const mergedNew = fetchedLists.flat();
        setPageTokens(nextTokens);
        setMessages((prev) => {
          const base = append ? [...prev, ...mergedNew] : mergedNew;
          const dedup = new Map<string, MailSummary>();
          for (const m of base) {
            dedup.set(`${m.accountSlotId}:${m.id}`, m);
          }
          return Array.from(dedup.values()).sort((a, b) => b.dateMs - a.dateMs);
        });

        if (errors.length > 0) {
          setListError(errors.join(' '));
        }
      } finally {
        setIsLoadingList(false);
        setIsLoadingMore(false);
      }
    },
    [activeTargetAccounts, searchQuery, folder, pageTokens, provider, markAccountExpired]
  );

  const fetchBlockedSenders = useCallback(
    async (targetAccounts?: MailAccount[]) => {
      const targets = targetAccounts ?? accounts;
      if (targets.length === 0) {
        setBlockedRules([]);
        return;
      }
      setIsLoadingBlocked(true);
      setBlockedError(null);
      try {
        const lists: BlockedSenderRule[][] = [];
        const errors: string[] = [];
        await Promise.all(
          targets.map(async (acc) => {
            const token = getInMemoryToken(acc.slotId);
            if (!token) {
              markAccountExpired(acc.slotId);
              return;
            }
            try {
              const rules = await provider.listBlockedSenders(acc, token);
              lists.push(rules);
            } catch (err) {
              if (isAuthError(err)) markAccountExpired(acc.slotId);
              errors.push(
                `${acc.email}: ${err instanceof Error ? err.message : 'No se pudieron leer los filtros.'}`
              );
            }
          })
        );
        const flat = lists
          .flat()
          .sort((a, b) => a.senderPattern.localeCompare(b.senderPattern));
        setBlockedRules(flat);
        if (errors.length > 0) setBlockedError(errors.join(' '));
      } finally {
        setIsLoadingBlocked(false);
      }
    },
    [accounts, provider, markAccountExpired]
  );

  // Trigger mailbox load when switching scope, folder, search, or connected accounts count
  const connectedSignature = accounts
    .map((a) => `${a.slotId}:${a.email}:${a.needsReconnect ? '0' : '1'}`)
    .join('|');

  useEffect(() => {
    if (accounts.length === 0) {
      setMessages([]);
      setSelectedMessage(null);
      setSelectedKey(null);
      setBlockedRules([]);
      return;
    }
    if (activeSection === 'MAIL') {
      void fetchMessages({ append: false });
    } else if (activeSection === 'BLOCKED') {
      void fetchBlockedSenders();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectedSignature, scopeView, folder, searchQuery, activeSection]);

  const handleConnectAccount = async (slotId: AccountSlotId) => {
    setAuthError(null);
    setConnectingSlot(slotId);
    try {
      const tokenResult = await requestAccountAccessToken(clientId);
      const granted = verifyGrantedScopes(tokenResult.scope);
      if (!granted.hasModify || !granted.hasSettingsBasic) {
        throw new Error(
          'Debes aceptar ambos permisos de Gmail (modificar correos y configuración básica de filtros) para usar Mi Correo.'
        );
      }

      const profile = await provider.getProfile(tokenResult.accessToken);
      const otherSlot = accounts.find((a) => a.slotId !== slotId);
      if (otherSlot && otherSlot.email.toLowerCase() === profile.email.toLowerCase()) {
        throw new Error(
          `La cuenta ${profile.email} ya está conectada en Cuenta ${otherSlot.slotId}. Elige otra cuenta de Gmail.`
        );
      }

      setInMemoryToken(slotId, tokenResult);
      const nextAccount: MailAccount = {
        slotId,
        provider: 'gmail',
        email: profile.email,
        label: `Cuenta ${slotId}`,
        messagesTotal: profile.messagesTotal,
        threadsTotal: profile.threadsTotal,
        expiresAt: tokenResult.expiresAt,
        needsReconnect: false,
      };

      setAccounts((prev) => {
        const filtered = prev.filter((a) => a.slotId !== slotId);
        return [...filtered, nextAccount].sort((a, b) => a.slotId - b.slotId);
      });

      notify(`Cuenta ${slotId} conectada: ${profile.email}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'No se pudo conectar la cuenta.');
    } finally {
      setConnectingSlot(null);
    }
  };

  const handleDisconnectAccount = async (slotId: AccountSlotId) => {
    await revokeAndClearToken(slotId);
    setAccounts((prev) => prev.filter((a) => a.slotId !== slotId));
    setMessages((prev) => prev.filter((m) => m.accountSlotId !== slotId));
    setBlockedRules((prev) => prev.filter((r) => r.accountSlotId !== slotId));
    if (selectedMessage?.accountSlotId === slotId) {
      setSelectedMessage(null);
      setSelectedKey(null);
    }
    if (scopeView === slotId) {
      setScopeView('UNIFIED');
    }
    notify(`Cuenta ${slotId} desconectada.`);
  };

  const handleSelectMessage = async (summary: MailSummary) => {
    const key = `${summary.accountSlotId}:${summary.id}`;
    setSelectedKey(key);
    setDetailError(null);
    setIsLoadingDetail(true);

    const token = getInMemoryToken(summary.accountSlotId);
    if (!token) {
      markAccountExpired(summary.accountSlotId);
      setIsLoadingDetail(false);
      setDetailError('La sesión de esta cuenta expiró. Reconéctala desde Ajustes.');
      return;
    }

    try {
      const detail = await provider.getMessage(
        { slotId: summary.accountSlotId, email: summary.accountEmail },
        token,
        summary.id
      );
      setSelectedMessage(detail);

      // Mark as read automatically when opened
      if (detail.isUnread) {
        try {
          await provider.setReadState(token, detail.id, true);
          setSelectedMessage((prev) =>
            prev && prev.id === detail.id && prev.accountSlotId === detail.accountSlotId
              ? { ...prev, isUnread: false }
              : prev
          );
          setMessages((prev) =>
            prev.map((m) =>
              m.id === detail.id && m.accountSlotId === detail.accountSlotId
                ? { ...m, isUnread: false }
                : m
            )
          );
        } catch {
          // Non-fatal if marking read fails silently
        }
      }
    } catch (err) {
      if (isAuthError(err)) markAccountExpired(summary.accountSlotId);
      setDetailError(err instanceof Error ? err.message : 'No se pudo cargar el mensaje.');
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleArchive = async (msg: MailDetail) => {
    const token = getInMemoryToken(msg.accountSlotId);
    if (!token) {
      markAccountExpired(msg.accountSlotId);
      return;
    }
    setActionBusy(true);
    try {
      await provider.archiveMessage(token, msg.id);
      if (folder === 'INBOX') {
        setMessages((prev) =>
          prev.filter((m) => !(m.accountSlotId === msg.accountSlotId && m.id === msg.id))
        );
        setSelectedMessage(null);
        setSelectedKey(null);
      } else {
        setSelectedMessage((prev) => (prev ? { ...prev, isInInbox: false } : null));
      }
      notify('Correo archivado.');
    } catch (err) {
      if (isAuthError(err)) markAccountExpired(msg.accountSlotId);
      notify(err instanceof Error ? err.message : 'No se pudo archivar el correo.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmTrash = async () => {
    if (!pendingTrash) return;
    const msg = pendingTrash;
    const token = getInMemoryToken(msg.accountSlotId);
    if (!token) {
      markAccountExpired(msg.accountSlotId);
      setPendingTrash(null);
      return;
    }
    setActionBusy(true);
    try {
      await provider.trashMessage(token, msg.id);
      setMessages((prev) =>
        prev.filter((m) => !(m.accountSlotId === msg.accountSlotId && m.id === msg.id))
      );
      setSelectedMessage(null);
      setSelectedKey(null);
      setPendingTrash(null);
      notify('Correo movido a la papelera.');
    } catch (err) {
      if (isAuthError(err)) markAccountExpired(msg.accountSlotId);
      notify(err instanceof Error ? err.message : 'No se pudo mover a la papelera.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRestore = async (msg: MailDetail) => {
    const token = getInMemoryToken(msg.accountSlotId);
    if (!token) {
      markAccountExpired(msg.accountSlotId);
      return;
    }
    setActionBusy(true);
    try {
      await provider.untrashMessage(token, msg.id);
      if (folder === 'TRASH') {
        setMessages((prev) =>
          prev.filter((m) => !(m.accountSlotId === msg.accountSlotId && m.id === msg.id))
        );
        setSelectedMessage(null);
        setSelectedKey(null);
      } else {
        setSelectedMessage((prev) => (prev ? { ...prev, isInTrash: false } : null));
      }
      notify('Correo restaurado de la papelera.');
    } catch (err) {
      if (isAuthError(err)) markAccountExpired(msg.accountSlotId);
      notify(err instanceof Error ? err.message : 'No se pudo restaurar el correo.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleRead = async (msg: MailDetail) => {
    const token = getInMemoryToken(msg.accountSlotId);
    if (!token) {
      markAccountExpired(msg.accountSlotId);
      return;
    }
    const targetRead = msg.isUnread;
    setActionBusy(true);
    try {
      await provider.setReadState(token, msg.id, targetRead);
      setSelectedMessage((prev) => (prev ? { ...prev, isUnread: !targetRead } : null));
      setMessages((prev) =>
        prev.map((m) =>
          m.accountSlotId === msg.accountSlotId && m.id === msg.id
            ? { ...m, isUnread: !targetRead }
            : m
        )
      );
      notify(targetRead ? 'Marcado como leído.' : 'Marcado como no leído.');
    } catch (err) {
      if (isAuthError(err)) markAccountExpired(msg.accountSlotId);
      notify(err instanceof Error ? err.message : 'No se pudo actualizar el estado.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDownloadAttachment = async (msg: MailDetail, att: MailAttachment) => {
    const token = getInMemoryToken(msg.accountSlotId);
    if (!token) {
      markAccountExpired(msg.accountSlotId);
      return;
    }
    try {
      const bytes = await provider.getAttachment(token, msg.id, att.attachmentId);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy], { type: att.mimeType || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = att.filename || 'adjunto';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      if (isAuthError(err)) markAccountExpired(msg.accountSlotId);
      notify(err instanceof Error ? err.message : 'No se pudo descargar el adjunto.');
    }
  };

  const handleSendMail = async (payload: {
    accountSlotId: AccountSlotId;
    to: string;
    cc?: string;
    subject: string;
    bodyText: string;
    threadId?: string;
    inReplyTo?: string;
    references?: string;
  }) => {
    const token = getInMemoryToken(payload.accountSlotId);
    if (!token) {
      markAccountExpired(payload.accountSlotId);
      throw new Error('La sesión de la cuenta remitente venció. Reconéctala desde Ajustes.');
    }
    await provider.sendMessage(token, payload);
    notify('Correo enviado.');
    if (folder === 'SENT') {
      void fetchMessages({ append: false });
    }
  };

  const handleBlockSenderSlots = async (senderEmail: string, targetSlots: AccountSlotId[]) => {
    const createdRules: BlockedSenderRule[] = [];
    const errors: string[] = [];

    for (const slotId of targetSlots) {
      const acc = accounts.find((a) => a.slotId === slotId);
      if (!acc) continue;
      const token = getInMemoryToken(slotId);
      if (!token) {
        markAccountExpired(slotId);
        errors.push(`Cuenta ${slotId}: sesión vencida.`);
        continue;
      }
      try {
        const rule = await provider.blockSender(acc, token, senderEmail);
        createdRules.push(rule);
      } catch (err) {
        if (isAuthError(err)) markAccountExpired(slotId);
        errors.push(
          `${acc.email}: ${err instanceof Error ? err.message : 'No se pudo crear el filtro.'}`
        );
      }
    }

    if (createdRules.length > 0) {
      setBlockedRules((prev) => [...createdRules, ...prev]);
      notify(
        createdRules.length === 2
          ? `Remitente bloqueado en ambas cuentas: ${senderEmail}`
          : `Remitente bloqueado en ${createdRules[0].accountEmail}: ${senderEmail}`
      );
    }
    if (errors.length > 0) {
      setBlockedError(errors.join(' '));
      notify(errors[0]);
    }
  };

  const handleConfirmBlockFromReader = async () => {
    if (!pendingBlock) return;
    setActionBusy(true);
    try {
      const sender = pendingBlock.message.from.email;
      const targetSlots: AccountSlotId[] =
        pendingBlock.scope === 'BOTH'
          ? accounts.map((a) => a.slotId)
          : [pendingBlock.message.accountSlotId];
      await handleBlockSenderSlots(sender, targetSlots);
      setPendingBlock(null);
    } finally {
      setActionBusy(false);
    }
  };

  const handleUnblockRule = async (rule: BlockedSenderRule) => {
    const token = getInMemoryToken(rule.accountSlotId);
    if (!token) {
      markAccountExpired(rule.accountSlotId);
      return;
    }
    try {
      await provider.unblockSender(token, rule.filterId);
      setBlockedRules((prev) =>
        prev.filter((r) => !(r.accountSlotId === rule.accountSlotId && r.filterId === rule.filterId))
      );
      notify(`Desbloqueado ${rule.senderPattern} en ${rule.accountEmail}.`);
    } catch (err) {
      if (isAuthError(err)) markAccountExpired(rule.accountSlotId);
      setBlockedError(err instanceof Error ? err.message : 'No se pudo eliminar el filtro.');
    }
  };

  const hasMore = activeTargetAccounts.some((acc) => Boolean(pageTokens[acc.slotId]));

  const navigateMail = (nextScope: ScopeView, nextFolder: MailFolder) => {
    setActiveSection('MAIL');
    setScopeView(nextScope);
    setFolder(nextFolder);
    setSelectedMessage(null);
    setSelectedKey(null);
    setMobileDrawerOpen(false);
  };

  const openCompose = () => {
    if (accounts.length === 0) {
      setActiveSection('SETTINGS');
      notify('Conecta una cuenta de Gmail primero para redactar correos.');
      return;
    }
    const defaultSlot: AccountSlotId =
      scopeView === 1 || scopeView === 2
        ? accounts.some((a) => a.slotId === scopeView)
          ? scopeView
          : accounts[0].slotId
        : accounts[0].slotId;
    setComposerState({ mode: 'compose', defaultAccountSlotId: defaultSlot });
    setMobileDrawerOpen(false);
  };

  const showOnboarding = accounts.length === 0 && activeSection === 'MAIL';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#F7F8FA] dark:bg-[#0B1120]">
      {/* Brand */}
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={() => navigateMail('UNIFIED', 'INBOX')}
          className="flex items-center gap-2.5 text-left"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-xs font-bold text-white dark:bg-blue-600">
            MC
          </span>
          <span className="font-display text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap dark:text-slate-100">
            Mi Correo
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(false)}
          aria-label="Cerrar menú"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Compose CTA */}
      <div className="px-3 pb-3 pt-1">
        <button
          type="button"
          onClick={openCompose}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap dark:bg-blue-600 dark:hover:bg-blue-500"
        >
          <PenSquare className="h-4 w-4 shrink-0" />
          <span>Redactar</span>
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-2" aria-label="Navegación principal">
        {/* Accounts / Inboxes */}
        <div>
          <p className="px-2.5 pb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            Bandejas
          </p>
          <ul className="space-y-0.5">
            <li>
              <button
                type="button"
                onClick={() => navigateMail('UNIFIED', 'INBOX')}
                className={`flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  activeSection === 'MAIL' && scopeView === 'UNIFIED' && folder === 'INBOX'
                    ? 'bg-slate-200/80 text-slate-950 dark:bg-slate-800 dark:text-white'
                    : 'text-slate-700 hover:bg-slate-200/50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                }`}
              >
                <Layers className="h-4 w-4 shrink-0" />
                <span className="truncate">Unificada</span>
              </button>
            </li>
            {([1, 2] as AccountSlotId[]).map((slotId) => {
              const acc = accounts.find((a) => a.slotId === slotId);
              const isSelected = activeSection === 'MAIL' && scopeView === slotId;
              return (
                <li key={slotId}>
                  <button
                    type="button"
                    onClick={() => {
                      if (acc) navigateMail(slotId, 'INBOX');
                      else {
                        setActiveSection('SETTINGS');
                        setMobileDrawerOpen(false);
                      }
                    }}
                    className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg px-2.5 text-sm transition-colors ${
                      isSelected
                        ? 'bg-slate-200/80 font-medium text-slate-950 dark:bg-slate-800 dark:text-white'
                        : 'text-slate-700 hover:bg-slate-200/50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          slotId === 2 ? 'bg-teal-600 dark:bg-teal-400' : 'bg-blue-600 dark:bg-blue-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {acc ? acc.email : `Conectar Cuenta ${slotId}`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Folders */}
        <div>
          <p className="px-2.5 pb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            Carpetas
          </p>
          <ul className="space-y-0.5">
            {(
              [
                { id: 'INBOX', label: 'Recibidos', icon: Inbox },
                { id: 'SENT', label: 'Enviados', icon: Send },
                { id: 'ALL', label: 'Todos', icon: Folder },
                { id: 'TRASH', label: 'Papelera', icon: Trash2 },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const isSelected = activeSection === 'MAIL' && folder === id;
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => navigateMail(scopeView, id)}
                    className={`flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-slate-200/80 font-medium text-slate-950 dark:bg-slate-800 dark:text-white'
                        : 'text-slate-700 hover:bg-slate-200/50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Management */}
        <div>
          <p className="px-2.5 pb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            Gestión
          </p>
          <ul className="space-y-0.5">
            <li>
              <button
                type="button"
                onClick={() => {
                  setActiveSection('BLOCKED');
                  setMobileDrawerOpen(false);
                }}
                className={`flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors whitespace-nowrap ${
                  activeSection === 'BLOCKED'
                    ? 'bg-slate-200/80 font-medium text-slate-950 dark:bg-slate-800 dark:text-white'
                    : 'text-slate-700 hover:bg-slate-200/50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                }`}
              >
                <Ban className="h-4 w-4 shrink-0" />
                <span>Bloqueados</span>
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => {
                  setActiveSection('SETTINGS');
                  setMobileDrawerOpen(false);
                }}
                className={`flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors whitespace-nowrap ${
                  activeSection === 'SETTINGS'
                    ? 'bg-slate-200/80 font-medium text-slate-950 dark:bg-slate-800 dark:text-white'
                    : 'text-slate-700 hover:bg-slate-200/50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                }`}
              >
                <Settings className="h-4 w-4 shrink-0" />
                <span>Ajustes</span>
              </button>
            </li>
          </ul>
        </div>
      </nav>

      {/* Footer actions */}
      <div className="shrink-0 space-y-2 border-t border-slate-200 p-3 dark:border-slate-800">
        <PWAInstallButton compact />
        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-200/60 whitespace-nowrap dark:text-slate-300 dark:hover:bg-slate-800/70"
        >
          {isDark ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}
          <span>{isDark ? 'Tema claro' : 'Tema oscuro'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#F7F8FA] text-slate-900 lg:flex-row dark:bg-[#0B1120] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden h-full w-64 shrink-0 border-r border-slate-200 lg:block dark:border-slate-800">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-slate-200 shadow-xl dark:border-slate-800">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Mobile Compact Top Header (52px) */}
      <header className="flex h-[52px] shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 lg:hidden dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          aria-label="Abrir menú"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Menu className="h-5 w-5" />
        </button>
        <span className="truncate font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          {activeSection === 'BLOCKED'
            ? 'Bloqueados'
            : activeSection === 'SETTINGS'
              ? 'Ajustes'
              : 'Mi Correo'}
        </span>
        <button
          type="button"
          onClick={openCompose}
          aria-label="Redactar correo"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
        >
          <PenSquare className="h-5 w-5" />
        </button>
      </header>

      {/* Main Content */}
      <main className="flex min-h-0 flex-1 overflow-hidden">
        {activeSection === 'SETTINGS' ? (
          <SettingsView
            clientId={clientId}
            onSaveClientId={saveClientId}
            accounts={accounts}
            connectingSlot={connectingSlot}
            authError={authError}
            onConnectAccount={handleConnectAccount}
            onDisconnectAccount={handleDisconnectAccount}
            isDark={isDark}
            onSetTheme={setTheme}
            onNotify={notify}
          />
        ) : activeSection === 'BLOCKED' ? (
          <BlockedSendersView
            accounts={accounts}
            rules={blockedRules}
            isLoading={isLoadingBlocked}
            error={blockedError}
            onRefresh={() => void fetchBlockedSenders()}
            onBlockManual={handleBlockSenderSlots}
            onUnblock={handleUnblockRule}
            onOpenSettings={() => setActiveSection('SETTINGS')}
          />
        ) : showOnboarding ? (
          <div className="flex h-full flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-12 text-center">
            <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-700 font-display text-base font-bold text-white dark:bg-blue-600">
                MC
              </div>
              <h1 className="mt-5 font-display text-2xl font-semibold tracking-tight text-slate-900 [text-wrap:balance] dark:text-slate-50">
                Tu correo de Gmail, dos cuentas en un solo lugar
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Mi Correo se conecta directamente desde tu navegador a la API real de Gmail sin servidor intermedio. Los tokens permanecen solo en memoria y los correos se muestran aislados y sin scripts.
              </p>

              <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setActiveSection('SETTINGS')}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 sm:w-auto whitespace-nowrap dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Settings className="h-4 w-4" />
                  <span>Configurar y conectar cuentas</span>
                </button>
                <PWAInstallButton />
              </div>

              <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">
                1. Copia el origen en Ajustes · 2. Pega tu OAuth Client ID · 3. Conecta hasta dos cuentas con Google.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex h-full min-h-0 w-full flex-1 overflow-hidden">
            {/* Message list pane: hidden on mobile when a message is open */}
            <div
              className={`h-full min-h-0 w-full shrink-0 lg:w-[370px] xl:w-[410px] ${
                selectedKey ? 'hidden lg:block' : 'block'
              }`}
            >
              <EmailListPane
                scopeView={scopeView}
                folder={folder}
                accounts={accounts}
                messages={messages}
                selectedKey={selectedKey}
                searchQuery={searchQuery}
                onSearchSubmit={(q) => {
                  setSelectedMessage(null);
                  setSelectedKey(null);
                  setSearchQuery(q);
                }}
                onSelectMessage={handleSelectMessage}
                onRefresh={() => void fetchMessages({ append: false })}
                onLoadMore={() => void fetchMessages({ append: true })}
                hasMore={hasMore}
                isLoading={isLoadingList}
                isLoadingMore={isLoadingMore}
                error={listError}
                onReconnectAccount={handleConnectAccount}
                onOpenSettings={() => setActiveSection('SETTINGS')}
              />
            </div>

            {/* Reader pane: full screen on mobile when selected */}
            <div
              className={`h-full min-h-0 flex-1 ${
                selectedKey ? 'block' : 'hidden lg:block'
              }`}
            >
              <EmailReaderPane
                message={selectedMessage}
                isLoading={isLoadingDetail}
                error={detailError}
                isDark={isDark}
                actionBusy={actionBusy}
                onBackMobile={() => {
                  setSelectedMessage(null);
                  setSelectedKey(null);
                  setDetailError(null);
                }}
                onReply={(msg) =>
                  setComposerState({
                    mode: 'reply',
                    defaultAccountSlotId: msg.accountSlotId,
                    replyToMessage: msg,
                  })
                }
                onArchive={handleArchive}
                onRequestTrash={(msg) => setPendingTrash(msg)}
                onRestore={handleRestore}
                onToggleRead={handleToggleRead}
                onRequestBlock={(msg) => setPendingBlock({ message: msg, scope: 'SINGLE' })}
                onDownloadAttachment={handleDownloadAttachment}
              />
            </div>
          </div>
        )}
      </main>

      {/* Mobile Compact Bottom Tab Bar (58px -> combined with 52px header = 110px <= 15% on mobile) */}
      <nav
        aria-label="Navegación inferior"
        className="grid h-[58px] shrink-0 grid-cols-3 border-t border-slate-200 bg-white pb-safe lg:hidden dark:border-slate-800 dark:bg-slate-900"
      >
        <button
          type="button"
          onClick={() => setActiveSection('MAIL')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeSection === 'MAIL'
              ? 'text-blue-700 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Inbox className="h-5 w-5" />
          <span>Correo</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('BLOCKED')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeSection === 'BLOCKED'
              ? 'text-blue-700 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Ban className="h-5 w-5" />
          <span>Bloqueados</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('SETTINGS')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeSection === 'SETTINGS'
              ? 'text-blue-700 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Settings className="h-5 w-5" />
          <span>Ajustes</span>
        </button>
      </nav>

      {/* Compose / Reply Modal */}
      <ComposerModal
        open={Boolean(composerState)}
        initial={composerState}
        accounts={accounts}
        onClose={() => setComposerState(null)}
        onSend={handleSendMail}
      />

      {/* Confirm Move to Trash */}
      <ConfirmDialog
        open={Boolean(pendingTrash)}
        title="Mover a papelera"
        description={
          pendingTrash && (
            <>
              ¿Mover el correo <strong>{pendingTrash.subject}</strong> de{' '}
              <strong>{pendingTrash.from.name || pendingTrash.from.email}</strong> a la papelera de{' '}
              <strong>{pendingTrash.accountEmail}</strong>?
            </>
          )
        }
        confirmLabel="Mover a papelera"
        variant="danger"
        busy={actionBusy}
        onConfirm={handleConfirmTrash}
        onCancel={() => setPendingTrash(null)}
      />

      {/* Confirm Block Sender (1 or both accounts) */}
      <ConfirmDialog
        open={Boolean(pendingBlock)}
        title="Bloquear remitente"
        description={
          pendingBlock && (
            <>
              Se creará un filtro real en Gmail para{' '}
              <strong className="font-mono">{pendingBlock.message.from.email}</strong> que añade la etiqueta{' '}
              <span className="font-mono">TRASH</span> y quita <span className="font-mono">INBOX</span> en los mensajes futuros.
            </>
          )
        }
        confirmLabel="Confirmar bloqueo"
        variant="danger"
        busy={actionBusy}
        onConfirm={handleConfirmBlockFromReader}
        onCancel={() => setPendingBlock(null)}
      >
        {pendingBlock && accounts.length > 1 && (
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Aplicar filtro en:
            </legend>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
              <input
                type="radio"
                name="block-scope"
                checked={pendingBlock.scope === 'SINGLE'}
                onChange={() => setPendingBlock({ ...pendingBlock, scope: 'SINGLE' })}
                className="mt-0.5 accent-blue-700"
              />
              <span>
                <strong className="block text-slate-900 dark:text-slate-100">
                  Solo esta cuenta (Cuenta {pendingBlock.message.accountSlotId})
                </strong>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {pendingBlock.message.accountEmail}
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
              <input
                type="radio"
                name="block-scope"
                checked={pendingBlock.scope === 'BOTH'}
                onChange={() => setPendingBlock({ ...pendingBlock, scope: 'BOTH' })}
                className="mt-0.5 accent-blue-700"
              />
              <span>
                <strong className="block text-slate-900 dark:text-slate-100">
                  Las dos cuentas conectadas
                </strong>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {accounts.map((a) => a.email).join(' y ')}
                </span>
              </span>
            </label>
          </fieldset>
        )}
      </ConfirmDialog>

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg lg:bottom-6 dark:border-slate-300 dark:bg-slate-100 dark:text-slate-900"
        >
          {toast}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
