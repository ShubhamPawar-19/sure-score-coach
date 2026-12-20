import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import type { DashboardPayload } from '../../types/api.ts';
import { formatStatusLabel } from '../ui/format.tsx';
import {
  FinancialMetric,
  LoadingSkeleton,
  PageHeader,
} from '../design-system/primitives.tsx';

interface ProgressPageProps {
  data: DashboardPayload | null;
  loading: boolean;
}

export function ProgressPage({ data, loading }: ProgressPageProps) {
  if (loading || !data) {
    return (
      <div className="space-y-6">
        <LoadingSkeleton className="h-14 w-1/3" />
        <LoadingSkeleton className="h-40" />
        <LoadingSkeleton className="h-64" />
      </div>
    );
  }

  const { snapshots, comparison, recommendations, disputes, latestReport } = data;
  const completedRecs = recommendations.filter((r) => r.status === 'completed');

  const chartData = snapshots.map((s) => ({
    date: s.snapshotDate,
    score: s.score,
    utilization: s.utilization,
  }));
  const scorePoints = chartData.filter((d) => typeof d.score === 'number');
  const utilizationPoints = chartData.filter((d) => typeof d.utilization === 'number');
  const singleScorePoint = scorePoints.length === 1 ? scorePoints[0] : null;
  const singleUtilPoint = utilizationPoints.length === 1 ? utilizationPoints[0] : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Progress"
        description="Compare confirmed report snapshots separately from user-reported actions — without guessing causation."
        demoNotice={
          latestReport?.isDemo ? 'Showing sample demo history (Rahul Sharma fictional reports).' : null
        }
      />

      {comparison && (
        <section className="surface-panel p-6 space-y-5">
          <div className="border-b border-[#E3E7E4] pb-3">
            <h2 className="font-display text-sm font-semibold text-[#202925]">
              Latest snapshot comparison
            </h2>
            <p className="mt-0.5 font-mono text-xs text-[#707B75] tabular-nums">
              {comparison.previousReportDate} → {comparison.latestReportDate}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <FinancialMetric
              label="Score change"
              value={
                comparison.scoreChange !== null
                  ? `${comparison.scoreChange > 0 ? '+' : ''}${comparison.scoreChange} pts`
                  : '—'
              }
              tone={
                (comparison.scoreChange ?? 0) > 0
                  ? 'positive'
                  : (comparison.scoreChange ?? 0) < 0
                    ? 'danger'
                    : 'neutral'
              }
            />
            <FinancialMetric
              label="Utilization change"
              value={
                comparison.utilizationChange !== null
                  ? `${comparison.utilizationChange > 0 ? '+' : ''}${comparison.utilizationChange}%`
                  : '—'
              }
              tone={
                (comparison.utilizationChange ?? 0) < 0
                  ? 'positive'
                  : (comparison.utilizationChange ?? 0) > 0
                    ? 'warning'
                    : 'neutral'
              }
            />
            <FinancialMetric label="Overdue count delta" value={comparison.overdueAccountChange} />
            <FinancialMetric label="New enquiries" value={comparison.newEnquiriesCount} />
          </div>
          {comparison.observations.length > 0 && (
            <div className="space-y-1.5 border-t border-[#E3E7E4] pt-4 text-sm text-[#707B75]">
              {comparison.observations.map((obs) => (
                <p key={obs}>{obs}</p>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Dual Trend Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="surface-panel p-6">
          <h2 className="font-display text-sm font-semibold text-[#202925]">
            Reported credit score
          </h2>
          <p className="mt-0.5 text-xs text-[#707B75]">
            Bureau-reported figures per confirmed snapshot (300–900 scale).
          </p>
          <div className="mt-5 h-60">
            {scorePoints.length >= 2 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={scorePoints}
                  margin={{ top: 10, right: 32, left: -12, bottom: 0 }}
                >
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
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke="#153B32"
                    strokeWidth={2}
                    dot={{ r: 4, fill: '#153B32', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#102D27' }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : singleScorePoint ? (
              <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-[#CFD5D1] bg-[#F8F9F7] px-6 text-center">
                <p className="text-[11px] font-medium text-[#707B75]">
                  Baseline snapshot · {singleScorePoint.date}
                </p>
                <p className="mt-2 font-mono text-3xl font-semibold text-[#153B32] tabular-nums">
                  {singleScorePoint.score}
                </p>
                <p className="mt-3 max-w-xs text-xs leading-relaxed text-[#707B75]">
                  Only one confirmed report is stored so far. Add a second report later to plot your
                  score trend.
                </p>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-[#E3E7E4] bg-[#F8F9F7] px-6 text-center">
                <p className="text-sm text-[#707B75]">No score snapshots recorded yet.</p>
              </div>
            )}
          </div>
        </section>

        <section className="surface-panel p-6">
          <h2 className="font-display text-sm font-semibold text-[#202925]">
            Revolving utilization (%)
          </h2>
          <p className="mt-0.5 text-xs text-[#707B75]">
            Calculated from active revolving limits and balances. Dashed line marks 30% benchmark.
          </p>
          <div className="mt-5 h-60">
            {utilizationPoints.length >= 2 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={utilizationPoints}
                  margin={{ top: 10, right: 32, left: -12, bottom: 0 }}
                >
                  <CartesianGrid stroke="#E3E7E4" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="date"
                    padding={{ left: 10, right: 16 }}
                    tick={{ fill: '#707B75', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    unit="%"
                    tick={{ fill: '#707B75', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [`${val}%`, 'Utilization']}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E3E7E4',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#202925',
                    }}
                  />
                  <ReferenceLine y={30} stroke="#CFD5D1" strokeDasharray="4 4" />
                  <Line
                    type="monotone"
                    dataKey="utilization"
                    stroke="#397B62"
                    strokeWidth={2}
                    dot={{ r: 4, fill: '#397B62', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#153B32' }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : singleUtilPoint ? (
              <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-[#CFD5D1] bg-[#F8F9F7] px-6 text-center">
                <p className="text-[11px] font-medium text-[#707B75]">
                  Baseline snapshot · {singleUtilPoint.date}
                </p>
                <p className="mt-2 font-mono text-3xl font-semibold text-[#397B62] tabular-nums">
                  {singleUtilPoint.utilization}%
                </p>
                <p className="mt-3 max-w-xs text-xs leading-relaxed text-[#707B75]">
                  Only one confirmed report is stored so far. Add a second report later to track
                  utilization changes over time.
                </p>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-[#E3E7E4] bg-[#F8F9F7] px-6 text-center">
                <p className="text-sm text-[#707B75]">No utilization history yet.</p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Chronological Timeline distinguishing verified snapshots vs user-reported actions */}
      <section className="surface-panel p-6">
        <div className="border-b border-[#E3E7E4] pb-3.5">
          <h2 className="font-display text-base font-semibold text-[#202925]">
            Chronological timeline
          </h2>
          <p className="mt-0.5 text-xs text-[#707B75]">
            Report snapshots are clearly separated from self-reported actions and dispute drafts.
          </p>
        </div>

        <div className="divide-y divide-[#E3E7E4]">
          {snapshots.length === 0 && completedRecs.length === 0 && disputes.length === 0 && (
            <p className="py-6 text-sm text-[#707B75]">No timeline records yet.</p>
          )}
          {snapshots.map((s) => (
            <div
              key={`snap-${s.id}`}
              className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="text-xs font-medium text-[#153B32]">
                  {s.isDemo
                    ? 'Demo report snapshot (fictional)'
                    : 'Confirmed report snapshot'}
                </p>
                <p className="mt-0.5 text-sm font-medium text-[#202925] tabular-nums">
                  Score {s.score ?? 'Unknown'} · Utilization{' '}
                  {s.utilization !== null ? `${s.utilization}%` : 'Unknown'} · {s.activeAccounts}{' '}
                  active account{s.activeAccounts === 1 ? '' : 's'}
                </p>
              </div>
              <span className="font-mono text-xs text-[#929A95] tabular-nums shrink-0">
                {s.snapshotDate}
              </span>
            </div>
          ))}
          {completedRecs.map((rec) => (
            <div
              key={`rec-${rec.id}`}
              className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="text-xs font-medium text-[#2B5B84]">User-reported action</p>
                <p className="mt-0.5 text-sm font-medium text-[#202925]">{rec.title}</p>
              </div>
              <span className="font-mono text-xs text-[#929A95] tabular-nums shrink-0">
                {rec.completedAt ? rec.completedAt.slice(0, 10) : rec.updatedAt.slice(0, 10)}
              </span>
            </div>
          ))}
          {disputes.map((d) => (
            <div
              key={`disp-${d.id}`}
              className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="text-xs font-medium text-[#9A5B13]">Dispute record</p>
                <p className="mt-0.5 text-sm font-medium text-[#202925]">
                  {d.lenderName} — {formatStatusLabel(d.status)}
                </p>
              </div>
              <span className="font-mono text-xs text-[#929A95] tabular-nums shrink-0">
                {d.createdAt.slice(0, 10)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
