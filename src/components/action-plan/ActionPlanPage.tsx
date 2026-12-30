import React, { useState } from 'react';
import { CheckSquare } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type {
  AppRoute,
  CreditAccountRow,
  CreditFindingRow,
  DisputePrefill,
  RecommendationRow,
} from '../../types/api.ts';
import { buildDisputePrefillFromRecommendation } from '../ui/format.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { useToast } from '../ui/Toast.tsx';
import { EmptyState, FinancialMetric, PageHeader } from '../design-system/primitives.tsx';
import { RecommendationItem } from '../design-system/DataViews.tsx';

interface ActionPlanPageProps {
  recommendations: RecommendationRow[];
  findings?: CreditFindingRow[];
  accounts?: CreditAccountRow[];
  isDemo?: boolean;
  onRefresh: () => void;
  onNavigate?: (r: AppRoute) => void;
  onOpenDispute?: (prefill: DisputePrefill) => void;
}

type StatusFilter = 'all' | 'not_started' | 'in_progress' | 'completed' | 'dismissed';

function matchAccountForRecommendation(
  rec: RecommendationRow,
  findings: CreditFindingRow[],
  accounts: CreditAccountRow[]
): CreditAccountRow | undefined {
  const finding = rec.findingId !== null ? findings.find((f) => f.id === rec.findingId) : undefined;
  const candidateAccountId = finding?.evidence.accountIds?.[0] ?? null;
  if (candidateAccountId !== null) {
    const byId = accounts.find((a) => a.id === candidateAccountId);
    if (byId) return byId;
  }
  const candidateLender = finding?.evidence.lenders?.[0]?.trim().toLowerCase();
  if (candidateLender) {
    const byLender = accounts.find((a) => a.lenderName.trim().toLowerCase() === candidateLender);
    if (byLender) return byLender;
  }
  const titleLower = rec.title.toLowerCase();
  return accounts.find((a) => titleLower.includes(a.lenderName.trim().toLowerCase()));
}

const PRIORITY_GROUPS: Array<{ key: string; label: string; subtitle: string }> = [
  {
    key: 'high',
    label: 'High priority',
    subtitle: 'Items with the clearest potential effect on reported credit health.',
  },
  {
    key: 'medium',
    label: 'Medium priority',
    subtitle: 'Structured habits and follow-ups worth addressing over the next 30–60 days.',
  },
  {
    key: 'low',
    label: 'Low priority',
    subtitle: 'Monitoring and housekeeping checks to maintain accurate records.',
  },
];

export function ActionPlanPage({
  recommendations,
  findings = [],
  accounts = [],
  isDemo = false,
  onRefresh,
  onNavigate,
  onOpenDispute,
}: ActionPlanPageProps) {
  const { notify } = useToast();
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [completingRec, setCompletingRec] = useState<RecommendationRow | null>(null);
  const [evidenceText, setEvidenceText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [busy, setBusy] = useState(false);

  const visibleRecommendations = recommendations.filter(
    (r) => r.isCurrent || r.status !== 'not_started'
  );

  const filtered = visibleRecommendations.filter((r) =>
    filter === 'all' ? true : r.status === filter
  );

  const completedCount = visibleRecommendations.filter(
    (r) => r.status === 'completed'
  ).length;

  const openCount = visibleRecommendations.filter(
    (r) => r.status === 'not_started' || r.status === 'in_progress'
  ).length;

  const highOpenCount = visibleRecommendations.filter(
    (r) =>
      r.priority === 'high' &&
      (r.status === 'not_started' || r.status === 'in_progress')
  ).length;

  const updateStatus = async (
    id: number,
    payload: {
      status?: string;
      dueDate?: string | null;
      notes?: string | null;
      completionEvidence?: string | null;
    }
  ) => {
    setBusy(true);
    try {
      const res = await authFetch(`/api/recommendations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const j = await res.json();
        throw new Error(j.error || 'Update failed.');
      }
      notify('Action plan updated.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmComplete = async () => {
    if (!completingRec) return;
    await updateStatus(completingRec.id, {
      status: 'completed',
      completionEvidence: evidenceText.trim() || null,
      notes: noteText.trim() || null,
    });
    setCompletingRec(null);
    setEvidenceText('');
    setNoteText('');
  };

  const renderGroup = (key: string, label: string, subtitle: string) => {
    const items = filtered.filter((r) => r.priority.toLowerCase() === key);
    if (items.length === 0) return null;

    return (
      <section key={key} className="surface-panel px-6 pt-5 pb-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E3E7E4] pb-3.5">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#202925]">{label}</h2>
            <p className="mt-0.5 text-xs text-[#707B75]">{subtitle}</p>
          </div>
          <span className="font-mono text-xs text-[#707B75] tabular-nums">
            {items.length} item{items.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="divide-y divide-[#E3E7E4]">
          {items.map((rec) => {
            const expanded = expandedId === rec.id;
            const linkedAccount = matchAccountForRecommendation(rec, findings, accounts);
            return (
              <RecommendationItem
                key={rec.id}
                rec={rec}
                linkedAccount={linkedAccount}
                expanded={expanded}
                busy={busy}
                onToggleExpand={() => setExpandedId(expanded ? null : rec.id)}
                onStart={() => updateStatus(rec.id, { status: 'in_progress' })}
                onComplete={() => setCompletingRec(rec)}
                onReopen={() => updateStatus(rec.id, { status: 'not_started' })}
                onDismiss={() => updateStatus(rec.id, { status: 'dismissed' })}
                onUpdateDueDate={(val) => updateStatus(rec.id, { dueDate: val })}
                onOpenDispute={
                  onOpenDispute || onNavigate
                    ? () => {
                      if (onOpenDispute) {
                        onOpenDispute(
                          buildDisputePrefillFromRecommendation(rec, findings, accounts)
                        );
                      } else if (onNavigate) {
                        onNavigate('/disputes');
                      }
                    }
                    : undefined
                }
                onSetReminder={onNavigate ? () => onNavigate('/reminders') : undefined}
                onReviewReports={onNavigate ? () => onNavigate('/reports') : undefined}
              />
            );
          })}
        </div>
      </section>
    );
  };

  const otherItems = filtered.filter(
    (r) => !['high', 'medium', 'low'].includes(r.priority.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Action Plan"
        description="Prioritized, affordability-first steps linked directly to findings in your latest report."
        demoNotice={isDemo ? 'Generated from fictional demo data (Rahul Sharma).' : null}
        actions={
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F0F3F0] p-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'not_started', label: 'Not started' },
                { id: 'in_progress', label: 'In progress' },
                { id: 'completed', label: 'Completed' },
                { id: 'dismissed', label: 'Dismissed' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${filter === item.id
                    ? 'bg-white text-[#202925] shadow-xs'
                    : 'text-[#707B75] hover:text-[#202925]'
                  }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        }
      />

      {/* Compact Summary Strip */}
      {recommendations.length > 0 && (
        <section className="surface-panel p-5">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <FinancialMetric label="Total recommendations" value={visibleRecommendations.length} />
            <FinancialMetric label="Open actions" value={openCount} />
            <FinancialMetric
              label="High priority open"
              value={highOpenCount}
              tone={highOpenCount > 0 ? 'warning' : 'positive'}
            />
            <FinancialMetric
              label="Completed"
              value={completedCount}
              tone={completedCount > 0 ? 'positive' : 'neutral'}
            />
          </div>
        </section>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={<CheckSquare className="h-5 w-5" />}
          title="No recommendations match this filter"
          description="Try switching back to All to inspect your full credit improvement checklist."
          action={
            filter !== 'all' ? (
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="btn-secondary"
              >
                Show all recommendations
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          {PRIORITY_GROUPS.map((g) => renderGroup(g.key, g.label, g.subtitle))}

          {otherItems.length > 0 && (
            <section className="surface-panel px-6 pt-5 pb-1">
              <div className="border-b border-[#E3E7E4] pb-3.5">
                <h2 className="font-display text-sm font-semibold text-[#202925]">
                  Additional recommendations
                </h2>
              </div>
              <div className="divide-y divide-[#E3E7E4]">
                {otherItems.map((rec) => {
                  const expanded = expandedId === rec.id;
                  const linkedAccount = matchAccountForRecommendation(rec, findings, accounts);
                  return (
                    <RecommendationItem
                      key={rec.id}
                      rec={rec}
                      linkedAccount={linkedAccount}
                      expanded={expanded}
                      busy={busy}
                      onToggleExpand={() => setExpandedId(expanded ? null : rec.id)}
                      onStart={() => updateStatus(rec.id, { status: 'in_progress' })}
                      onComplete={() => setCompletingRec(rec)}
                      onReopen={() => updateStatus(rec.id, { status: 'not_started' })}
                      onDismiss={() => updateStatus(rec.id, { status: 'dismissed' })}
                      onUpdateDueDate={(val) => updateStatus(rec.id, { dueDate: val })}
                    />
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(completingRec)}
        title="Confirm action completed"
        description="Marking a task complete records your self-reported action. Bureau reports typically update only after lenders report their next billing cycle."
        confirmLabel="Mark complete"
        busy={busy}
        onConfirm={handleConfirmComplete}
        onCancel={() => {
          setCompletingRec(null);
          setEvidenceText('');
          setNoteText('');
        }}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[#707B75]">
              Optional evidence / reference (e.g. payment date or ticket ID)
            </label>
            <input
              type="text"
              value={evidenceText}
              onChange={(e) => setEvidenceText(e.target.value)}
              placeholder="Optional note"
              className="control-input mt-1"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#707B75]">Notes (optional)</label>
            <textarea
              rows={2}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              className="control-input mt-1"
            />
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}
