import {
  getWhatsAppChannelStatus,
  getWhatsAppProviderApiKey,
  getWhatsAppProviderApiUrl,
  isWhatsAppEndpointConfigured,
} from '../config.ts';
import type {
  NotificationDeliveryResult,
  NotificationProviderAdapter,
  SendNotificationInput,
} from './types.ts';

export class WhatsAppNotificationAdapter implements NotificationProviderAdapter {
  readonly channel = 'whatsapp' as const;

  isConfigured(): boolean {
    return isWhatsAppEndpointConfigured();
  }

  getStatus() {
    return getWhatsAppChannelStatus();
  }

  getConfigMessage(): string {
    return getWhatsAppChannelStatus().message;
  }

  async send(input: SendNotificationInput): Promise<NotificationDeliveryResult> {
    const status = this.getStatus();
    if (!status.configured || !status.readyToSend) {
      return {
        sent: false,
        configured: status.configured,
        channel: this.channel,
        status: 'disabled_not_configured',
        message: status.message,
      };
    }

    const apiKey = getWhatsAppProviderApiKey();
    const apiUrl = getWhatsAppProviderApiUrl();
    if (!apiKey || !apiUrl) {
      return {
        sent: false,
        configured: false,
        channel: this.channel,
        status: 'disabled_not_configured',
        message: this.getConfigMessage(),
      };
    }

    if (!input.to || !input.to.trim()) {
      return {
        sent: false,
        configured: true,
        channel: this.channel,
        status: 'failed',
        message:
          'No recipient phone number is available for WhatsApp reminders.',
        error: 'MISSING_RECIPIENT',
      };
    }

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: input.to.trim(),
          title: input.subject,
          message: input.body,
          metadata: input.metadata,
        }),
      });

      if (!response.ok) {
        return {
          sent: false,
          configured: true,
          channel: this.channel,
          status: 'failed',
          message: `WhatsApp provider returned HTTP ${response.status}.`,
          error: `HTTP_${response.status}`,
        };
      }

      return {
        sent: true,
        configured: true,
        channel: this.channel,
        status: 'sent',
        message:
          'WhatsApp reminder handed off to the configured WhatsApp provider.',
      };
    } catch (err) {
      return {
        sent: false,
        configured: true,
        channel: this.channel,
        status: 'failed',
        message: 'Unable to reach the configured WhatsApp provider.',
        error: err instanceof Error ? err.message : 'NETWORK_ERROR',
      };
    }
  }
}
