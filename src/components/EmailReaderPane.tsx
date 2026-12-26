import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  Ban,
  Download,
  Image as ImageIcon,
  Mail,
  MailOpen,
  Paperclip,
  Reply,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { MailAttachment, MailDetail } from '../providers';
import { buildSafeEmailSrcDoc } from '../utils/emailSanitizer';
import { formatBytes, formatFullMailDate, getInitials } from '../utils/formatters';

interface EmailReaderPaneProps {
  message: MailDetail | null;
  isLoading: boolean;
  error: string | null;
  isDark: boolean;
  actionBusy: boolean;
  onBackMobile: () => void;
  onReply: (msg: MailDetail) => void;
  onArchive: (msg: MailDetail) => void;
  onRequestTrash: (msg: MailDetail) => void;
  onRestore: (msg: MailDetail) => void;
  onToggleRead: (msg: MailDetail) => void;
  onRequestBlock: (msg: MailDetail) => void;
  onDownloadAttachment: (msg: MailDetail, att: MailAttachment) => void;
}

export const EmailReaderPane: React.FC<EmailReaderPaneProps> = ({
  message,
  isLoading,
  error,
  isDark,
  actionBusy,
  onBackMobile,
  onReply,
  onArchive,
  onRequestTrash,
  onRestore,
  onToggleRead,
  onRequestBlock,
  onDownloadAttachment,
}) => {
  const [allowedImageIds, setAllowedImageIds] = useState<Set<string>>(() => new Set());
  const [plainTextModeIds, setPlainTextModeIds] = useState<Set<string>>(() => new Set());

  const messageKey = message ? `${message.accountSlotId}:${message.id}` : '';
  const allowRemoteImages = Boolean(messageKey && allowedImageIds.has(messageKey));
  const preferPlainText = Boolean(messageKey && plainTextModeIds.has(messageKey));

  const sanitized = useMemo(() => {
    if (!message) return null;
    return buildSafeEmailSrcDoc({
      htmlBody: preferPlainText ? null : message.htmlBody,
      textBody: message.textBody,
      allowRemoteImages,
      isDark,
    });
  }, [message, allowRemoteImages, preferPlainText, isDark]);

  const handleAllowImages = () => {
    if (!messageKey) return;
    setAllowedImageIds((prev) => {
      const next = new Set(prev);
      next.add(messageKey);
      return next;
    });
  };

  const handleHideImages = () => {
    if (!messageKey) return;
    setAllowedImageIds((prev) => {
      const next = new Set(prev);
      next.delete(messageKey);
      return next;
    });
  };

  const handleTogglePlainText = () => {
    if (!messageKey) return;
    setPlainTextModeIds((prev) => {
      const next = new Set(prev);
      if (next.has(messageKey)) next.delete(messageKey);
      else next.add(messageKey);
      return next;
    });
  };

  if (isLoading) {
    return (
      <section className="flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-surface)] p-6">
        <div className="space-y-4 animate-pulse">
          <div className="h-6 w-2/3 rounded bg-[var(--bg-surface-muted)]" />
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-[var(--bg-surface-muted)]" />
            <div className="space-y-2">
              <div className="h-3.5 w-44 rounded bg-[var(--bg-surface-muted)]" />
              <div className="h-3 w-64 rounded bg-[var(--bg-hover)]" />
            </div>
          </div>
          <div className="mt-8 space-y-2.5">
            <div className="h-3.5 w-full rounded bg-[var(--bg-hover)]" />
            <div className="h-3.5 w-11/12 rounded bg-[var(--bg-hover)]" />
            <div className="h-3.5 w-4/5 rounded bg-[var(--bg-hover)]" />
          </div>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="flex h-full min-h-0 flex-1 flex-col items-center justify-center bg-[var(--bg-surface)] p-8 text-center">
        <AlertCircle className="h-9 w-9 text-[#8f3a32] dark:text-[#e19e96]" />
        <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
          No se pudo abrir este correo
        </p>
        <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">{error}</p>
        <button
          type="button"
          onClick={onBackMobile}
          className="mt-4 min-h-[40px] rounded-lg border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] lg:hidden"
        >
          Volver a la lista
        </button>
      </section>
    );
  }

  if (!message || !sanitized) {
    return (
      <section className="hidden h-full min-h-0 flex-1 flex-col items-center justify-center bg-[var(--bg-canvas)] p-10 text-center lg:flex">
        <Mail className="h-10 w-10 text-[var(--text-muted)]" />
        <h3 className="mt-4 font-display text-base font-semibold text-[var(--text-primary)]">
          Selecciona un correo para leerlo
        </h3>
        <p className="mt-1 max-w-sm text-sm text-[var(--text-secondary)]">
          Los mensajes HTML se sanean con DOMPurify dentro de un contenedor aislado sin scripts y con imágenes remotas bloqueadas por defecto.
        </p>
      </section>
    );
  }

  const isAccountTwo = message.accountSlotId === 2;
  const senderEmail = message.from.email;
  const canBlockSender = Boolean(senderEmail && senderEmail.includes('@'));

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-surface)]">
      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2.5 sm:px-5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Volver a la lista"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:hidden"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onReply(message)}
            disabled={actionBusy}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50 whitespace-nowrap"
          >
            <Reply className="h-4 w-4 shrink-0" />
            <span>Responder</span>
          </button>

          {message.isInInbox && !message.isInTrash && (
            <button
              type="button"
              onClick={() => onArchive(message)}
              disabled={actionBusy}
              title="Archivar"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50 whitespace-nowrap"
            >
              <Archive className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Archivar</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleRead(message)}
            disabled={actionBusy}
            title={message.isUnread ? 'Marcar como leído' : 'Marcar como no leído'}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50 whitespace-nowrap"
          >
            {message.isUnread ? (
              <MailOpen className="h-4 w-4 shrink-0" />
            ) : (
              <Mail className="h-4 w-4 shrink-0" />
            )}
            <span className="hidden md:inline">
              {message.isUnread ? 'Marcar leído' : 'No leído'}
            </span>
          </button>

          {message.isInTrash ? (
            <button
              type="button"
              onClick={() => onRestore(message)}
              disabled={actionBusy}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50 whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Restaurar</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onRequestTrash(message)}
              disabled={actionBusy}
              title="Mover a papelera"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[#8f3a32]/10 hover:text-[#7e2f28] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50 whitespace-nowrap dark:hover:bg-[#c97c74]/15 dark:hover:text-[#f3c0ba]"
            >
              <Trash2 className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Papelera</span>
            </button>
          )}
        </div>

        {canBlockSender && (
          <button
            type="button"
            onClick={() => onRequestBlock(message)}
            disabled={actionBusy}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#a1554d]/50 bg-transparent px-3 py-2 text-sm font-medium text-[#7e2f28] transition-colors hover:bg-[#8f3a32]/10 focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50 whitespace-nowrap dark:border-[#c97c74]/55 dark:text-[#f3c0ba] dark:hover:bg-[#c97c74]/15"
          >
            <Ban className="h-4 w-4 shrink-0" />
            <span>Bloquear remitente</span>
          </button>
        )}
      </div>

      {/* Subject & Metadata */}
      <div className="shrink-0 border-b border-[var(--border-subtle)] px-4 py-4 sm:px-6">
        <h2 className="font-display text-lg font-semibold leading-snug text-[var(--text-primary)] sm:text-xl">
          {message.subject}
        </h2>

        <div className="mt-3 flex items-start gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] text-xs font-semibold"
            style={{
              backgroundColor: isAccountTwo ? 'var(--account-2-avatar-bg)' : 'var(--account-1-avatar-bg)',
              color: isAccountTwo ? 'var(--account-2-fg)' : 'var(--account-1-fg)',
            }}
            aria-hidden="true"
          >
            {getInitials(message.from.name || message.from.email)}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <div className="min-w-0 text-sm">
                <span className="font-semibold text-[var(--text-primary)]">
                  {message.from.name}
                </span>
                {message.from.email && message.from.email !== message.from.name && (
                  <span className="ml-1.5 font-mono text-xs text-[var(--text-secondary)]">
                    &lt;{message.from.email}&gt;
                  </span>
                )}
              </div>
              <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                {formatFullMailDate(message.dateMs)}
              </span>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)]">
              <span>Para: {message.to || '—'}</span>
              {message.cc && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Cc: {message.cc}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span
                className="font-medium"
                style={{
                  color: isAccountTwo ? 'var(--account-2-fg)' : 'var(--account-1-fg)',
                }}
              >
                Cuenta {message.accountSlotId}: {message.accountEmail}
              </span>
            </div>
          </div>
        </div>

        {/* Attachments */}
        {message.attachments.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)]">
              <Paperclip className="h-3.5 w-3.5" />
              Adjuntos ({message.attachments.length}):
            </span>
            {message.attachments.map((att) => (
              <button
                key={att.attachmentId}
                type="button"
                onClick={() => onDownloadAttachment(message, att)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span className="max-w-[180px] truncate">{att.filename}</span>
                <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                  {formatBytes(att.size)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Security & Remote Image Privacy Banner */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-4 py-2 text-xs sm:px-6">
        <div className="flex items-center gap-2 text-[var(--text-secondary)]">
          {sanitized.blockedRemoteResources > 0 && !allowRemoteImages ? (
            <>
              <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-primary)]" />
              <span>
                {sanitized.blockedRemoteResources}{' '}
                {sanitized.blockedRemoteResources === 1
                  ? 'imagen remota bloqueada por privacidad'
                  : 'imágenes remotas bloqueadas por privacidad'}
              </span>
            </>
          ) : (
            <>
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              <span>
                {allowRemoteImages
                  ? 'Imágenes remotas permitidas para este correo · Scripts bloqueados'
                  : 'Vista segura · Scripts e imágenes remotas bloqueados'}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          {message.htmlBody && message.textBody && (
            <button
              type="button"
              onClick={handleTogglePlainText}
              className="font-medium text-[var(--text-secondary)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline"
            >
              {preferPlainText ? 'Ver HTML seguro' : 'Ver texto plano'}
            </button>
          )}
          {sanitized.blockedRemoteResources > 0 && !allowRemoteImages && (
            <button
              type="button"
              onClick={handleAllowImages}
              className="font-semibold text-[var(--accent-strong)] underline-offset-2 hover:underline"
            >
              Mostrar imágenes
            </button>
          )}
          {allowRemoteImages && (
            <button
              type="button"
              onClick={handleHideImages}
              className="font-medium text-[var(--text-secondary)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline"
            >
              Ocultar imágenes
            </button>
          )}
        </div>
      </div>

      {/* Sandboxed iframe without allow-scripts or allow-same-origin */}
      <div className="min-h-0 flex-1 bg-[var(--bg-surface)]">
        <iframe
          key={`${messageKey}:${allowRemoteImages ? 'img1' : 'img0'}:${preferPlainText ? 'txt' : 'html'}:${isDark ? 'd' : 'l'}`}
          title={`Contenido del correo: ${message.subject}`}
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          srcDoc={sanitized.srcDoc}
          className="h-full min-h-[380px] w-full border-0"
        />
      </div>
    </section>
  );
};
