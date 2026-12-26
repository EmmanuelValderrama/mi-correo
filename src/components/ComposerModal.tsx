import React, { useEffect, useState } from 'react';
import { Send, X } from 'lucide-react';
import type { AccountSlotId, MailAccount, MailDetail } from '../providers';
import { validateEmailList } from '../utils/formatters';

export interface ComposerInitialState {
  mode: 'compose' | 'reply';
  defaultAccountSlotId: AccountSlotId;
  replyToMessage?: MailDetail;
}

interface ComposerModalProps {
  open: boolean;
  initial: ComposerInitialState | null;
  accounts: MailAccount[];
  onClose: () => void;
  onSend: (payload: {
    accountSlotId: AccountSlotId;
    to: string;
    cc?: string;
    subject: string;
    bodyText: string;
    threadId?: string;
    inReplyTo?: string;
    references?: string;
  }) => Promise<void>;
}

export const ComposerModal: React.FC<ComposerModalProps> = ({
  open,
  initial,
  accounts,
  onClose,
  onSend,
}) => {
  const [accountSlotId, setAccountSlotId] = useState<AccountSlotId>(1);
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open || !initial) return;
    setError(null);
    setConfirming(false);
    setSending(false);
    setShowCc(false);
    setCc('');

    const fallbackSlot = accounts[0]?.slotId ?? 1;
    const validInitialSlot = accounts.some((a) => a.slotId === initial.defaultAccountSlotId)
      ? initial.defaultAccountSlotId
      : fallbackSlot;
    setAccountSlotId(validInitialSlot);

    if (initial.mode === 'reply' && initial.replyToMessage) {
      const m = initial.replyToMessage;
      const target = m.replyTo || m.from.email || m.from.raw;
      setTo(target);
      const cleanSubject = m.subject.replace(/^\s*(re:\s*)+/i, '').trim();
      setSubject(cleanSubject ? `Re: ${cleanSubject}` : 'Re:');
      setBodyText('');
    } else {
      setTo('');
      setSubject('');
      setBodyText('');
    }
  }, [open, initial, accounts]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) {
        if (confirming) setConfirming(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, sending, confirming, onClose]);

  if (!open || !initial) return null;

  const selectedAccount = accounts.find((a) => a.slotId === accountSlotId);

  const handlePrepareSend = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedAccount) {
      setError('Selecciona una cuenta remitente conectada.');
      return;
    }
    if (!validateEmailList(to)) {
      setError('Introduce una dirección de destinatario válida en el campo "Para".');
      return;
    }
    if (cc.trim() && !validateEmailList(cc)) {
      setError('Revisa las direcciones en el campo "Cc".');
      return;
    }
    if (!subject.trim()) {
      setError('Escribe un asunto antes de enviar.');
      return;
    }
    setConfirming(true);
  };

  const handleConfirmSend = async () => {
    if (!selectedAccount) return;
    setSending(true);
    setError(null);
    try {
      const replyMsg = initial.mode === 'reply' ? initial.replyToMessage : undefined;
      const sameAccountReply = replyMsg && replyMsg.accountSlotId === accountSlotId;
      await onSend({
        accountSlotId,
        to: to.trim(),
        cc: cc.trim() || undefined,
        subject: subject.trim(),
        bodyText,
        threadId: sameAccountReply ? replyMsg.threadId : undefined,
        inReplyTo: replyMsg?.messageIdHeader || undefined,
        references: replyMsg?.referencesHeader
          ? `${replyMsg.referencesHeader} ${replyMsg.messageIdHeader}`.trim()
          : replyMsg?.messageIdHeader || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar el correo.');
      setConfirming(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#232d26]/60 sm:items-center sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="composer-title"
    >
      <div className="flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl sm:max-w-2xl sm:rounded-xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <h2 id="composer-title" className="font-display text-base font-semibold text-[var(--text-primary)]">
            {initial.mode === 'reply' ? 'Responder correo' : 'Nuevo correo'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={sending}
            aria-label="Cerrar redactor"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handlePrepareSend} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
          {error && (
            <div className="mb-4 rounded-lg border border-[#a1554d]/40 bg-[#8f3a32]/10 px-3.5 py-2.5 text-xs text-[#6f2721] dark:border-[#c97c74]/40 dark:bg-[#c97c74]/15 dark:text-[#f5c7c1]">
              {error}
            </div>
          )}

          {/* Sender selector */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="composer-from"
                className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
              >
                Cuenta remitente
              </label>
              <select
                id="composer-from"
                value={accountSlotId}
                onChange={(e) => setAccountSlotId(Number(e.target.value) as AccountSlotId)}
                disabled={sending || confirming}
                className="min-h-[42px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              >
                {accounts.map((acc) => (
                  <option key={acc.slotId} value={acc.slotId}>
                    Cuenta {acc.slotId} — {acc.email}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="composer-to"
                  className="text-xs font-medium text-[var(--text-secondary)]"
                >
                  Para
                </label>
                {!showCc && (
                  <button
                    type="button"
                    onClick={() => setShowCc(true)}
                    className="text-xs font-medium text-[var(--accent-strong)] underline-offset-2 hover:underline"
                  >
                    Añadir Cc
                  </button>
                )}
              </div>
              <input
                id="composer-to"
                type="text"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                disabled={sending || confirming}
                placeholder="destinatario@ejemplo.com"
                className="min-h-[42px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            {showCc && (
              <div>
                <label
                  htmlFor="composer-cc"
                  className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Cc
                </label>
                <input
                  id="composer-cc"
                  type="text"
                  value={cc}
                  onChange={(e) => setCc(e.target.value)}
                  disabled={sending || confirming}
                  placeholder="copia@ejemplo.com (separa varias con comas)"
                  className="min-h-[42px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="composer-subject"
                className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
              >
                Asunto
              </label>
              <input
                id="composer-subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                disabled={sending || confirming}
                placeholder="Asunto del mensaje"
                className="min-h-[42px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="composer-body"
                className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
              >
                Mensaje
              </label>
              <textarea
                id="composer-body"
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                disabled={sending || confirming}
                rows={8}
                placeholder="Escribe tu mensaje aquí..."
                className="w-full resize-y rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
          </div>

          {/* Inline send confirmation step */}
          {confirming && selectedAccount ? (
            <div className="mt-4 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-selected)] p-4">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                ¿Confirmar envío de este correo?
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                De <strong>{selectedAccount.email}</strong> para <strong>{to}</strong>
                {cc.trim() ? ` (Cc: ${cc.trim()})` : ''}.
              </p>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  disabled={sending}
                  className="min-h-[40px] rounded-lg border border-[var(--border-strong)] bg-transparent px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  Editar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSend}
                  disabled={sending}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-sm font-medium text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  <span>{sending ? 'Enviando...' : 'Confirmar y enviar'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-5 flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
              <button
                type="button"
                onClick={onClose}
                disabled={sending}
                className="min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-transparent px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={sending || accounts.length === 0}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-5 py-2 text-sm font-medium text-[var(--btn-primary-text)] transition-colors hover:bg-[var(--btn-primary-hover)] disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                <span>Enviar correo</span>
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
