import {
  getEmailChannelStatus,
  getEmailFromAddress,
  getEmailProviderApiKey,
  getEmailProviderApiUrl,
  isEmailEndpointConfigured,
} from '../config.ts';
import type {
  NotificationDeliveryResult,
  NotificationProviderAdapter,
  SendNotificationInput,
} from './types.ts';

export class EmailNotificationAdapter implements NotificationProviderAdapter {
  readonly channel = 'email' as const;

  isConfigured(): boolean {
    return isEmailEndpointConfigured();
  }

  getStatus() {
    return getEmailChannelStatus();
  }

  getConfigMessage(): string {
    return getEmailChannelStatus().message;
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

    const apiKey = getEmailProviderApiKey();
    const apiUrl = getEmailProviderApiUrl();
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
        message: 'No recipient email address is available for this account.',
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
          from: getEmailFromAddress(),
          to: input.to.trim(),
          subject: input.subject,
          text: input.body,
          metadata: input.metadata,
        }),
      });

      if (!response.ok) {
        return {
          sent: false,
          configured: true,
          channel: this.channel,
          status: 'failed',
          message: `Email provider returned HTTP ${response.status}.`,
          error: `HTTP_${response.status}`,
        };
      }

      return {
        sent: true,
        configured: true,
        channel: this.channel,
        status: 'sent',
        message: 'Reminder email handed off to the configured email provider.',
      };
    } catch (err) {
      return {
        sent: false,
        configured: true,
        channel: this.channel,
        status: 'failed',
        message: 'Unable to reach the configured email provider.',
        error: err instanceof Error ? err.message : 'NETWORK_ERROR',
      };
    }
  }
}
