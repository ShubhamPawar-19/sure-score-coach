import type { ChannelIntegrationStatus } from '../config.ts';
import { EmailNotificationAdapter } from './email-adapter.ts';
import type {
  NotificationChannel,
  NotificationDeliveryResult,
  SendNotificationInput,
} from './types.ts';
import { WhatsAppNotificationAdapter } from './whatsapp-adapter.ts';

export type {
  NotificationChannel,
  NotificationDeliveryResult,
  NotificationProviderAdapter,
  SendNotificationInput,
} from './types.ts';
export { EmailNotificationAdapter } from './email-adapter.ts';
export { WhatsAppNotificationAdapter } from './whatsapp-adapter.ts';

export const emailAdapter = new EmailNotificationAdapter();
export const whatsappAdapter = new WhatsAppNotificationAdapter();

export interface ExternalChannelsStatus {
  email: ChannelIntegrationStatus;
  whatsapp: ChannelIntegrationStatus;
}

export function getExternalChannelsStatus(): ExternalChannelsStatus {
  return {
    email: emailAdapter.getStatus(),
    whatsapp: whatsappAdapter.getStatus(),
  };
}

export async function sendOptionalReminderNotification(
  channel: NotificationChannel,
  input: SendNotificationInput
): Promise<NotificationDeliveryResult> {
  const adapter = channel === 'email' ? emailAdapter : whatsappAdapter;
  return adapter.send(input);
}
