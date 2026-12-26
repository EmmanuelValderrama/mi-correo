import React, { useMemo, useState } from 'react';
import {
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
  AlertCircle,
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
      <section className="flex h-full min-h-0 flex-1 flex-col bg-white p-6 dark:bg-slate-900">
        <div className="space-y-4 animate-pulse">
          <div className="h-6 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-slate-200 dark:bg-slate-800" />
            <div className="space-y-2">
              <div className="h-3.5 w-44 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3 w-64 rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
          </div>
          <div className="mt-8 space-y-2.5">
            <div className="h-3.5 w-full rounded bg-slate-100 dark:bg-slate-800/60" />
            <div className="h-3.5 w-11/12 rounded bg-slate-100 dark:bg-slate-800/60" />
            <div className="h-3.5 w-4/5 rounded bg-slate-100 dark:bg-slate-800/60" />
          </div>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="flex h-full min-h-0 flex-1 flex-col items-center justify-center bg-white p-8 text-center dark:bg-slate-900">
        <AlertCircle className="h-9 w-9 text-red-500" />
        <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
          No se pudo abrir este correo
        </p>
        <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">{error}</p>
        <button
          type="button"
          onClick={onBackMobile}
          className="mt-4 min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Volver a la lista
        </button>
      </section>
    );
  }

  if (!message || !sanitized) {
    return (
      <section className="hidden h-full min-h-0 flex-1 flex-col items-center justify-center bg-[#F7F8FA] p-10 text-center lg:flex dark:bg-[#0B1120]">
        <Mail className="h-10 w-10 text-slate-300 dark:text-slate-700" />
        <h3 className="mt-4 font-display text-base font-semibold text-slate-800 dark:text-slate-200">
          Selecciona un correo para leerlo
        </h3>
        <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
          Los mensajes HTML se sanean con DOMPurify dentro de un contenedor aislado sin scripts y con imágenes remotas bloqueadas por defecto.
        </p>
      </section>
    );
  }

  const isAccountTwo = message.accountSlotId === 2;
  const senderEmail = message.from.email;
  const canBlockSender = Boolean(senderEmail && senderEmail.includes('@'));

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col bg-white dark:bg-slate-900">
      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 sm:px-5 dark:border-slate-800">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Volver a la lista"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onReply(message)}
            disabled={actionBusy}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50 whitespace-nowrap dark:text-slate-200 dark:hover:bg-slate-800"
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
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50 whitespace-nowrap dark:text-slate-200 dark:hover:bg-slate-800"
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
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50 whitespace-nowrap dark:text-slate-200 dark:hover:bg-slate-800"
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
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50 whitespace-nowrap dark:text-slate-200 dark:hover:bg-slate-800"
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
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-red-600 disabled:opacity-50 whitespace-nowrap dark:text-slate-200 dark:hover:bg-red-950/40 dark:hover:text-red-300"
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
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-red-600 disabled:opacity-50 whitespace-nowrap dark:border-red-900/70 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/40"
          >
            <Ban className="h-4 w-4 shrink-0" />
            <span>Bloquear remitente</span>
          </button>
        )}
      </div>

      {/* Subject & Metadata */}
      <div className="shrink-0 border-b border-slate-200 px-4 py-4 sm:px-6 dark:border-slate-800">
        <h2 className="font-display text-lg font-semibold leading-snug text-slate-900 sm:text-xl dark:text-slate-50">
          {message.subject}
        </h2>

        <div className="mt-3 flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
              isAccountTwo
                ? 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300'
                : 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300'
            }`}
            aria-hidden="true"
          >
            {getInitials(message.from.name || message.from.email)}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <div className="min-w-0 text-sm">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {message.from.name}
                </span>
                {message.from.email && message.from.email !== message.from.name && (
                  <span className="ml-1.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                    &lt;{message.from.email}&gt;
                  </span>
                )}
              </div>
              <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {formatFullMailDate(message.dateMs)}
              </span>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span>Para: {message.to || '—'}</span>
              {message.cc && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Cc: {message.cc}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span
                className={
                  isAccountTwo
                    ? 'font-medium text-teal-700 dark:text-teal-400'
                    : 'font-medium text-blue-700 dark:text-blue-400'
                }
              >
                Cuenta {message.accountSlotId}: {message.accountEmail}
              </span>
            </div>
          </div>
        </div>

        {/* Attachments */}
        {message.attachments.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Paperclip className="h-3.5 w-3.5" />
              Adjuntos ({message.attachments.length}):
            </span>
            {message.attachments.map((att) => (
              <button
                key={att.attachmentId}
                type="button"
                onClick={() => onDownloadAttachment(message, att)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span className="max-w-[180px] truncate">{att.filename}</span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {formatBytes(att.size)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Security & Remote Image Privacy Banner */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs sm:px-6 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          {sanitized.blockedRemoteResources > 0 && !allowRemoteImages ? (
            <>
              <ImageIcon className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                {sanitized.blockedRemoteResources}{' '}
                {sanitized.blockedRemoteResources === 1
                  ? 'imagen remota bloqueada por privacidad'
                  : 'imágenes remotas bloqueadas por privacidad'}
              </span>
            </>
          ) : (
            <>
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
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
              className="font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline dark:text-slate-300 dark:hover:text-slate-100"
            >
              {preferPlainText ? 'Ver HTML seguro' : 'Ver texto plano'}
            </button>
          )}
          {sanitized.blockedRemoteResources > 0 && !allowRemoteImages && (
            <button
              type="button"
              onClick={handleAllowImages}
              className="font-semibold text-blue-700 underline-offset-2 hover:underline dark:text-blue-400"
            >
              Mostrar imágenes
            </button>
          )}
          {allowRemoteImages && (
            <button
              type="button"
              onClick={handleHideImages}
              className="font-medium text-slate-600 underline-offset-2 hover:underline dark:text-slate-300"
            >
              Ocultar imágenes
            </button>
          )}
        </div>
      </div>

      {/* Sandboxed iframe without allow-scripts or allow-same-origin */}
      <div className="min-h-0 flex-1 bg-white dark:bg-slate-900">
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
