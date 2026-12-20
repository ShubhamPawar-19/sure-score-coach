import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Mail, MessageSquare, Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type {
  ExternalChannelsStatus,
  ReminderRow,
  RuntimeConfig,
} from '../../types/api.ts';
import { formatStatusLabel } from '../ui/format.tsx';
import { useToast } from '../ui/Toast.tsx';
import { EmptyState, PageHeader } from '../design-system/primitives.tsx';

interface RemindersPageProps {
  reminders: ReminderRow[];
  onRefresh: () => void;
  config?: RuntimeConfig | null;
}

export function RemindersPage({ reminders, onRefresh, config }: RemindersPageProps) {
  const { notify } = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [reminderDate, setReminderDate] = useState(new Date().toISOString().slice(0, 10));
  const [reminderType, setReminderType] = useState<
    'payment' | 'action_plan' | 'dispute_followup' | 'report_review'
  >('payment');
  const [saving, setSaving] = useState(false);

  const [channels, setChannels] = useState<ExternalChannelsStatus | null>(
    config
      ? {
          email: config.integrations.email,
          whatsapp: config.integrations.whatsapp,
        }
      : null
  );
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [whatsappPromptId, setWhatsappPromptId] = useState<number | null>(null);
  const [whatsappNumber, setWhatsappNumber] = useState('');

  useEffect(() => {
    let active = true;
    authFetch('/api/reminders')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.externalChannels) return;
        setChannels(json.externalChannels);
      })
      .catch(() => {
        // Keep fallback from config prop
      });
    return () => {
      active = false;
    };
  }, [config]);

  const emailStatus = channels?.email ??
    config?.integrations.email ?? {
      configured: false,
      readyToSend: false,
      envKey: 'EMAIL_PROVIDER_API_KEY',
      message:
        'Email reminders are disabled because EMAIL_PROVIDER_API_KEY is not configured. In-app reminders continue to work normally.',
    };

  const whatsappStatus = channels?.whatsapp ??
    config?.integrations.whatsapp ?? {
      configured: false,
      readyToSend: false,
      envKey: 'WHATSAPP_PROVIDER_API_KEY',
      message:
        'WhatsApp reminders are disabled because WHATSAPP_PROVIDER_API_KEY is not configured. In-app reminders continue to work normally.',
    };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) return;
    setSaving(true);
    try {
      const res = await authFetch('/api/reminders', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          reminderDate,
          reminderType,
        }),
      });
      if (!res.ok) throw new Error('Could not save reminder.');
      notify('In-app reminder added.', 'success');
      setTitle('');
      setDescription('');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const markComplete = async (id: number, status: string) => {
    const res = await authFetch(`/api/reminders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      notify('Reminder updated.', 'success');
      onRefresh();
    }
  };

  const handleDelete = async (id: number) => {
    const res = await authFetch(`/api/reminders/${id}`, { method: 'DELETE' });
    if (res.ok) {
      notify('Reminder deleted.', 'info');
      onRefresh();
    }
  };

  const handleSendExternal = async (
    id: number,
    channel: 'email' | 'whatsapp',
    recipient?: string
  ) => {
    const key = `${id}:${channel}`;
    setSendingKey(key);
    try {
      const res = await authFetch(`/api/reminders/${id}/send`, {
        method: 'POST',
        body: JSON.stringify({ channel, recipient }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(json.message || json.error || `Unable to send via ${channel}.`, 'error');
        return;
      }
      notify(json.message || `Reminder sent via ${channel}.`, 'success');
      if (channel === 'whatsapp') {
        setWhatsappPromptId(null);
        setWhatsappNumber('');
      }
    } catch {
      notify(`Unable to send reminder via ${channel}.`, 'error');
    } finally {
      setSendingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reminders"
        description="Track card payment due dates, action-plan targets, dispute follow-ups, and quarterly report reviews."
      />

      {/* Delivery Channels */}
      <section className="surface-panel divide-y divide-[#E3E7E4]">
        <div className="px-6 py-4">
          <h2 className="font-display text-sm font-semibold text-[#202925]">Delivery channels</h2>
        </div>
        <div className="px-6 py-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-[#202925]">
              In-app notifications <span className="font-normal text-[#1D6B48]">· Active</span>
            </p>
            <p className="mt-0.5 text-xs text-[#707B75]">
              Always enabled. Reminders appear directly in your workspace without external messaging
              keys.
            </p>
          </div>
        </div>
        <div className="px-6 py-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-[#202925]">
              Email reminders{' '}
              <span
                className={`font-normal ${
                  emailStatus.readyToSend ? 'text-[#1D6B48]' : 'text-[#707B75]'
                }`}
              >
                · {emailStatus.readyToSend ? 'Ready' : 'Disabled'}
              </span>
            </p>
            <p className="mt-0.5 text-xs text-[#707B75]">{emailStatus.message}</p>
          </div>
        </div>
        <div className="px-6 py-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-[#202925]">
              WhatsApp reminders{' '}
              <span
                className={`font-normal ${
                  whatsappStatus.readyToSend ? 'text-[#1D6B48]' : 'text-[#707B75]'
                }`}
              >
                · {whatsappStatus.readyToSend ? 'Ready' : 'Disabled'}
              </span>
            </p>
            <p className="mt-0.5 text-xs text-[#707B75]">{whatsappStatus.message}</p>
          </div>
        </div>
      </section>

      {/* Add Reminder Form */}
      <form onSubmit={handleCreate} className="surface-panel p-6 space-y-4">
        <h2 className="font-display text-sm font-semibold text-[#202925]">Add reminder</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            type="text"
            placeholder="Reminder title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            className="control-input sm:col-span-2"
          />
          <select
            value={reminderType}
            onChange={(e) =>
              setReminderType(
                e.target.value as 'payment' | 'action_plan' | 'dispute_followup' | 'report_review'
              )
            }
            className="control-input"
          >
            <option value="payment">Payment</option>
            <option value="action_plan">Action plan</option>
            <option value="dispute_followup">Dispute follow-up</option>
            <option value="report_review">Report review</option>
          </select>
          <input
            type="date"
            value={reminderDate}
            onChange={(e) => setReminderDate(e.target.value)}
            required
            className="control-input font-mono tabular-nums"
          />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            placeholder="Optional description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="control-input flex-1"
          />
          <button type="submit" disabled={saving} className="btn-primary px-4 py-2">
            <Plus className="h-4 w-4" />
            {saving ? 'Adding...' : 'Add reminder'}
          </button>
        </div>
      </form>

      {/* Scheduled List */}
      {reminders.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" />}
          title="No reminders scheduled"
          description="Create a payment due-date, dispute follow-up, or report review reminder above."
        />
      ) : (
        <section className="surface-panel divide-y divide-[#E3E7E4]">
          {reminders.map((r) => (
            <div key={r.id} className="px-6 py-4 space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#707B75]">
                    <span className="font-mono tabular-nums">{r.reminderDate}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatStatusLabel(r.reminderType)}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        r.status === 'completed' ? 'text-[#1D6B48] font-medium' : 'text-[#202925]'
                      }
                    >
                      {formatStatusLabel(r.status)}
                    </span>
                  </div>
                  <p
                    className={`mt-1 text-sm font-medium ${
                      r.status === 'completed' ? 'line-through text-[#929A95]' : 'text-[#202925]'
                    }`}
                  >
                    {r.title}
                  </p>
                  {r.description && (
                    <p className="mt-0.5 text-xs text-[#707B75]">{r.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {r.status !== 'completed' && (
                    <>
                      <button
                        type="button"
                        disabled={!emailStatus.readyToSend || sendingKey === `${r.id}:email`}
                        title={
                          emailStatus.readyToSend
                            ? 'Send reminder to your account email'
                            : emailStatus.message
                        }
                        onClick={() => handleSendExternal(r.id, 'email')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#707B75] hover:text-[#153B32] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        {sendingKey === `${r.id}:email` ? 'Sending...' : 'Email'}
                      </button>
                      <button
                        type="button"
                        disabled={!whatsappStatus.readyToSend || sendingKey === `${r.id}:whatsapp`}
                        title={
                          whatsappStatus.readyToSend
                            ? 'Send reminder via WhatsApp'
                            : whatsappStatus.message
                        }
                        onClick={() => setWhatsappPromptId((prev) => (prev === r.id ? null : r.id))}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#707B75] hover:text-[#153B32] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={() => markComplete(r.id, 'completed')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#153B32] hover:underline whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Done
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(r.id)}
                    aria-label={`Delete reminder ${r.title}`}
                    className="text-[#929A95] hover:text-[#9E2A2B] transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {whatsappPromptId === r.id && whatsappStatus.readyToSend && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendExternal(r.id, 'whatsapp', whatsappNumber);
                  }}
                  className="flex flex-col gap-2 pt-3 border-t border-[#E3E7E4] sm:flex-row sm:items-center"
                >
                  <input
                    type="tel"
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder="Recipient phone with country code (e.g. +9198XXXXXXXX)"
                    required
                    className="control-input flex-1 !py-1.5 !text-xs font-mono"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={sendingKey === `${r.id}:whatsapp`}
                      className="btn-primary !py-1.5 !px-3 !text-xs"
                    >
                      {sendingKey === `${r.id}:whatsapp` ? 'Sending...' : 'Send WhatsApp'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setWhatsappPromptId(null);
                        setWhatsappNumber('');
                      }}
                      className="btn-secondary !py-1.5 !px-3 !text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
