import React, { useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { ArrowRight, Upload, PlayCircle, Send, FileText } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type {
  AppRoute,
  DashboardPayload,
  DisputePrefill,
  UserProfileRecord,
} from '../../types/api.ts';
import {
  buildDisputePrefillFromRecommendation,
  formatINRClient,
  formatReportSourceLabel,
  severityTextClass,
} from '../ui/format.tsx';
import { useToast } from '../ui/Toast.tsx';
import {
  EmptyState,
  FinancialMetric,
  LoadingSkeleton,
  PageHeader,
  PriorityIndicator,
  ScoreDisplay,
} from '../design-system/primitives.tsx';

interface OverviewPageProps {
  data: DashboardPayload | null;
  loading: boolean;
  profile: UserProfileRecord | null;
  onNavigate: (r: AppRoute) => void;
  onOpenDispute?: (prefill: DisputePrefill) => void;
  onActivateDemo: () => void;
  activatingDemo: boolean;
}

export function OverviewPage({
  data,
  loading,
  profile,
  onNavigate,
  onOpenDispute,
  onActivateDemo,
  activatingDemo,
}: OverviewPageProps) {
  const { notify } = useToast();
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaResult, setQaResult] = useState<{
    answer: string;
    limitations: string[];
    source: string;
  } | null>(null);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (question.trim().length < 4) return;
    setAsking(true);
    try {
      const res = await authFetch('/api/ai/ask', {
        method: 'POST',
        body: JSON.stringify({ question: question.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not answer right now.');
      setQaResult(json);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Question failed.', 'error');
    } finally {
      setAsking(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <LoadingSkeleton className="h-16 w-2/3" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <LoadingSkeleton className="h-48 lg:col-span-5" />
          <LoadingSkeleton className="h-48 lg:col-span-7" />
        </div>
        <LoadingSkeleton className="h-32" />
        <LoadingSkeleton className="h-64" />
      </div>
    );
  }

  const firstName = profile?.firstName || 'there';

  if (!data.hasReport || !data.latestReport || !data.analysis) {
    return (
      <div className="space-y-8">
        <PageHeader
          title={`Good day, ${firstName}`}
          description="Understand your credit report and plan practical next steps."
        />

        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title="No credit report added yet"
          description="Sure Score Coach never displays fabricated live credit scores. Upload your credit report PDF, enter accounts manually, or load the labelled fictional Rahul Sharma demo report to explore every workflow."
          action={
            <>
              <button
                type="button"
                onClick={onActivateDemo}
                disabled={activatingDemo}
                className="btn-primary px-5 py-2.5"
              >
                <PlayCircle className="h-4 w-4" />
                {activatingDemo ? 'Loading demo...' : 'Explore sample demo report'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/reports')}
                className="btn-secondary px-5 py-2.5"
              >
                <Upload className="h-4 w-4" />
                Upload PDF or enter manually
              </button>
            </>
          }
        />
      </div>
    );
  }

  const { latestReport, analysis, actionStats, snapshots, recentActivity } = data;
  const openRecs = data.recommendations.filter(
  (r) =>
    (r.isCurrent || r.status !== 'not_started') &&
    r.status !== 'completed' &&
    r.status !== 'dismissed'
);
  const nextRec = openRecs[0] ?? null;
  const topFindings = analysis.findings.filter((f) => f.severity !== 'info').slice(0, 3);

  const scoreChartPoints = snapshots
    .filter((s) => typeof s.score === 'number')
    .map((s) => ({
      date: s.snapshotDate,
      score: s.score as number,
    }));
  const singleSnapshot = snapshots.length === 1 ? snapshots[0] : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title={`Good day, ${firstName}`}
        meta={`Updated ${latestReport.updatedAt.slice(0, 10)}`}
        description="Here is a clear summary of your latest credit report and the highest-value next step."
        demoNotice={
          latestReport.isDemo
            ? 'Sample demo report (Rahul Sharma — fictional accounts, not a real bureau record).'
            : null
        }
        actions={
          <button
            type="button"
            onClick={() => onNavigate('/reports')}
            className="btn-secondary"
          >
            <Upload className="h-3.5 w-3.5" />
            Add report
          </button>
        }
      />

      {/* Executive Summary Row: Linear Score + Compact Hairline Credit Health Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="surface-panel p-6 lg:col-span-5">
          <ScoreDisplay
            score={latestReport.score}
            bureau={latestReport.bureau}
            scoreRange={latestReport.scoreRange}
            reportDate={latestReport.reportDate}
            sourceLabel={formatReportSourceLabel(latestReport.uploadMethod, latestReport.isDemo)}
            delta={data.comparison?.scoreChange}
          />
        </section>

        <section className="surface-panel p-6 lg:col-span-7 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-[#E3E7E4] pb-3">
            <h2 className="font-display text-sm font-semibold text-[#202925]">
              Credit health summary
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/credit-health')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#153B32] hover:underline whitespace-nowrap"
            >
              Full breakdown
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-6">
            <FinancialMetric
              label="Revolving utilization"
              value={
                analysis.utilization.aggregateUtilization !== null
                  ? `${analysis.utilization.aggregateUtilization}%`
                  : 'Unknown'
              }
              note={`${analysis.utilization.band.charAt(0).toUpperCase()}${analysis.utilization.band.slice(1)} · ${formatINRClient(analysis.utilization.totalRevolvingBalance)} used`}
              tone={
                analysis.utilization.aggregateUtilization !== null &&
                analysis.utilization.aggregateUtilization > 75
                  ? 'danger'
                  : analysis.utilization.aggregateUtilization !== null &&
                      analysis.utilization.aggregateUtilization > 30
                    ? 'warning'
                    : 'positive'
              }
            />
            <FinancialMetric
              label="Active accounts"
              value={analysis.activeAccounts}
              note={`${analysis.closedAccounts} closed account${analysis.closedAccounts === 1 ? '' : 's'}`}
            />
            <FinancialMetric
              label="Overdue accounts"
              value={analysis.overdueAccounts}
              note={
                analysis.overdueAccounts === 0 && analysis.historicalLateAccounts > 0
                  ? `No current overdue · ${analysis.historicalLateAccounts} past late`
                  : analysis.totalOverdueAmount !== null
                    ? `${formatINRClient(analysis.totalOverdueAmount)} overdue`
                    : 'Overdue amount unknown'
              }
              tone={
                analysis.overdueAccounts > 0
                  ? 'danger'
                  : analysis.historicalLateAccounts > 0
                    ? 'warning'
                    : 'positive'
              }
            />
            <FinancialMetric
              label="Enquiries (90 days)"
              value={analysis.recentEnquiries90d}
              note={`${analysis.totalEnquiries} total in report`}
            />
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[#E3E7E4] pt-3.5 text-xs text-[#707B75]">
            <span>
              Data completeness:{' '}
              <span className="font-mono font-medium text-[#202925] tabular-nums">
                {analysis.dataQualityScore}%
              </span>
            </span>
            <span>
              Open actions:{' '}
              <span className="font-mono font-medium text-[#202925] tabular-nums">
                {openRecs.length}
              </span>{' '}
              ({actionStats.completionPercent}% complete)
            </span>
          </div>
        </section>
      </div>

      {/* Dominant Recommended Next Step */}
      {nextRec && (
        <section className="rounded-[10px] border border-[#CFD5D1] bg-[#F0F3F0] p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 max-w-3xl space-y-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#707B75]">
                <span className="font-semibold text-[#153B32]">Recommended next step</span>
                <span aria-hidden="true">·</span>
                <PriorityIndicator priority={nextRec.priority} />
                <span aria-hidden="true">·</span>
                <span className="capitalize">{nextRec.category.replace('_', ' ')}</span>
              </div>
              <h2 className="font-display text-lg font-semibold tracking-tight text-[#202925]">
                {nextRec.title}
              </h2>
              <p className="text-sm leading-relaxed text-[#707B75]">{nextRec.description}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {nextRec.category === 'report_accuracy' && (
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenDispute) {
                      onOpenDispute(
                        buildDisputePrefillFromRecommendation(
                          nextRec,
                          data.findings,
                          data.accounts ?? []
                        )
                      );
                    } else {
                      onNavigate('/disputes');
                    }
                  }}
                  className="btn-secondary"
                >
                  Open dispute
                </button>
              )}
              {nextRec.category === 'payment_history' && (
                <button
                  type="button"
                  onClick={() => onNavigate('/reminders')}
                  className="btn-secondary"
                >
                  Set reminder
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('/action-plan')}
                className="btn-primary"
              >
                View recommendation
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Key Findings — Hairline Editorial List (No Rainbow Card Grid) */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#202925]">
              What needs attention
            </h2>
            <p className="mt-0.5 text-xs text-[#707B75]">
              Top deterministic observations from your report fields.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/credit-health')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#153B32] hover:underline whitespace-nowrap shrink-0"
          >
            All findings
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>

        <div className="surface-panel divide-y divide-[#E3E7E4] px-6">
          {topFindings.length === 0 ? (
            <p className="py-6 text-sm text-[#707B75]">
              No high or medium risk findings were detected in the available report fields.
            </p>
          ) : (
            topFindings.map((f, idx) => (
              <div
                key={`${f.findingType}-${idx}`}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#707B75]">
                    <span className={`font-medium capitalize ${severityTextClass(f.severity)}`}>
                      {f.severity} severity
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      Confidence {Math.round(f.confidence * 100)}%
                    </span>
                    {f.evidence.value !== undefined && f.evidence.value !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-medium text-[#202925] tabular-nums">
                          {f.evidence.metric}: {String(f.evidence.value)}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[#202925]">{f.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#707B75]">{f.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/credit-health')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#153B32] hover:underline whitespace-nowrap shrink-0 self-start sm:mt-4"
                >
                  Inspect
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Score Progress & Action Plan Progress */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="surface-panel p-6 lg:col-span-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#202925]">
                {latestReport.isDemo ? 'Score progress (demo snapshots)' : 'Score progress'}
              </h2>
              <p className="mt-0.5 text-xs text-[#707B75]">
                {latestReport.isDemo
                  ? 'Fictional historical snapshots — not bureau-verified.'
                  : 'Confirmed report snapshots recorded over time.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/progress')}
              className="text-xs font-medium text-[#153B32] hover:underline whitespace-nowrap shrink-0"
            >
              View history
            </button>
          </div>

          <div className="mt-5 h-52 w-full">
            {scoreChartPoints.length >= 2 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={scoreChartPoints}
                  margin={{ top: 8, right: 32, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="scoreAreaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#153B32" stopOpacity={0.12} />
                      <stop offset="95%" stopColor="#153B32" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#E3E7E4" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="date"
                    padding={{ left: 10, right: 16 }}
                    tick={{ fill: '#707B75', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[300, 900]}
                    tick={{ fill: '#707B75', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [String(val), 'Reported score']}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E3E7E4',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#202925',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke="#153B32"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#scoreAreaFill)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : singleSnapshot ? (
              <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-[#CFD5D1] bg-[#F8F9F7] px-6 text-center">
                <p className="text-[11px] font-medium text-[#707B75]">
                  Baseline snapshot · {singleSnapshot.snapshotDate}
                </p>
                <p className="mt-2 font-mono text-3xl font-semibold text-[#153B32] tabular-nums">
                  {singleSnapshot.score ?? 'Score unavailable'}
                </p>
                {singleSnapshot.utilization !== null && (
                  <p className="mt-1 text-xs text-[#707B75] tabular-nums">
                    Utilization: {singleSnapshot.utilization}%
                  </p>
                )}
                <p className="mt-3 max-w-sm text-xs leading-relaxed text-[#707B75]">
                  Upload and confirm a second credit report later to plot your historical trend line.
                </p>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-[#E3E7E4] bg-[#F8F9F7] px-6 text-center">
                <p className="text-sm text-[#707B75]">
                  Upload another report later to plot your progress trend.
                </p>
              </div>
            )}
          </div>
        </section>

        <section className="surface-panel p-6 lg:col-span-5 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#202925]">
              Action plan progress
            </h2>
            <p className="mt-0.5 text-xs text-[#707B75]">
              User-reported steps. Re-verify outcomes in your next bureau report.
            </p>

            <div className="mt-6 flex items-baseline justify-between">
              <span className="font-mono text-3xl font-semibold text-[#153B32] tabular-nums">
                {actionStats.completionPercent}%
              </span>
              <span className="text-xs text-[#707B75] tabular-nums">
                {actionStats.completed} of {actionStats.total} completed
              </span>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#F0F3F0]">
              <div
                className="h-full bg-[#153B32] transition-all"
                style={{ width: `${actionStats.completionPercent}%` }}
              />
            </div>

            <div className="mt-6 grid grid-cols-3 gap-4 border-t border-[#E3E7E4] pt-4">
              <div>
                <p className="font-mono text-lg font-semibold text-[#202925] tabular-nums">
                  {actionStats.inProgress}
                </p>
                <p className="text-[11px] text-[#707B75]">In progress</p>
              </div>
              <div>
                <p className="font-mono text-lg font-semibold text-[#202925] tabular-nums">
                  {actionStats.notStarted}
                </p>
                <p className="text-[11px] text-[#707B75]">Not started</p>
              </div>
              <div>
                <p className="font-mono text-lg font-semibold text-[#9A5B13] tabular-nums">
                  {actionStats.overdue}
                </p>
                <p className="text-[11px] text-[#707B75]">Overdue</p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('/action-plan')}
            className="btn-secondary mt-6 w-full py-2.5"
          >
            Continue action plan
          </button>
        </section>
      </div>

      {/* Recent Activity Timeline & Grounded Q&A */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="surface-panel p-6 lg:col-span-6">
          <h2 className="font-display text-sm font-semibold text-[#202925]">Recent activity</h2>
          <div className="mt-3 divide-y divide-[#E3E7E4]">
            {recentActivity.length === 0 ? (
              <p className="py-5 text-sm text-[#707B75]">No activity recorded yet.</p>
            ) : (
              recentActivity.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#202925]">{item.title}</p>
                    <p className="mt-0.5 text-xs text-[#707B75]">{item.detail}</p>
                  </div>
                  <span className="font-mono text-[11px] text-[#929A95] tabular-nums shrink-0 pt-0.5">
                    {item.date}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="surface-panel p-6 lg:col-span-6">
          <h2 className="font-display text-sm font-semibold text-[#202925]">
            Ask about your credit report
          </h2>
          <p className="mt-0.5 text-xs text-[#707B75]">
            Educational answers grounded in your{' '}
            {latestReport.isDemo ? 'demo report summary' : 'confirmed report summary'}.
          </p>
          <form onSubmit={handleAsk} className="mt-4 flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. Why is my utilization considered elevated?"
              className="control-input min-w-0 flex-1"
            />
            <button
              type="submit"
              disabled={asking || question.trim().length < 4}
              aria-label="Ask credit education question"
              className="btn-primary shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              {asking ? 'Asking...' : 'Ask'}
            </button>
          </form>
          {qaResult && (
            <div className="mt-4 rounded-lg bg-[#F0F3F0] p-4 text-sm text-[#202925]">
              <p className="leading-relaxed">{qaResult.answer}</p>
              <p className="mt-2 text-[11px] text-[#707B75]">
                {qaResult.limitations.join(' ')} · Source:{' '}
                {qaResult.source === 'gemini' ? 'AI explanation' : 'Deterministic fallback'}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
