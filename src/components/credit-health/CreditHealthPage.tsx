import React, { useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { FileText } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type { AppRoute, CreditFindingRow, DashboardPayload } from '../../types/api.ts';
import { formatINRClient, formatReportSourceLabel } from '../ui/format.tsx';
import { useToast } from '../ui/Toast.tsx';
import {
  EmptyState,
  FinancialMetric,
  LoadingSkeleton,
  PageHeader,
  ScoreDisplay,
} from '../design-system/primitives.tsx';
import { AccountTable, FindingRow, PaymentHistoryGrid } from '../design-system/DataViews.tsx';

interface CreditHealthPageProps {
  data: DashboardPayload | null;
  loading: boolean;
  onNavigate: (r: AppRoute) => void;
  onRefresh: () => void;
}

export function CreditHealthPage({ data, loading, onNavigate, onRefresh }: CreditHealthPageProps) {
  const { notify } = useToast();
  const [explainingId, setExplainingId] = useState<number | null>(null);
  const [localExplanations, setLocalExplanations] = useState<
    Record<number, CreditFindingRow['aiExplanation']>
  >({});

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <LoadingSkeleton className="h-14 w-1/3" />
        <LoadingSkeleton className="h-56" />
        <LoadingSkeleton className="h-64" />
      </div>
    );
  }

  if (!data.hasReport || !data.analysis || !data.latestReport) {
    return (
      <div className="space-y-8">
        <PageHeader
          title="Credit Health"
          description="Detailed breakdown of utilization, payment history, accounts, enquiries, and findings."
        />
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title="No confirmed report analyzed yet"
          description="Upload and confirm a credit report, or activate demo mode from the Dashboard, to inspect your credit health breakdown."
          action={
            <button
              type="button"
              onClick={() => onNavigate('/reports')}
              className="btn-primary px-5 py-2.5"
            >
              Go to My Reports
            </button>
          }
        />
      </div>
    );
  }

  const { analysis, latestReport, findings, accounts = [], enquiries = [] } = data;

  const utilizationChartData = analysis.utilization.perAccount.map((acc) => ({
    name: acc.lenderName,
    utilization: acc.utilization ?? 0,
    balance: acc.outstandingBalance ?? 0,
    limit: acc.creditLimit ?? 0,
  }));

  const explainFinding = async (findingId: number) => {
    setExplainingId(findingId);
    try {
      const res = await authFetch(`/api/ai/explain/${findingId}`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not explain finding.');
      setLocalExplanations((prev) => ({ ...prev, [findingId]: json.explanation }));
      notify('Plain-language explanation generated.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Explanation failed.', 'error');
    } finally {
      setExplainingId(null);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Credit Health"
        meta={`Data completeness ${analysis.dataQualityScore}%`}
        description={`${latestReport.bureau} report dated ${latestReport.reportDate ?? 'Date unavailable'} · ${formatReportSourceLabel(latestReport.uploadMethod, latestReport.isDemo)}`}
        demoNotice={
          latestReport.isDemo ? 'Demo dataset · Fictional accounts for walkthrough purposes.' : null
        }
      />

      {/* Section A: Score Overview + Key Metrics */}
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

        <section className="surface-panel p-6 lg:col-span-7 flex flex-col justify-center">
          <div className="grid grid-cols-2 gap-x-6 gap-y-6">
            <FinancialMetric
              label="Total revolving balance"
              value={formatINRClient(analysis.utilization.totalRevolvingBalance)}
              note="Active credit cards & overdrafts"
            />
            <FinancialMetric
              label="Total revolving limit"
              value={formatINRClient(analysis.utilization.totalRevolvingLimit)}
              note="Installment loans excluded"
            />
            <FinancialMetric
              label="Overdue amount"
              value={formatINRClient(analysis.totalOverdueAmount)}
              note={`${analysis.overdueAccounts} currently overdue`}
              tone={analysis.overdueAccounts > 0 ? 'danger' : 'positive'}
            />
            <FinancialMetric
              label="Hard enquiries (90d)"
              value={analysis.recentEnquiries90d}
              note={`${analysis.totalEnquiries} total enquiries listed`}
            />
          </div>
        </section>
      </div>

      {/* Section B: Utilization Breakdown & Chart */}
      <section className="surface-panel p-6">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#202925]">
                Revolving credit utilization
              </h2>
              <p className="mt-2 font-mono text-4xl font-semibold tracking-tight text-[#153B32] tabular-nums">
                {analysis.utilization.aggregateUtilization !== null
                  ? `${analysis.utilization.aggregateUtilization}%`
                  : 'Unknown'}
              </p>
              <p className="mt-1 text-xs font-medium capitalize text-[#707B75]">
                {analysis.utilization.band} band
              </p>
            </div>
            <p className="text-xs leading-relaxed text-[#707B75]">
              Formula: active revolving balances divided by active revolving credit limits.
              Informational guidance bands: under 30% (lower), 30–50% (moderate), 50–75% (elevated),
              above 75% (high). These are product benchmarks, not official bureau thresholds.
            </p>
            <p className="text-[11px] text-[#397B62] font-medium">
              Dashed reference line indicates 30% benchmark.
            </p>
          </div>

          <div className="lg:col-span-8 h-60">
            {utilizationChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={utilizationChartData}
                  margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
                >
                  <CartesianGrid stroke="#E3E7E4" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: '#707B75', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, (dataMax: number) => Math.max(100, Math.ceil(dataMax / 10) * 10)]}
                    unit="%"
                    tick={{ fill: '#707B75', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown, _name, props) => {
                      const p = props?.payload as { balance?: number; limit?: number } | undefined;
                      const detail =
                        p && p.limit
                          ? `${val}% (${formatINRClient(p.balance)} / ${formatINRClient(p.limit)})`
                          : `${val}%`;
                      return [detail, 'Utilization'];
                    }}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E3E7E4',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#202925',
                    }}
                  />
                  <ReferenceLine y={30} stroke="#397B62" strokeDasharray="4 4" />
                  <Bar
                    dataKey="utilization"
                    fill="#153B32"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={52}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-[#E3E7E4] bg-[#F8F9F7] text-sm text-[#707B75]">
                No active revolving accounts with reported limits.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section C: Interactive Month-by-Month Payment History */}
      <section className="surface-panel p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[#202925]">
            Payment history timeline
          </h2>
          <p className="mt-0.5 text-xs text-[#707B75]">
            Reported monthly status per account (oldest to newest). DPD stands for days past due.
          </p>
        </div>
        <PaymentHistoryGrid accounts={accounts} />
      </section>

      {/* Section D: Reported Accounts Ledger */}
      <section className="surface-panel p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[#202925]">
            Reported accounts
          </h2>
          <p className="mt-0.5 text-xs text-[#707B75]">
            Missing limits or balances remain marked Unknown — never silently converted to zero.
          </p>
        </div>
        <AccountTable accounts={accounts} />
      </section>

      {/* Section E: Credit Enquiries */}
      <section className="surface-panel p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[#202925]">Credit enquiries</h2>
          <p className="mt-0.5 text-xs text-[#707B75]">
            {analysis.recentEnquiries90d} hard enquir{analysis.recentEnquiries90d === 1 ? 'y' : 'ies'}{' '}
            within 90 days of report date. Not every enquiry automatically reduces a score.
          </p>
        </div>
        {enquiries.length === 0 ? (
          <p className="text-sm text-[#707B75]">No enquiries listed in this report.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E3E7E4] text-xs font-medium text-[#707B75]">
                  <th className="py-2.5 pr-4 font-medium">Lender</th>
                  <th className="px-3 py-2.5 font-medium">Category</th>
                  <th className="px-3 py-2.5 font-medium">Type</th>
                  <th className="py-2.5 pl-3 text-right font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E7E4]">
                {enquiries.map((eq) => (
                  <tr key={eq.id} className="hover:bg-[#F8F9F7]">
                    <td className="py-3 pr-4 font-medium text-[#202925]">{eq.lenderName}</td>
                    <td className="px-3 py-3 text-[#707B75]">
                      {eq.accountCategory || 'Not specified'}
                    </td>
                    <td className="px-3 py-3 capitalize text-[#707B75]">{eq.enquiryType}</td>
                    <td className="py-3 pl-3 text-right font-mono text-xs tabular-nums text-[#707B75] whitespace-nowrap">
                      {eq.enquiryDate || 'Unknown'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section F: Deterministic Findings & On-Demand AI Explanations */}
      <section className="surface-panel p-6 space-y-2">
        <div className="border-b border-[#E3E7E4] pb-4">
          <h2 className="font-display text-base font-semibold text-[#202925]">
            Findings &amp; plain-language explanations
          </h2>
          <p className="mt-0.5 text-xs text-[#707B75]">
            Findings are computed deterministically by rule logic. Request an explanation to simplify any entry.
          </p>
        </div>

        <div className="divide-y divide-[#E3E7E4]">
          {findings.map((f) => (
            <FindingRow
              key={f.id}
              finding={f}
              explanation={localExplanations[f.id] ?? f.aiExplanation}
              explaining={explainingId === f.id}
              onExplain={() => explainFinding(f.id)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
