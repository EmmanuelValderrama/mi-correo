import type {
  BlockedSenderRule,
  BulkActionResult,
  BulkMailAction,
  EmailAddress,
  ListMessagesParams,
  ListMessagesResult,
  MailAccount,
  MailAttachment,
  MailAuthError,
  MailDetail,
  MailProvider,
  MailSummary,
  SendMailInput,
} from './MailProvider';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

interface GmailHeader {
  name: string;
  value: string;
}

interface GmailMessagePart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: {
    attachmentId?: string;
    size?: number;
    data?: string;
  };
  parts?: GmailMessagePart[];
}

interface GmailMessageResource {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailMessagePart;
}

interface GmailFilterResource {
  id: string;
  criteria?: {
    from?: string;
    to?: string;
    subject?: string;
    query?: string;
  };
  action?: {
    addLabelIds?: string[];
    removeLabelIds?: string[];
    forward?: string;
  };
}

function createProviderError(message: string, status: number): MailAuthError {
  const err = new Error(message) as MailAuthError;
  err.status = status;
  err.isAuthError = status === 401;
  return err;
}

function decodeBase64UrlToBytes(data: string): Uint8Array {
  const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + padding);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlToUtf8(data: string): string {
  const bytes = decodeBase64UrlToBytes(data);
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder('latin1').decode(bytes);
  }
}

function encodeUtf8ToBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeaderValue(value: string): string {
  if (/^[\x20-\x7E]*$/.test(value)) {
    return value;
  }
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function sanitizeHeaderLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function getHeader(headers: GmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  const found = headers.find((h) => h.name.toLowerCase() === target);
  return found?.value ?? '';
}

export function parseEmailAddress(raw: string): EmailAddress {
  const cleaned = raw.trim();
  if (!cleaned) {
    return { name: 'Desconocido', email: '', raw: '' };
  }
  const angleMatch = cleaned.match(/^(?:"?([^"]*)"?\s*)?<([^<>]+)>$/);
  if (angleMatch) {
    const name = (angleMatch[1] || '').trim();
    const email = angleMatch[2].trim();
    return { name: name || email, email, raw: cleaned };
  }
  const emailOnlyMatch = cleaned.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (emailOnlyMatch) {
    return { name: emailOnlyMatch[0], email: emailOnlyMatch[0], raw: cleaned };
  }
  return { name: cleaned, email: cleaned, raw: cleaned };
}

function hasAttachmentPart(part: GmailMessagePart | undefined): boolean {
  if (!part) return false;
  if (part.filename && part.filename.length > 0 && part.body?.attachmentId) {
    return true;
  }
  if (part.parts) {
    return part.parts.some(hasAttachmentPart);
  }
  return false;
}

function extractBodyAndAttachments(root: GmailMessagePart | undefined): {
  htmlBody: string | null;
  textBody: string | null;
  attachments: MailAttachment[];
} {
  let htmlBody: string | null = null;
  let textBody: string | null = null;
  const attachments: MailAttachment[] = [];

  const visit = (part: GmailMessagePart | undefined) => {
    if (!part) return;
    const mime = (part.mimeType || '').toLowerCase();
    const filename = (part.filename || '').trim();

    if (filename && part.body?.attachmentId) {
      attachments.push({
        attachmentId: part.body.attachmentId,
        filename,
        mimeType: part.mimeType || 'application/octet-stream',
        size: part.body.size || 0,
      });
    } else if (part.body?.data) {
      if (mime === 'text/html' && htmlBody === null) {
        htmlBody = decodeBase64UrlToUtf8(part.body.data);
      } else if (mime === 'text/plain' && textBody === null) {
        textBody = decodeBase64UrlToUtf8(part.body.data);
      }
    }

    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        visit(child);
      }
    }
  };

  visit(root);
  return { htmlBody, textBody, attachments };
}

async function gmailFetch<T>(
  accessToken: string,
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${GMAIL_API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const apiMsg =
      typeof data === 'object' &&
      data !== null &&
      'error' in data &&
      typeof (data as { error?: { message?: string } }).error?.message === 'string'
        ? (data as { error: { message: string } }).error.message
        : `Error HTTP ${response.status} al comunicarse con Gmail.`;

    if (response.status === 401) {
      throw createProviderError('La sesión de esta cuenta expiró. Reconéctala para continuar.', 401);
    }
    if (response.status === 403) {
      throw createProviderError(
        `Permiso insuficiente en Gmail (${apiMsg}). Verifica que la API de Gmail esté habilitada y los permisos aceptados.`,
        403
      );
    }
    throw createProviderError(apiMsg, response.status);
  }

  return data as T;
}

function buildFolderQuery(folder: ListMessagesParams['folder'], userQuery?: string): string {
  const parts: string[] = [];
  if (folder === 'INBOX') parts.push('in:inbox');
  else if (folder === 'SENT') parts.push('in:sent');
  else if (folder === 'TRASH') parts.push('in:trash');
  // 'ALL' includes everything except spam/trash by default in Gmail API unless specified

  const trimmed = (userQuery || '').trim();
  if (trimmed) {
    parts.push(`(${trimmed})`);
  }
  return parts.join(' ');
}

function toMailSummary(
  account: Pick<MailAccount, 'slotId' | 'email'>,
  msg: GmailMessageResource
): MailSummary {
  const headers = msg.payload?.headers;
  const fromRaw = getHeader(headers, 'From');
  const toRaw = getHeader(headers, 'To');
  const subjectRaw = getHeader(headers, 'Subject').trim();
  const dateHeader = getHeader(headers, 'Date');
  const internalMs = msg.internalDate ? Number(msg.internalDate) : Date.parse(dateHeader) || Date.now();
  const labelIds = msg.labelIds || [];

  return {
    id: msg.id,
    threadId: msg.threadId,
    accountSlotId: account.slotId,
    accountEmail: account.email,
    provider: 'gmail',
    from: parseEmailAddress(fromRaw),
    to: toRaw,
    subject: subjectRaw || '(Sin asunto)',
    snippet: decodeHtmlEntities(msg.snippet || ''),
    dateMs: Number.isFinite(internalMs) ? internalMs : Date.now(),
    isUnread: labelIds.includes('UNREAD'),
    isInInbox: labelIds.includes('INBOX'),
    isInTrash: labelIds.includes('TRASH'),
    hasAttachments: hasAttachmentPart(msg.payload),
    labelIds,
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await fn(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

export class GmailProvider implements MailProvider {
  readonly type = 'gmail' as const;

  async getProfile(accessToken: string) {
    const profile = await gmailFetch<{
      emailAddress: string;
      messagesTotal?: number;
      threadsTotal?: number;
    }>(accessToken, '/profile');

    return {
      email: profile.emailAddress,
      messagesTotal: profile.messagesTotal,
      threadsTotal: profile.threadsTotal,
    };
  }

  async listMessages(
    account: Pick<MailAccount, 'slotId' | 'email'>,
    accessToken: string,
    params: ListMessagesParams
  ): Promise<ListMessagesResult> {
    const sp = new URLSearchParams();
    sp.set('maxResults', String(params.pageSize ?? 20));

    const q = buildFolderQuery(params.folder, params.query);
    if (q) sp.set('q', q);
    if (params.folder === 'TRASH') sp.set('includeSpamTrash', 'true');
    if (params.pageToken) sp.set('pageToken', params.pageToken);

    const listRes = await gmailFetch<{
      messages?: { id: string; threadId: string }[];
      nextPageToken?: string;
    }>(accessToken, `/messages?${sp.toString()}`);

    const stubs = listRes.messages || [];
    if (stubs.length === 0) {
      return { messages: [], nextPageToken: null };
    }

    const detailed = await mapWithConcurrency(stubs, 6, async (stub) => {
      const metaParams = new URLSearchParams();
      metaParams.set('format', 'metadata');
      metaParams.append('metadataHeaders', 'From');
      metaParams.append('metadataHeaders', 'To');
      metaParams.append('metadataHeaders', 'Subject');
      metaParams.append('metadataHeaders', 'Date');
      return gmailFetch<GmailMessageResource>(
        accessToken,
        `/messages/${encodeURIComponent(stub.id)}?${metaParams.toString()}`
      );
    });

    return {
      messages: detailed.map((m) => toMailSummary(account, m)),
      nextPageToken: listRes.nextPageToken ?? null,
    };
  }

  async getMessage(
    account: Pick<MailAccount, 'slotId' | 'email'>,
    accessToken: string,
    messageId: string
  ): Promise<MailDetail> {
    const msg = await gmailFetch<GmailMessageResource>(
      accessToken,
      `/messages/${encodeURIComponent(messageId)}?format=full`
    );
    const summary = toMailSummary(account, msg);
    const headers = msg.payload?.headers;
    const { htmlBody, textBody, attachments } = extractBodyAndAttachments(msg.payload);

    return {
      ...summary,
      cc: getHeader(headers, 'Cc'),
      replyTo: getHeader(headers, 'Reply-To'),
      messageIdHeader: getHeader(headers, 'Message-ID') || getHeader(headers, 'Message-Id'),
      referencesHeader: getHeader(headers, 'References'),
      htmlBody,
      textBody,
      attachments,
    };
  }

  async getAttachment(
    accessToken: string,
    messageId: string,
    attachmentId: string
  ): Promise<Uint8Array> {
    const res = await gmailFetch<{ data: string }>(
      accessToken,
      `/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`
    );
    return decodeBase64UrlToBytes(res.data || '');
  }

  async sendMessage(
    accessToken: string,
    input: SendMailInput
  ): Promise<{ id: string; threadId: string }> {
    const headers: string[] = [
      `To: ${sanitizeHeaderLine(input.to)}`,
    ];
    if (input.cc && input.cc.trim()) {
      headers.push(`Cc: ${sanitizeHeaderLine(input.cc)}`);
    }
    headers.push(`Subject: ${encodeMimeHeaderValue(sanitizeHeaderLine(input.subject))}`);
    if (input.inReplyTo && input.inReplyTo.trim()) {
      headers.push(`In-Reply-To: ${sanitizeHeaderLine(input.inReplyTo)}`);
    }
    if (input.references && input.references.trim()) {
      headers.push(`References: ${sanitizeHeaderLine(input.references)}`);
    }
    headers.push('MIME-Version: 1.0');
    headers.push('Content-Type: text/plain; charset="UTF-8"');
    headers.push('Content-Transfer-Encoding: base64');

    const bodyBase64 = encodeUtf8ToBase64Url(input.bodyText)
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    const padded = bodyBase64 + (bodyBase64.length % 4 === 0 ? '' : '='.repeat(4 - (bodyBase64.length % 4)));
    const wrappedBody = padded.match(/.{1,76}/g)?.join('\r\n') || '';

    const rawMime = `${headers.join('\r\n')}\r\n\r\n${wrappedBody}`;
    const raw = encodeUtf8ToBase64Url(rawMime);

    return gmailFetch<{ id: string; threadId: string }>(accessToken, '/messages/send', {
      method: 'POST',
      body: JSON.stringify({
        raw,
        ...(input.threadId ? { threadId: input.threadId } : {}),
      }),
    });
  }

  async archiveMessage(accessToken: string, messageId: string): Promise<void> {
    await gmailFetch(accessToken, `/messages/${encodeURIComponent(messageId)}/modify`, {
      method: 'POST',
      body: JSON.stringify({
        removeLabelIds: ['INBOX'],
      }),
    });
  }

  async trashMessage(accessToken: string, messageId: string): Promise<void> {
    await gmailFetch(accessToken, `/messages/${encodeURIComponent(messageId)}/trash`, {
      method: 'POST',
    });
  }

  async untrashMessage(accessToken: string, messageId: string): Promise<void> {
    await gmailFetch(accessToken, `/messages/${encodeURIComponent(messageId)}/untrash`, {
      method: 'POST',
    });
  }

  async setReadState(accessToken: string, messageId: string, isRead: boolean): Promise<void> {
    await gmailFetch(accessToken, `/messages/${encodeURIComponent(messageId)}/modify`, {
      method: 'POST',
      body: JSON.stringify(
        isRead
          ? { removeLabelIds: ['UNREAD'] }
          : { addLabelIds: ['UNREAD'] }
      ),
    });
  }

  async batchAction(
    accessToken: string,
    messageIds: string[],
    action: BulkMailAction
  ): Promise<BulkActionResult> {
    const uniqueIds = Array.from(new Set(messageIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      return { succeededIds: [], failedIds: [] };
    }

    const labelPayload: { addLabelIds?: string[]; removeLabelIds?: string[] } =
      action === 'archive'
        ? { removeLabelIds: ['INBOX'] }
        : action === 'trash'
          ? { addLabelIds: ['TRASH'], removeLabelIds: ['INBOX'] }
          : action === 'restore'
            ? { removeLabelIds: ['TRASH'] }
            : action === 'markRead'
              ? { removeLabelIds: ['UNREAD'] }
              : { addLabelIds: ['UNREAD'] };

    // Gmail API batchModify accepts up to 1,000 IDs per request.
    const BATCH_LIMIT = 1000;
    const succeededIds: string[] = [];
    const failedIds: string[] = [];
    let errorMessage: string | undefined;
    let isAuthError = false;

    for (let i = 0; i < uniqueIds.length; i += BATCH_LIMIT) {
      const chunk = uniqueIds.slice(i, i + BATCH_LIMIT);
      if (isAuthError) {
        failedIds.push(...chunk);
        continue;
      }

      try {
        await gmailFetch(accessToken, '/messages/batchModify', {
          method: 'POST',
          body: JSON.stringify({
            ids: chunk,
            ...labelPayload,
          }),
        });
        succeededIds.push(...chunk);
      } catch (err) {
        const authErr =
          typeof err === 'object' &&
          err !== null &&
          'isAuthError' in err &&
          Boolean((err as MailAuthError).isAuthError);
        if (authErr) isAuthError = true;
        errorMessage =
          errorMessage ||
          (err instanceof Error ? err.message : 'Error al ejecutar la acción en lote.');
        failedIds.push(...chunk);
      }
    }

    return {
      succeededIds,
      failedIds,
      ...(errorMessage ? { errorMessage } : {}),
      ...(isAuthError ? { isAuthError: true } : {}),
    };
  }

  async listBlockedSenders(
    account: Pick<MailAccount, 'slotId' | 'email'>,
    accessToken: string
  ): Promise<BlockedSenderRule[]> {
    const res = await gmailFetch<{ filter?: GmailFilterResource[] }>(
      accessToken,
      '/settings/filters'
    );
    const filters = res.filter || [];
    const rules: BlockedSenderRule[] = [];

    for (const f of filters) {
      const from = f.criteria?.from?.trim();
      const addLabels = f.action?.addLabelIds || [];
      const removeLabels = f.action?.removeLabelIds || [];
      if (from && addLabels.includes('TRASH') && removeLabels.includes('INBOX')) {
        rules.push({
          filterId: f.id,
          accountSlotId: account.slotId,
          accountEmail: account.email,
          senderPattern: from,
          addLabelIds: addLabels,
          removeLabelIds: removeLabels,
        });
      }
    }
    return rules;
  }

  async blockSender(
    account: Pick<MailAccount, 'slotId' | 'email'>,
    accessToken: string,
    senderEmail: string
  ): Promise<BlockedSenderRule> {
    const cleaned = senderEmail.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      throw createProviderError('Dirección de remitente no válida para bloquear.', 400);
    }

    const created = await gmailFetch<GmailFilterResource>(accessToken, '/settings/filters', {
      method: 'POST',
      body: JSON.stringify({
        criteria: {
          from: cleaned,
        },
        action: {
          addLabelIds: ['TRASH'],
          removeLabelIds: ['INBOX'],
        },
      }),
    });

    return {
      filterId: created.id,
      accountSlotId: account.slotId,
      accountEmail: account.email,
      senderPattern: created.criteria?.from || cleaned,
      addLabelIds: created.action?.addLabelIds || ['TRASH'],
      removeLabelIds: created.action?.removeLabelIds || ['INBOX'],
    };
  }

  async unblockSender(accessToken: string, filterId: string): Promise<void> {
    await gmailFetch(accessToken, `/settings/filters/${encodeURIComponent(filterId)}`, {
      method: 'DELETE',
    });
  }
}
