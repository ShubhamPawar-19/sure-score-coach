
import React, { useEffect, useState } from 'react';
import { authFetch } from '../../lib/firebase.ts';
import type {
  ConsentRecord,
  RuntimeConfig,
  UserProfileRecord,
  UserRecord,
} from '../../types/api.ts';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { useToast } from '../ui/Toast.tsx';
import { PageHeader } from '../design-system/primitives.tsx';

interface SettingsPageProps {
  user: UserRecord;
  profile: UserProfileRecord | null;
  consents: ConsentRecord[];
  config?: RuntimeConfig | null;
  onRefreshProfile: () => Promise<void>;
  onRefreshDashboard: () => void;
  onAccountDeleted: () => void;
}

type ConsentType = 'data_processing' | 'ai_explanations' | 'analytics';

export function SettingsPage({
  user,
  profile,
  consents,
  config,
  onRefreshProfile,
  onRefreshDashboard,
  onAccountDeleted,
}: SettingsPageProps) {
  const { notify } = useToast();
  const [firstName, setFirstName] = useState(profile?.firstName || '');
  const [employment, setEmployment] = useState(profile?.employmentCategory || 'salaried');
  const [saving, setSaving] = useState(false);

  const [inApp, setInApp] = useState(profile?.notificationPrefs?.inApp ?? true);
  const [paymentReminders, setPaymentReminders] = useState(
    profile?.notificationPrefs?.paymentReminders ?? true
  );
  const [disputeFollowups, setDisputeFollowups] = useState(
    profile?.notificationPrefs?.disputeFollowups ?? true
  );
  const [emailDigest, setEmailDigest] = useState(
    profile?.notificationPrefs?.emailDigest ?? false
  );
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savingConsent, setSavingConsent] = useState<ConsentType | null>(null);

  const [fetchedConfig, setFetchedConfig] = useState<RuntimeConfig | null>(null);

  const [clearDemoOpen, setClearDemoOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setInApp(profile?.notificationPrefs?.inApp ?? true);
    setPaymentReminders(profile?.notificationPrefs?.paymentReminders ?? true);
    setDisputeFollowups(profile?.notificationPrefs?.disputeFollowups ?? true);
    setEmailDigest(profile?.notificationPrefs?.emailDigest ?? false);
    setFirstName(profile?.firstName || '');
    setEmployment(profile?.employmentCategory || 'salaried');
  }, [profile]);

  useEffect(() => {
    if (config) return;

    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((json: RuntimeConfig | null) => {
        if (json) setFetchedConfig(json);
      })
      .catch(() => {
        // Leave fallback empty if unreachable.
      });
  }, [config]);

  const effectiveConfig = config ?? fetchedConfig;
  const emailReady = Boolean(effectiveConfig?.integrations.email.readyToSend);

  const latestConsent = (type: ConsentType) => {
    const latest = consents
      .filter((consent) => consent.consentType === type)
      .reduce<(typeof consents)[number] | null>((current, candidate) => {
        if (!current) return candidate;

        return new Date(candidate.grantedAt).getTime() >=
          new Date(current.grantedAt).getTime()
          ? candidate
          : current;
      }, null);

    return latest?.granted ?? false;
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    try {
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: firstName.trim(),
          employmentCategory: employment,
        }),
      });

      if (!res.ok) throw new Error('Could not save profile.');

      notify('Profile updated.', 'success');
      onRefreshProfile();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveNotificationPrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);

    try {
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          notificationPrefs: {
            inApp,
            paymentReminders,
            disputeFollowups,
            emailDigest: emailReady ? emailDigest : false,
          },
        }),
      });

      if (!res.ok) throw new Error('Could not save notification preferences.');

      notify('Notification preferences saved.', 'success');
      onRefreshProfile();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const toggleConsent = async (consentType: ConsentType, granted: boolean) => {
    if (savingConsent) return;

    setSavingConsent(consentType);

    try {
      const res = await authFetch('/api/consents', {
        method: 'POST',
        body: JSON.stringify({ consentType, granted }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'Failed to update consent.');
      }

      await onRefreshProfile();

      notify(
        granted ? 'Consent granted.' : 'Consent withdrawn.',
        'info'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update consent.', 'error');
    } finally {
      setSavingConsent(null);
    }
  };

  const handleClearDemo = async () => {
    setBusy(true);

    try {
      await authFetch('/api/demo/clear', { method: 'POST' });
      notify('Demo data cleared.', 'success');
      setClearDemoOpen(false);
      onRefreshProfile();
      onRefreshDashboard();
    } finally {
      setBusy(false);
    }
  };

  const handleActivateDemo = async () => {
    setBusy(true);

    try {
      await authFetch('/api/demo/activate', { method: 'POST' });
      notify('Rahul Sharma demo report loaded.', 'success');
      onRefreshProfile();
      onRefreshDashboard();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (confirmText !== 'DELETE') {
      notify('Please type DELETE to confirm.', 'error');
      return;
    }

    setBusy(true);

    try {
      const res = await authFetch('/api/account/delete', {
        method: 'POST',
        body: JSON.stringify({ confirm: 'DELETE' }),
      });

      if (!res.ok) throw new Error('Deletion failed.');

      notify('All stored account data deleted.', 'success');
      setDeleteOpen(false);
      onAccountDeleted();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Deletion failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const consentButton = (type: ConsentType) => {
    const granted = latestConsent(type);
    const loading = savingConsent === type;

    return (
      <button
        type="button"
        disabled={savingConsent !== null}
        onClick={() => toggleConsent(type, !granted)}
        className="btn-secondary !py-1.5 !px-3 !text-xs disabled:opacity-50"
      >
        {loading ? 'Saving...' : granted ? 'Withdraw' : 'Grant'}
      </button>
    );
  };

  return (
    <div className="space-y-8 max-w-3xl">
      <PageHeader
        title="Settings"
        description="Manage your profile, notification preferences, privacy consents, storage status, and account data."
      />

      {/* Profile */}
      <form onSubmit={saveProfile} className="surface-panel p-6 space-y-4">
        <h2 className="font-display text-sm font-semibold text-[#202925]">Profile</h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[#707B75]">First name</label>
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="control-input mt-1"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#707B75]">Email</label>
            <input
              type="email"
              value={user.email}
              disabled
              className="control-input mt-1 !bg-[#F8F9F7] !text-[#707B75]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#707B75]">
              Employment category
            </label>
            <select
              value={employment}
              onChange={(e) => setEmployment(e.target.value)}
              className="control-input mt-1"
            >
              <option value="salaried">Salaried</option>
              <option value="self_employed">Self-employed</option>
              <option value="freelancer">Freelancer</option>
              <option value="student">Student</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>

        <button type="submit" disabled={saving} className="btn-primary px-4 py-2">
          {saving ? 'Saving...' : 'Save profile'}
        </button>
      </form>

      {/* Notification Preferences */}
      <form onSubmit={saveNotificationPrefs} className="surface-panel p-6 space-y-4">
        <h2 className="font-display text-sm font-semibold text-[#202925]">
          Notification preferences
        </h2>

        <div className="divide-y divide-[#E3E7E4]">
          <label className="flex items-start justify-between gap-4 py-3 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-[#202925]">In-app reminders &amp; alerts</p>
              <p className="text-xs text-[#707B75]">
                Show upcoming tasks and updates inside your workspace.
              </p>
            </div>
            <input
              type="checkbox"
              checked={inApp}
              onChange={(e) => setInApp(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#153B32]"
            />
          </label>

          <label className="flex items-start justify-between gap-4 py-3 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-[#202925]">Payment date reminders</p>
              <p className="text-xs text-[#707B75]">
                Highlight credit card and EMI due dates before they arrive.
              </p>
            </div>
            <input
              type="checkbox"
              checked={paymentReminders}
              onChange={(e) => setPaymentReminders(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#153B32]"
            />
          </label>

          <label className="flex items-start justify-between gap-4 py-3 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-[#202925]">Dispute follow-up reminders</p>
              <p className="text-xs text-[#707B75]">
                Keep track of bureau and lender follow-up milestones.
              </p>
            </div>
            <input
              type="checkbox"
              checked={disputeFollowups}
              onChange={(e) => setDisputeFollowups(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#153B32]"
            />
          </label>

          <label
            className={`flex items-start justify-between gap-4 py-3 ${emailReady ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
              }`}
          >
            <div>
              <p className="text-sm font-medium text-[#202925]">
                Email digest{' '}
                <span className="font-normal text-[#707B75]">
                  · {emailReady ? 'Available' : 'Optional adapter disabled'}
                </span>
              </p>
              <p className="text-xs text-[#707B75]">
                {emailReady
                  ? 'Receive periodic reminder summaries by email.'
                  : effectiveConfig?.integrations.email.message ??
                  'Configure email credentials on the server to enable email digests.'}
              </p>
            </div>
            <input
              type="checkbox"
              checked={emailReady && emailDigest}
              disabled={!emailReady}
              onChange={(e) => setEmailDigest(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#153B32] disabled:cursor-not-allowed"
            />
          </label>
        </div>

        <button type="submit" disabled={savingPrefs} className="btn-primary px-4 py-2">
          {savingPrefs ? 'Saving...' : 'Save preferences'}
        </button>
      </form>

      {/* Optional Integrations & Storage */}
      {effectiveConfig && (
        <section className="surface-panel p-6 space-y-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#202925]">
              Optional integrations &amp; storage
            </h2>
            <p className="mt-0.5 text-xs text-[#707B75]">
              Core analysis, action plans, disputes, reminders, and progress tracking run without
              external messaging keys.
            </p>
          </div>

          <div className="divide-y divide-[#E3E7E4]">
            <div className="py-3">
              <p className="text-sm font-medium text-[#202925]">
                Email delivery adapter{' '}
                <span
                  className={`font-normal ${effectiveConfig.integrations.email.readyToSend
                    ? 'text-[#1D6B48]'
                    : 'text-[#707B75]'
                    }`}
                >
                  · {effectiveConfig.integrations.email.readyToSend ? 'Configured' : 'Disabled'}
                </span>
              </p>
              <p className="mt-0.5 text-xs text-[#707B75]">
                {effectiveConfig.integrations.email.message}
              </p>
            </div>

            <div className="py-3">
              <p className="text-sm font-medium text-[#202925]">
                WhatsApp delivery adapter{' '}
                <span
                  className={`font-normal ${effectiveConfig.integrations.whatsapp.readyToSend
                    ? 'text-[#1D6B48]'
                    : 'text-[#707B75]'
                    }`}
                >
                  · {effectiveConfig.integrations.whatsapp.readyToSend
                    ? 'Configured'
                    : 'Disabled'}
                </span>
              </p>
              <p className="mt-0.5 text-xs text-[#707B75]">
                {effectiveConfig.integrations.whatsapp.message}
              </p>
            </div>

            <div className="py-3">
              <p className="text-sm font-medium text-[#202925]">
                Plain-language explanation engine{' '}
                <span
                  className={`font-normal ${effectiveConfig.integrations.ai.configured
                    ? 'text-[#1D6B48]'
                    : 'text-[#707B75]'
                    }`}
                >
                  · {effectiveConfig.integrations.ai.configured
                    ? 'AI enabled'
                    : 'Deterministic fallback'}
                </span>
              </p>
              <p className="mt-0.5 text-xs text-[#707B75]">
                {effectiveConfig.integrations.ai.message}
              </p>
            </div>

            <div className="py-3">
              <p className="text-sm font-medium text-[#202925]">
                Maximum PDF upload size{' '}
                <span className="font-mono font-normal text-[#707B75] tabular-nums">
                  · {effectiveConfig.maxUploadLabel}
                </span>
              </p>
            </div>

            {effectiveConfig.storage && (
              <div className="py-3">
                <p className="text-sm font-medium text-[#202925]">
                  Private file storage{' '}
                  <span className="font-normal text-[#707B75] capitalize">
                    · {effectiveConfig.storage.provider}
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-[#707B75]">
                  {effectiveConfig.storage.message}
                </p>
                {effectiveConfig.storage.warning && (
                  <p className="mt-1.5 text-xs font-medium text-[#9A5B13]">
                    {effectiveConfig.storage.warning}
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Privacy & Consents */}
      <section className="surface-panel p-6 space-y-4">
        <h2 className="font-display text-sm font-semibold text-[#202925]">
          Privacy &amp; consent controls
        </h2>

        <div className="divide-y divide-[#E3E7E4]">
          <div className="flex items-center justify-between gap-4 py-3">
            <div>
              <p className="text-sm font-medium text-[#202925]">Credit profile processing</p>
              <p className="text-xs text-[#707B75]">
                Required to run deterministic analysis on your uploaded or manual reports.
              </p>
            </div>
            {consentButton('data_processing')}
          </div>

          <div className="flex items-center justify-between gap-4 py-3">
            <div>
              <p className="text-sm font-medium text-[#202925]">
                AI plain-language explanations
              </p>
              <p className="text-xs text-[#707B75]">
                Optional. Allows structured finding summaries to be explained in plain language.
              </p>
            </div>
            {consentButton('ai_explanations')}
          </div>

          <div className="flex items-center justify-between gap-4 py-3">
            <div>
              <p className="text-sm font-medium text-[#202925]">
                Anonymous product usage analytics
              </p>
              <p className="text-xs text-[#707B75]">
                Optional. Helps us understand feature adoption and improve the product. Credit
                scores, financial details, and report contents should not be sent to analytics.
              </p>
            </div>
            {consentButton('analytics')}
          </div>
        </div>
      </section>

      {/* Demo Data */}
      <section className="surface-panel p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#202925]">
            Sample demo dataset
          </h2>
          <p className="mt-0.5 text-xs text-[#707B75]">
            Load or remove the fictional Rahul Sharma CIBIL demo reports.
          </p>
        </div>

        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={handleActivateDemo}
            className="btn-secondary !py-1.5 !px-3 !text-xs"
          >
            Load demo
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setClearDemoOpen(true)}
            className="btn-secondary !py-1.5 !px-3 !text-xs !text-[#9E2A2B]"
          >
            Clear demo
          </button>
        </div>
      </section>

      {/* Permanent Deletion */}
      <section className="rounded-[10px] border border-[#E8C7C7] bg-[#FAEEEE]/50 p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#9E2A2B]">
            Delete all my data
          </h2>
          <p className="mt-0.5 text-xs text-[#707B75]">
            Permanently deletes your profile, reports, uploaded PDFs, disputes, reminders, and
            progress snapshots.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setDeleteOpen(true)}
          className="btn-danger px-4 py-2 shrink-0"
        >
          Delete account data
        </button>
      </section>

      <ConfirmDialog
        open={clearDemoOpen}
        title="Clear demo reports?"
        description="This removes only fictional sample reports labelled as demo data."
        confirmLabel="Clear demo"
        destructive
        busy={busy}
        onConfirm={handleClearDemo}
        onCancel={() => setClearDemoOpen(false)}
      />

      <ConfirmDialog
        open={deleteOpen}
        title="Permanently delete all data?"
        description="This action cannot be undone. Type DELETE below to confirm permanent removal."
        confirmLabel="Delete forever"
        destructive
        busy={busy}
        onConfirm={handleDeleteAccount}
        onCancel={() => {
          setDeleteOpen(false);
          setConfirmText('');
        }}
      >
        <input
          type="text"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          placeholder="Type DELETE"
          className="control-input font-mono"
        />
      </ConfirmDialog>
    </div>
  );
}
