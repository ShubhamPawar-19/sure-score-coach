import type { ChannelIntegrationStatus } from '../config.ts';

export type NotificationChannel = 'email' | 'whatsapp';

export interface SendNotificationInput {
  to?: string;
  subject: string;
  body: string;
  metadata?: {
    reminderId?: string;
    userId?: string;
    category?: string;
    scheduledFor?: string;
  };
}

export interface NotificationDeliveryResult {
  sent: boolean;
  configured: boolean;
  channel: NotificationChannel;
  status: 'sent' | 'disabled_not_configured' | 'failed';
  message: string;
  error?: string;
}

export interface NotificationProviderAdapter {
  readonly channel: NotificationChannel;
  isConfigured(): boolean;
  getStatus(): ChannelIntegrationStatus;
  getConfigMessage(): string;
  send(input: SendNotificationInput): Promise<NotificationDeliveryResult>;
}
