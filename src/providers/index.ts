import { GmailProvider } from './GmailProvider';
import type { MailProvider, MailProviderType } from './MailProvider';

const providerRegistry: Record<MailProviderType, MailProvider> = {
  gmail: new GmailProvider(),
};

export function getMailProvider(type: MailProviderType = 'gmail'): MailProvider {
  const provider = providerRegistry[type];
  if (!provider) {
    throw new Error(`Proveedor de correo no soportado: ${type}`);
  }
  return provider;
}

export * from './MailProvider';
export { parseEmailAddress } from './GmailProvider';
