export type MailProviderType = 'gmail';

export type MailFolder = 'INBOX' | 'SENT' | 'ALL' | 'TRASH';

export type AccountSlotId = 1 | 2;

export interface MailAccount {
  slotId: AccountSlotId;
  provider: MailProviderType;
  email: string;
  label: string;
  messagesTotal?: number;
  threadsTotal?: number;
  expiresAt: number;
  needsReconnect?: boolean;
}

export interface EmailAddress {
  name: string;
  email: string;
  raw: string;
}

export interface MailAttachment {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
}

export interface MailSummary {
  id: string;
  threadId: string;
  accountSlotId: AccountSlotId;
  accountEmail: string;
  provider: MailProviderType;
  from: EmailAddress;
  to: string;
  subject: string;
  snippet: string;
  dateMs: number;
  isUnread: boolean;
  isInInbox: boolean;
  isInTrash: boolean;
  hasAttachments: boolean;
  labelIds: string[];
}

export interface MailDetail extends MailSummary {
  cc: string;
  replyTo: string;
  messageIdHeader: string;
  referencesHeader: string;
  htmlBody: string | null;
  textBody: string | null;
  attachments: MailAttachment[];
}

export interface ListMessagesParams {
  folder: MailFolder;
  query?: string;
  pageToken?: string;
  pageSize?: number;
}

export interface ListMessagesResult {
  messages: MailSummary[];
  nextPageToken: string | null;
}

export interface SendMailInput {
  to: string;
  cc?: string;
  subject: string;
  bodyText: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string;
}

export interface BlockedSenderRule {
  filterId: string;
  accountSlotId: AccountSlotId;
  accountEmail: string;
  senderPattern: string;
  addLabelIds: string[];
  removeLabelIds: string[];
}

export interface MailAuthError extends Error {
  status: number;
  isAuthError: boolean;
}

export type BulkMailAction =
  | 'archive'
  | 'trash'
  | 'restore'
  | 'markRead'
  | 'markUnread';

export interface BulkActionResult {
  succeededIds: string[];
  failedIds: string[];
  errorMessage?: string;
  isAuthError?: boolean;
}

/**
 * Interfaz agnóstica al proveedor de correo.
 * Permite agregar otros proveedores (p. ej. Outlook o IMAP vía pasarela)
 * sin modificar la capa de interfaz de usuario.
 */
export interface MailProvider {
  readonly type: MailProviderType;

  getProfile(accessToken: string): Promise<{
    email: string;
    messagesTotal?: number;
    threadsTotal?: number;
  }>;

  listMessages(
    account: Pick<MailAccount, 'slotId' | 'email'>,
    accessToken: string,
    params: ListMessagesParams
  ): Promise<ListMessagesResult>;

  getMessage(
    account: Pick<MailAccount, 'slotId' | 'email'>,
    accessToken: string,
    messageId: string
  ): Promise<MailDetail>;

  getAttachment(
    accessToken: string,
    messageId: string,
    attachmentId: string
  ): Promise<Uint8Array>;

  sendMessage(accessToken: string, input: SendMailInput): Promise<{ id: string; threadId: string }>;

  archiveMessage(accessToken: string, messageId: string): Promise<void>;

  trashMessage(accessToken: string, messageId: string): Promise<void>;

  untrashMessage(accessToken: string, messageId: string): Promise<void>;

  setReadState(accessToken: string, messageId: string, isRead: boolean): Promise<void>;

  batchAction(
    accessToken: string,
    messageIds: string[],
    action: BulkMailAction
  ): Promise<BulkActionResult>;

  listBlockedSenders(
    account: Pick<MailAccount, 'slotId' | 'email'>,
    accessToken: string
  ): Promise<BlockedSenderRule[]>;

  blockSender(
    account: Pick<MailAccount, 'slotId' | 'email'>,
    accessToken: string,
    senderEmail: string
  ): Promise<BlockedSenderRule>;

  unblockSender(accessToken: string, filterId: string): Promise<void>;
}
