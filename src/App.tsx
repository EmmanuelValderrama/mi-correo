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
import { EmailListPane, getMessageKey, type ScopeView } from './components/EmailListPane';
import { EmailReaderPane } from './components/EmailReaderPane';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsView } from './components/SettingsView';
import { useTheme } from './hooks/useTheme';
import {
  getMailProvider,
  type AccountSlotId,
  type BlockedSenderRule,
  type BulkMailAction,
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

  // Multi-selection state (keys formatted as `${accountSlotId}:${id}`)
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(() => new Set());
  const lastAnchorKeyRef = useRef<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [pendingBulkTrash, setPendingBulkTrash] = useState<MailSummary[] | null>(null);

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
      setCheckedKeys(new Set());
      lastAnchorKeyRef.current = null;
      setBulkError(null);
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

  // Clear selection whenever mailbox scope, folder, or search query changes.
  useEffect(() => {
    setCheckedKeys(new Set());
    lastAnchorKeyRef.current = null;
    setBulkError(null);
    setPendingBulkTrash(null);
  }, [scopeView, folder, searchQuery]);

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
    setCheckedKeys((prev) => {
      const next = new Set<string>();
      for (const k of prev) {
        if (!k.startsWith(`${slotId}:`)) next.add(k);
      }
      return next;
    });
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

  const clearSelection = useCallback(() => {
    setCheckedKeys(new Set());
    lastAnchorKeyRef.current = null;
    setBulkError(null);
  }, []);

  const handleToggleCheck = useCallback(
    (msg: MailSummary, shiftKey: boolean) => {
      const targetKey = getMessageKey(msg);
      const anchorKey = lastAnchorKeyRef.current;

      setCheckedKeys((prev) => {
        const next = new Set(prev);

        if (shiftKey && anchorKey) {
          const anchorIdx = messages.findIndex((m) => getMessageKey(m) === anchorKey);
          const targetIdx = messages.findIndex((m) => getMessageKey(m) === targetKey);
          if (anchorIdx !== -1 && targetIdx !== -1) {
            const start = Math.min(anchorIdx, targetIdx);
            const end = Math.max(anchorIdx, targetIdx);
            const shouldSelect = !prev.has(targetKey);
            for (let i = start; i <= end; i++) {
              const k = getMessageKey(messages[i]);
              if (shouldSelect) next.add(k);
              else next.delete(k);
            }
            return next;
          }
        }

        if (next.has(targetKey)) next.delete(targetKey);
        else next.add(targetKey);
        return next;
      });

      lastAnchorKeyRef.current = targetKey;
    },
    [messages]
  );

  const handleToggleSelectAll = useCallback(() => {
    setBulkError(null);
    setCheckedKeys((prev) => {
      if (messages.length === 0) return new Set();
      const allSelected = messages.every((m) => prev.has(getMessageKey(m)));
      if (allSelected) {
        lastAnchorKeyRef.current = null;
        return new Set();
      }
      const next = new Set<string>();
      for (const m of messages) {
        next.add(getMessageKey(m));
      }
      lastAnchorKeyRef.current = getMessageKey(messages[0]);
      return next;
    });
  }, [messages]);

  const executeBulkAction = useCallback(
    async (action: BulkMailAction, items: MailSummary[]) => {
      if (items.length === 0) return;

      // Group message IDs by accountSlotId so batchModify executes per account.
      const byAccount = new Map<AccountSlotId, MailSummary[]>();
      for (const item of items) {
        const bucket = byAccount.get(item.accountSlotId) || [];
        bucket.push(item);
        byAccount.set(item.accountSlotId, bucket);
      }

      setBulkBusy(true);
      setBulkError(null);

      const succeededKeySet = new Set<string>();
      const failedKeySet = new Set<string>();
      const errorParts: string[] = [];

      try {
        await Promise.all(
          Array.from(byAccount.entries()).map(async ([slotId, slotItems]) => {
            const account = accounts.find((a) => a.slotId === slotId);
            const emailLabel = account?.email || `Cuenta ${slotId}`;
            const token = getInMemoryToken(slotId);

            if (!token) {
              markAccountExpired(slotId);
              for (const it of slotItems) failedKeySet.add(getMessageKey(it));
              errorParts.push(`${emailLabel}: sesión vencida (${slotItems.length}).`);
              return;
            }

            const result = await provider.batchAction(
              token,
              slotItems.map((it) => it.id),
              action
            );

            for (const id of result.succeededIds) {
              succeededKeySet.add(`${slotId}:${id}`);
            }
            for (const id of result.failedIds) {
              failedKeySet.add(`${slotId}:${id}`);
            }
            if (result.isAuthError) {
              markAccountExpired(slotId);
            }
            if (result.failedIds.length > 0 && result.errorMessage) {
              errorParts.push(`${emailLabel}: ${result.errorMessage}`);
            }
          })
        );

        // Apply UI updates strictly to succeeded items.
        if (succeededKeySet.size > 0) {
          if (action === 'trash') {
            setMessages((prev) => prev.filter((m) => !succeededKeySet.has(getMessageKey(m))));
            if (selectedKey && succeededKeySet.has(selectedKey)) {
              setSelectedMessage(null);
              setSelectedKey(null);
            }
          } else if (action === 'archive') {
            if (folder === 'INBOX') {
              setMessages((prev) => prev.filter((m) => !succeededKeySet.has(getMessageKey(m))));
              if (selectedKey && succeededKeySet.has(selectedKey)) {
                setSelectedMessage(null);
                setSelectedKey(null);
              }
            } else {
              setMessages((prev) =>
                prev.map((m) =>
                  succeededKeySet.has(getMessageKey(m)) ? { ...m, isInInbox: false } : m
                )
              );
              if (selectedKey && succeededKeySet.has(selectedKey)) {
                setSelectedMessage((prev) => (prev ? { ...prev, isInInbox: false } : null));
              }
            }
          } else if (action === 'restore') {
            if (folder === 'TRASH') {
              setMessages((prev) => prev.filter((m) => !succeededKeySet.has(getMessageKey(m))));
              if (selectedKey && succeededKeySet.has(selectedKey)) {
                setSelectedMessage(null);
                setSelectedKey(null);
              }
            } else {
              setMessages((prev) =>
                prev.map((m) =>
                  succeededKeySet.has(getMessageKey(m)) ? { ...m, isInTrash: false } : m
                )
              );
              if (selectedKey && succeededKeySet.has(selectedKey)) {
                setSelectedMessage((prev) => (prev ? { ...prev, isInTrash: false } : null));
              }
            }
          } else if (action === 'markRead' || action === 'markUnread') {
            const nextUnread = action === 'markUnread';
            setMessages((prev) =>
              prev.map((m) =>
                succeededKeySet.has(getMessageKey(m)) ? { ...m, isUnread: nextUnread } : m
              )
            );
            if (selectedKey && succeededKeySet.has(selectedKey)) {
              setSelectedMessage((prev) => (prev ? { ...prev, isUnread: nextUnread } : null));
            }
          }
        }

        const okCount = succeededKeySet.size;
        const failCount = failedKeySet.size;

        const actionDoneLabel: Record<BulkMailAction, [string, string]> = {
          archive: ['archivado', 'archivados'],
          trash: ['movido a papelera', 'movidos a papelera'],
          restore: ['restaurado', 'restaurados'],
          markRead: ['marcado como leído', 'marcados como leídos'],
          markUnread: ['marcado como no leído', 'marcados como no leídos'],
        };
        const [singular, plural] = actionDoneLabel[action];

        if (failCount === 0) {
          setCheckedKeys(new Set());
          lastAnchorKeyRef.current = null;
          notify(`${okCount} ${okCount === 1 ? singular : plural}.`);
        } else {
          // Keep only failed items checked so the user can retry easily.
          setCheckedKeys(failedKeySet);
          const failText = failCount === 1 ? '1 falló' : `${failCount} fallaron`;
          const summary =
            okCount > 0
              ? `${okCount} ${okCount === 1 ? singular : plural} · ${failText}.`
              : `No se pudo completar la acción (${failText}).`;
          const detail = errorParts.length > 0 ? ` ${errorParts.join(' ')}` : '';
          setBulkError(`${summary}${detail}`);
          notify(summary);
        }
      } finally {
        setBulkBusy(false);
        setPendingBulkTrash(null);
      }
    },
    [accounts, folder, markAccountExpired, notify, provider, selectedKey]
  );

  const handleRequestBulkAction = useCallback(
    (action: BulkMailAction) => {
      const selectedItems = messages.filter((m) => checkedKeys.has(getMessageKey(m)));
      if (selectedItems.length === 0) return;

      if (action === 'trash') {
        setPendingBulkTrash(selectedItems);
        return;
      }

      void executeBulkAction(action, selectedItems);
    },
    [checkedKeys, executeBulkAction, messages]
  );

  const bulkTrashBreakdown = useMemo(() => {
    if (!pendingBulkTrash || pendingBulkTrash.length === 0) return null;
    const counts = new Map<AccountSlotId, { email: string; count: number }>();
    for (const item of pendingBulkTrash) {
      const existing = counts.get(item.accountSlotId);
      if (existing) existing.count += 1;
      else counts.set(item.accountSlotId, { email: item.accountEmail, count: 1 });
    }
    return Array.from(counts.values());
  }, [pendingBulkTrash]);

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
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)]">
      {/* Brand */}
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={() => navigateMail('UNIFIED', 'INBOX')}
          className="flex items-center gap-2.5 text-left"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--btn-primary-bg)] text-xs font-bold text-[var(--btn-primary-text)]">
            MC
          </span>
          <span className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
            Mi Correo
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(false)}
          aria-label="Cerrar menú"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Compose CTA */}
      <div className="px-3 pb-3 pt-1">
        <button
          type="button"
          onClick={openCompose}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-sm font-medium text-[var(--btn-primary-text)] shadow-xs transition-colors hover:bg-[var(--btn-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] whitespace-nowrap"
        >
          <PenSquare className="h-4 w-4 shrink-0" />
          <span>Redactar</span>
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-2" aria-label="Navegación principal">
        {/* Accounts / Inboxes */}
        <div>
          <p className="px-2.5 pb-1.5 text-xs font-medium text-[var(--text-muted)]">
            Bandejas
          </p>
          <ul className="space-y-0.5">
            <li>
              <button
                type="button"
                onClick={() => navigateMail('UNIFIED', 'INBOX')}
                className={`flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  activeSection === 'MAIL' && scopeView === 'UNIFIED' && folder === 'INBOX'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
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
                        ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            slotId === 2 ? 'var(--account-2-dot)' : 'var(--account-1-dot)',
                        }}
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
          <p className="px-2.5 pb-1.5 text-xs font-medium text-[var(--text-muted)]">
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
                        ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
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
          <p className="px-2.5 pb-1.5 text-xs font-medium text-[var(--text-muted)]">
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
                    ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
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
                    ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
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
      <div className="shrink-0 space-y-2 border-t border-[var(--border-subtle)] p-3">
        <PWAInstallButton compact />
        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
        >
          {isDark ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}
          <span>{isDark ? 'Tema claro' : 'Tema oscuro'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden h-full w-64 shrink-0 border-r border-[var(--border-subtle)] lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#232d26]/60 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-[var(--border-subtle)] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Mobile Compact Top Header (52px) */}
      <header className="flex h-[52px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          aria-label="Abrir menú"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        >
          <Menu className="h-5 w-5" />
        </button>
        <span className="truncate font-display text-base font-semibold text-[var(--text-primary)]">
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
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--accent-strong)] hover:bg-[var(--bg-hover)]"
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
            <div className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 shadow-xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--btn-primary-bg)] font-display text-base font-bold text-[var(--btn-primary-text)]">
                MC
              </div>
              <h1 className="mt-5 font-display text-2xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]">
                Tu correo de Gmail, dos cuentas en un solo lugar
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                Mi Correo se conecta directamente desde tu navegador a la API real de Gmail sin servidor intermedio. Los tokens permanecen solo en memoria y los correos se muestran aislados y sin scripts.
              </p>

              <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setActiveSection('SETTINGS')}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-5 py-2.5 text-sm font-medium text-[var(--btn-primary-text)] transition-colors hover:bg-[var(--btn-primary-hover)] sm:w-auto whitespace-nowrap"
                >
                  <Settings className="h-4 w-4" />
                  <span>Configurar y conectar cuentas</span>
                </button>
                <PWAInstallButton />
              </div>

              <p className="mt-6 text-xs text-[var(--text-muted)]">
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
                checkedKeys={checkedKeys}
                onToggleCheck={handleToggleCheck}
                onToggleSelectAll={handleToggleSelectAll}
                onClearSelection={clearSelection}
                onBulkAction={handleRequestBulkAction}
                bulkBusy={bulkBusy}
                bulkError={bulkError}
                searchQuery={searchQuery}
                onSearchSubmit={(q) => {
                  setSelectedMessage(null);
                  setSelectedKey(null);
                  clearSelection();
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
        className="grid h-[58px] shrink-0 grid-cols-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] pb-safe lg:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveSection('MAIL')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeSection === 'MAIL'
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-muted)]'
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
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-muted)]'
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
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-muted)]'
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

      {/* Confirm Move to Trash (single message) */}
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

      {/* Confirm Move to Trash (bulk selection — single confirmation with exact count) */}
      <ConfirmDialog
        open={Boolean(pendingBulkTrash && pendingBulkTrash.length > 0)}
        title={
          pendingBulkTrash?.length === 1
            ? 'Mover 1 correo a papelera'
            : `Mover ${pendingBulkTrash?.length ?? 0} correos a papelera`
        }
        description={
          pendingBulkTrash && bulkTrashBreakdown && (
            <>
              {pendingBulkTrash.length === 1 ? (
                <>
                  ¿Mover <strong>1 correo seleccionado</strong> a la papelera de{' '}
                  <strong>{bulkTrashBreakdown[0].email}</strong>?
                </>
              ) : bulkTrashBreakdown.length === 1 ? (
                <>
                  ¿Mover <strong>{pendingBulkTrash.length} correos seleccionados</strong> a la papelera de{' '}
                  <strong>{bulkTrashBreakdown[0].email}</strong>?
                </>
              ) : (
                <>
                  ¿Mover <strong>{pendingBulkTrash.length} correos seleccionados</strong> a la papelera (
                  {bulkTrashBreakdown
                    .map((entry) => `${entry.count} en ${entry.email}`)
                    .join(' y ')}
                  )?
                </>
              )}{' '}
              No se borrarán permanentemente.
            </>
          )
        }
        confirmLabel={
          pendingBulkTrash?.length === 1
            ? 'Mover 1 correo'
            : `Mover ${pendingBulkTrash?.length ?? 0} correos`
        }
        variant="danger"
        busy={bulkBusy}
        onConfirm={() => {
          if (pendingBulkTrash) {
            void executeBulkAction('trash', pendingBulkTrash);
          }
        }}
        onCancel={() => setPendingBulkTrash(null)}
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
            <legend className="text-xs font-medium text-[var(--text-primary)]">
              Aplicar filtro en:
            </legend>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--border-strong)] p-3 text-sm">
              <input
                type="radio"
                name="block-scope"
                checked={pendingBlock.scope === 'SINGLE'}
                onChange={() => setPendingBlock({ ...pendingBlock, scope: 'SINGLE' })}
                className="mt-0.5 accent-[var(--btn-primary-bg)]"
              />
              <span>
                <strong className="block text-[var(--text-primary)]">
                  Solo esta cuenta (Cuenta {pendingBlock.message.accountSlotId})
                </strong>
                <span className="text-xs text-[var(--text-secondary)]">
                  {pendingBlock.message.accountEmail}
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--border-strong)] p-3 text-sm">
              <input
                type="radio"
                name="block-scope"
                checked={pendingBlock.scope === 'BOTH'}
                onChange={() => setPendingBlock({ ...pendingBlock, scope: 'BOTH' })}
                className="mt-0.5 accent-[var(--btn-primary-bg)]"
              />
              <span>
                <strong className="block text-[var(--text-primary)]">
                  Las dos cuentas conectadas
                </strong>
                <span className="text-xs text-[var(--text-secondary)]">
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
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-[var(--border-strong)] bg-[var(--btn-primary-bg)] px-4 py-2.5 text-xs font-medium text-[var(--btn-primary-text)] shadow-lg lg:bottom-6"
        >
          {toast}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
