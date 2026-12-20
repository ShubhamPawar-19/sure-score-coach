import React, { useState } from 'react';
import { ChevronDown, ChevronUp, CheckCircle2 } from 'lucide-react';
import type {
  CreditAccountRow,
  CreditFindingRow,
  RecommendationRow,
} from '../../types/api.ts';
import {
  formatAccountType,
  formatINRClient,
  formatSourceFieldLabel,
  formatStatusLabel,
} from '../ui/format.tsx';
import { PriorityIndicator, StatusIndicator } from './primitives.tsx';

/* ─────────────────────────── Account Table ─────────────────────────── */

export function AccountTable({ accounts }: { accounts: CreditAccountRow[] }) {
  if (accounts.length === 0) {
    return (
      <p className="py-6 text-sm text-[#707B75]">No credit accounts were reported.</p>
    );
  }

  return (
    <>
      {/* Desktop high-density ledger table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-[#E3E7E4] text-xs font-medium text-[#707B75]">
              <th className="py-2.5 pr-4 font-medium">Account</th>
              <th className="px-3 py-2.5 font-medium">Type</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 text-right font-medium">Limit / Sanctioned</th>
              <th className="px-3 py-2.5 text-right font-medium">Outstanding</th>
              <th className="px-3 py-2.5 text-right font-medium">Overdue</th>
              <th className="px-3 py-2.5 text-right font-medium">Late</th>
              <th className="py-2.5 pl-3 text-right font-medium">Last Reported</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E3E7E4]">
            {accounts.map((acc) => {
              const hasClosureFlag = Boolean(acc.closedAt && acc.accountStatus === 'active');
              return (
                <tr key={acc.id} className="transition-colors hover:bg-[#F8F9F7]">
                  <td className="py-3 pr-4">
                    <p className="font-medium text-[#202925]">{acc.lenderName}</p>
                    {acc.accountRefMasked && (
                      <p className="font-mono text-[11px] text-[#929A95] tabular-nums">
                        {acc.accountRefMasked}
                      </p>
                    )}
                    {hasClosureFlag && (
                      <p className="mt-0.5 text-[11px] font-medium text-[#9A5B13]">
                        Closure date {acc.closedAt} present — verify status
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-3 text-[#707B75] whitespace-nowrap">
                    {formatAccountType(acc.accountType)}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <StatusIndicator status={acc.accountStatus} />
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[#707B75] whitespace-nowrap">
                    {formatINRClient(acc.creditLimit ?? acc.sanctionedAmount)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-medium tabular-nums text-[#202925] whitespace-nowrap">
                    {formatINRClient(acc.outstandingBalance)}
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap ${
                      (acc.overdueAmount ?? 0) > 0
                        ? 'font-semibold text-[#9E2A2B]'
                        : 'text-[#707B75]'
                    }`}
                  >
                    {formatINRClient(acc.overdueAmount)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[#707B75] whitespace-nowrap">
                    {acc.missedPaymentCount !== null ? acc.missedPaymentCount : '—'}
                  </td>
                  <td className="py-3 pl-3 text-right font-mono text-xs tabular-nums text-[#707B75] whitespace-nowrap">
                    {acc.lastReportedAt || 'Unknown'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked summary rows */}
      <div className="divide-y divide-[#E3E7E4] md:hidden">
        {accounts.map((acc) => {
          const hasClosureFlag = Boolean(acc.closedAt && acc.accountStatus === 'active');
          return (
            <div key={`m-${acc.id}`} className="py-4 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-[#202925] truncate">{acc.lenderName}</p>
                  <p className="text-xs text-[#707B75]">
                    {formatAccountType(acc.accountType)}
                    {acc.lastReportedAt ? ` · Reported ${acc.lastReportedAt}` : ''}
                  </p>
                </div>
                <StatusIndicator status={acc.accountStatus} />
              </div>
              {hasClosureFlag && (
                <p className="text-[11px] font-medium text-[#9A5B13]">
                  Closure date {acc.closedAt} present — verify status
                </p>
              )}
              <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                <div>
                  <p className="text-[#929A95]">Limit</p>
                  <p className="mt-0.5 font-mono text-[#707B75] tabular-nums">
                    {formatINRClient(acc.creditLimit ?? acc.sanctionedAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-[#929A95]">Balance</p>
                  <p className="mt-0.5 font-mono font-medium text-[#202925] tabular-nums">
                    {formatINRClient(acc.outstandingBalance)}
                  </p>
                </div>
                <div>
                  <p className="text-[#929A95]">Overdue</p>
                  <p
                    className={`mt-0.5 font-mono tabular-nums ${
                      (acc.overdueAmount ?? 0) > 0
                        ? 'font-semibold text-[#9E2A2B]'
                        : 'text-[#707B75]'
                    }`}
                  >
                    {formatINRClient(acc.overdueAmount)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ─────────────────────────── Payment History Grid ─────────────────────────── */

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatMonthShort(ym: string): string {
  const match = ym.match(/^(\d{4})-(\d{2})$/);
  if (!match) return ym;
  const monthIdx = Number(match[2]) - 1;
  return `${MONTH_NAMES[monthIdx] ?? match[2]} '${match[1].slice(2)}`;
}

function classifyPaymentCell(statusRaw: string, dpd: number | null): {
  toneClass: string;
  cellText: string;
  meaning: string;
} {
  const status = (statusRaw || '').trim().toUpperCase();
  if (!status && dpd === null) {
    return {
      toneClass: 'bg-[#F0F3F0] text-[#707B75] border-[#E3E7E4]',
      cellText: '—',
      meaning: 'No data reported',
    };
  }
  if (
    status === 'SUB' ||
    status === 'DBT' ||
    status === 'LSS' ||
    status === 'LOSS' ||
    status === 'WOFF' ||
    (dpd !== null && dpd > 60) ||
    (/^\d+$/.test(status) && Number(status) > 60)
  ) {
    return {
      toneClass: 'bg-[#FAEEEE] text-[#9E2A2B] border-[#E8C7C7]',
      cellText: dpd !== null ? `${dpd}` : status.slice(0, 3),
      meaning: dpd !== null ? `${dpd} days past due (overdue)` : `${status} (adverse status)`,
    };
  }
  if (
    status === 'SMA' ||
    (dpd !== null && dpd > 0) ||
    (/^\d+$/.test(status) && Number(status) > 0)
  ) {
    const val = dpd !== null ? dpd : Number(status);
    return {
      toneClass: 'bg-[#FBF4E8] text-[#9A5B13] border-[#EDD8B4]',
      cellText: `${val}`,
      meaning: `${val} days past due (late)`,
    };
  }
  if (status === '000' || status === 'STD' || dpd === 0) {
    return {
      toneClass: 'bg-[#EEF6F2] text-[#1D6B48] border-[#CCE0D6]',
      cellText: 'OK',
      meaning: 'On time (0 days past due)',
    };
  }
  return {
    toneClass: 'bg-[#F0F3F0] text-[#707B75] border-[#E3E7E4]',
    cellText: status.slice(0, 3),
    meaning: `Reported status: ${status}`,
  };
}

export function PaymentHistoryGrid({ accounts }: { accounts: CreditAccountRow[] }) {
  const [selectedAccountId, setSelectedAccountId] = useState<'all' | number>('all');

  const visibleAccounts =
    selectedAccountId === 'all'
      ? accounts
      : accounts.filter((a) => a.id === selectedAccountId);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Account selector */}
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F0F3F0] p-1 self-start">
          <button
            type="button"
            onClick={() => setSelectedAccountId('all')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
              selectedAccountId === 'all'
                ? 'bg-white text-[#202925] shadow-xs'
                : 'text-[#707B75] hover:text-[#202925]'
            }`}
          >
            All accounts
          </button>
          {accounts.map((acc) => (
            <button
              key={`sel-${acc.id}`}
              type="button"
              onClick={() => setSelectedAccountId(acc.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                selectedAccountId === acc.id
                  ? 'bg-white text-[#202925] shadow-xs'
                  : 'text-[#707B75] hover:text-[#202925]'
              }`}
            >
              {acc.lenderName}
            </button>
          ))}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#707B75] shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] border border-[#CCE0D6] bg-[#EEF6F2]" aria-hidden="true" />
            On time (STD/000)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] border border-[#EDD8B4] bg-[#FBF4E8]" aria-hidden="true" />
            Late (1–60 DPD)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] border border-[#E8C7C7] bg-[#FAEEEE]" aria-hidden="true" />
            Overdue (90+/Adverse)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] border border-[#E3E7E4] bg-[#F0F3F0]" aria-hidden="true" />
            Unknown
          </span>
        </div>
      </div>

      <div className="divide-y divide-[#E3E7E4] border-t border-[#E3E7E4]">
        {visibleAccounts.map((acc) => {
          const months = [...(acc.paymentHistory?.months ?? [])].sort((a, b) =>
            a.month.localeCompare(b.month)
          );
          return (
            <div key={`ph-${acc.id}`} className="py-4 space-y-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-[#202925]">
                    {acc.lenderName}
                    <span className="ml-1.5 font-normal text-xs text-[#707B75]">
                      {formatAccountType(acc.accountType)}
                    </span>
                  </p>
                  {acc.paymentHistory?.summaryNote && (
                    <p className="mt-0.5 text-xs text-[#707B75]">{acc.paymentHistory.summaryNote}</p>
                  )}
                </div>
                <span className="font-mono text-[11px] text-[#929A95] tabular-nums">
                  {months.length > 0
                    ? `${months.length} month${months.length === 1 ? '' : 's'}`
                    : 'No history'}
                </span>
              </div>

              {months.length === 0 ? (
                <p className="text-xs text-[#707B75]">
                  No monthly payment history reported for this account.
                </p>
              ) : (
                <div className="overflow-x-auto pb-1">
                  <div className="inline-flex items-stretch gap-1.5">
                    {months.map((m) => {
                      const cell = classifyPaymentCell(m.status, m.dpd);
                      return (
                        <div
                          key={`${acc.id}-${m.month}`}
                          title={`${m.month}: ${m.status || 'Unknown'} — ${cell.meaning}`}
                          aria-label={`${acc.lenderName} ${m.month}: ${cell.meaning}`}
                          className="flex w-12 shrink-0 flex-col items-center gap-1"
                        >
                          <span className="font-mono text-[10px] text-[#929A95] whitespace-nowrap tabular-nums">
                            {formatMonthShort(m.month)}
                          </span>
                          <div
                            className={`flex h-7 w-full items-center justify-center rounded-[5px] border font-mono text-[10px] font-medium tabular-nums ${cell.toneClass}`}
                          >
                            {cell.cellText}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─────────────────────────── Finding Row ─────────────────────────── */

export function FindingRow({
  finding,
  explanation,
  explaining,
  onExplain,
}: {
  finding: CreditFindingRow;
  explanation: CreditFindingRow['aiExplanation'];
  explaining: boolean;
  onExplain: () => void;
}) {
  return (
    <div className="py-5 space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 max-w-3xl">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#707B75]">
            <PriorityIndicator priority={finding.severity} />
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Confidence {Math.round(finding.confidence * 100)}%</span>
            <span aria-hidden="true">·</span>
            <span>Based on {finding.sourceFields.map(formatSourceFieldLabel).join(', ')}</span>
          </div>
          <h3 className="mt-1.5 font-display text-[15px] font-semibold text-[#202925]">
            {finding.title}
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-[#707B75]">{finding.description}</p>
          {finding.evidence.details && finding.evidence.details.length > 0 && (
            <ul className="mt-2.5 space-y-1 text-xs text-[#202925] bg-[#F8F9F7] rounded-md px-3.5 py-2.5">
              {finding.evidence.details.map((line) => (
                <li key={line} className="font-mono tabular-nums text-[11px] leading-relaxed">
                  {line}
                </li>
              ))}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={onExplain}
          disabled={explaining}
          className="btn-secondary !py-1.5 !px-3 !text-xs self-start"
        >
          {explaining
            ? 'Explaining...'
            : explanation
              ? 'Refresh explanation'
              : 'Explain simply'}
        </button>
      </div>

      {explanation && (
        <div className="rounded-lg bg-[#F0F3F0] p-4 space-y-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#707B75]">
            <span className="font-medium text-[#153B32]">
              {explanation.source === 'gemini'
                ? 'AI plain-language explanation'
                : 'Deterministic explanation'}
            </span>
            <span>Confidence: {explanation.confidence}</span>
          </div>
          <p className="font-medium text-[#202925]">{explanation.summary}</p>
          <p className="text-[#707B75] leading-relaxed">{explanation.whyItMatters}</p>
          <ul className="list-disc pl-5 text-xs text-[#202925] space-y-1">
            {explanation.recommendedActions.map((act: string) => (
              <li key={act}>{act}</li>
            ))}
          </ul>
          <p className="pt-1 text-[11px] text-[#707B75]">
            Limitations: {explanation.limitations.join(' ')}
          </p>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────── Recommendation Item ─────────────────────────── */

export function RecommendationItem({
  rec,
  linkedAccount,
  expanded,
  busy,
  onToggleExpand,
  onStart,
  onComplete,
  onReopen,
  onDismiss,
  onUpdateDueDate,
  onOpenDispute,
  onSetReminder,
  onReviewReports,
}: {
  rec: RecommendationRow;
  linkedAccount?: CreditAccountRow;
  expanded: boolean;
  busy: boolean;
  onToggleExpand: () => void;
  onStart: () => void;
  onComplete: () => void;
  onReopen: () => void;
  onDismiss: () => void;
  onUpdateDueDate: (val: string | null) => void;
  onOpenDispute?: () => void;
  onSetReminder?: () => void;
  onReviewReports?: () => void;
}) {
  const showUtilBreakdown =
    rec.category === 'utilization' &&
    linkedAccount &&
    linkedAccount.creditLimit !== null &&
    linkedAccount.creditLimit > 0 &&
    linkedAccount.outstandingBalance !== null;

  const utilPct = showUtilBreakdown
    ? Math.round((linkedAccount.outstandingBalance! / linkedAccount.creditLimit!) * 1000) / 10
    : null;
  const benchmark30 = showUtilBreakdown ? Math.floor(linkedAccount.creditLimit! * 0.3) : null;
  const suggestedGap =
    showUtilBreakdown && benchmark30 !== null
      ? Math.max(0, linkedAccount.outstandingBalance! - benchmark30)
      : null;

  return (
    <div className="py-5 space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#707B75]">
            <PriorityIndicator priority={rec.priority} />
            <span aria-hidden="true">·</span>
            <span className="capitalize">{rec.category.replace('_', ' ')}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{rec.difficulty}</span>
            <span aria-hidden="true">·</span>
            <StatusIndicator status={rec.status} />
          </div>

          <h3 className="font-display text-base font-semibold text-[#202925]">{rec.title}</h3>
          <p className="max-w-[70ch] text-sm leading-relaxed text-[#707B75]">{rec.description}</p>

          {showUtilBreakdown && utilPct !== null && suggestedGap !== null && benchmark30 !== null && (
            <div className="mt-3 rounded-lg bg-[#F8F9F7] border border-[#E3E7E4] p-3.5 space-y-2 max-w-2xl">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs">
                <div>
                  <p className="text-[#929A95]">Outstanding</p>
                  <p className="mt-0.5 font-mono font-semibold text-[#202925] tabular-nums">
                    {formatINRClient(linkedAccount.outstandingBalance)}
                  </p>
                </div>
                <div>
                  <p className="text-[#929A95]">Credit limit</p>
                  <p className="mt-0.5 font-mono font-medium text-[#202925] tabular-nums">
                    {formatINRClient(linkedAccount.creditLimit)}
                  </p>
                </div>
                <div>
                  <p className="text-[#929A95]">Utilization</p>
                  <p
                    className={`mt-0.5 font-mono font-semibold tabular-nums ${
                      utilPct > 75
                        ? 'text-[#9E2A2B]'
                        : utilPct > 30
                          ? 'text-[#9A5B13]'
                          : 'text-[#1D6B48]'
                    }`}
                  >
                    {utilPct}%
                  </p>
                </div>
                <div>
                  <p className="text-[#929A95]">To ~30% benchmark</p>
                  <p className="mt-0.5 font-mono font-semibold text-[#153B32] tabular-nums">
                    {formatINRClient(suggestedGap)}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-[#707B75]">
                Informational target (30% = {formatINRClient(benchmark30)}) — not a mandatory payment or guaranteed score-improvement amount.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenDispute && rec.category === 'report_accuracy' && rec.status !== 'completed' && (
            <button
              type="button"
              onClick={onOpenDispute}
              className="btn-secondary !py-1.5 !px-3 !text-xs !text-[#153B32]"
            >
              Open dispute
            </button>
          )}
          {onSetReminder && rec.category === 'payment_history' && rec.status !== 'completed' && (
            <button
              type="button"
              onClick={onSetReminder}
              className="btn-secondary !py-1.5 !px-3 !text-xs !text-[#153B32]"
            >
              Set reminder
            </button>
          )}
          {onReviewReports && rec.category === 'data_quality' && rec.status !== 'completed' && (
            <button
              type="button"
              onClick={onReviewReports}
              className="btn-secondary !py-1.5 !px-3 !text-xs !text-[#153B32]"
            >
              Review reports
            </button>
          )}
          {rec.status === 'not_started' && (
            <button
              type="button"
              disabled={busy}
              onClick={onStart}
              className="btn-secondary !py-1.5 !px-3 !text-xs"
            >
              Start action
            </button>
          )}
          {rec.status !== 'completed' && rec.status !== 'dismissed' && (
            <button
              type="button"
              disabled={busy}
              onClick={onComplete}
              className="btn-primary !py-1.5 !px-3 !text-xs"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Mark complete
            </button>
          )}
          {(rec.status === 'completed' || rec.status === 'dismissed') && (
            <button
              type="button"
              disabled={busy}
              onClick={onReopen}
              className="btn-secondary !py-1.5 !px-3 !text-xs"
            >
              Reopen
            </button>
          )}
          <button
            type="button"
            onClick={onToggleExpand}
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#707B75] hover:bg-[#F0F3F0] hover:text-[#202925] whitespace-nowrap transition-colors"
          >
            {expanded ? 'Hide details' : 'View details'}
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 gap-6 rounded-lg bg-[#F8F9F7] border border-[#E3E7E4] p-5 lg:grid-cols-12 text-sm">
          <div className="space-y-4 lg:col-span-7">
            <div>
              <p className="text-xs font-semibold text-[#202925]">Why this matters</p>
              <p className="mt-1 text-sm leading-relaxed text-[#707B75]">{rec.whyItMatters}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#202925]">Recommended steps</p>
              <ol className="mt-1.5 list-decimal space-y-1.5 pl-5 text-sm text-[#202925]">
                {rec.actionSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#202925]">Limitations and safeguards</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-[#707B75]">
                {rec.limitations.map((lim) => (
                  <li key={lim}>{lim}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div>
              <p className="text-xs font-semibold text-[#202925]">Expected outcome</p>
              <p className="mt-1 text-xs leading-relaxed text-[#707B75]">{rec.expectedOutcome}</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold text-[#202925]">Estimated effort</p>
                <p className="mt-1 text-xs text-[#707B75]">{rec.estimatedEffort}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#202925]">Completion criteria</p>
                <p className="mt-1 text-xs text-[#707B75]">{rec.completionCriteria}</p>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#202925]">Target due date</label>
              <input
                type="date"
                value={rec.dueDate ?? ''}
                onChange={(e) => onUpdateDueDate(e.target.value || null)}
                className="control-input mt-1.5 !text-xs font-mono tabular-nums"
              />
            </div>
            {rec.completionEvidence && (
              <div>
                <p className="text-xs font-semibold text-[#202925]">Recorded evidence</p>
                <p className="mt-1 text-xs text-[#707B75]">{rec.completionEvidence}</p>
              </div>
            )}
            {rec.status !== 'dismissed' && rec.status !== 'completed' && (
              <button
                type="button"
                onClick={onDismiss}
                className="text-xs text-[#707B75] hover:text-[#9E2A2B] underline underline-offset-2"
              >
                Dismiss recommendation
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────── Dispute Timeline ─────────────────────────── */

export function DisputeTimeline({
  createdAt,
  updatedAt,
  status,
  attachmentCount,
}: {
  createdAt: string;
  updatedAt: string;
  status: string;
  attachmentCount: number;
}) {
  const events = [
    {
      label: 'Dispute draft created',
      detail: 'Structured summary prepared for lender or bureau submission.',
      date: createdAt.slice(0, 10),
    },
    ...(attachmentCount > 0
      ? [
          {
            label: `${attachmentCount} supporting file${attachmentCount === 1 ? '' : 's'} attached`,
            detail: 'Stored privately with owner-only access.',
            date: updatedAt.slice(0, 10),
          },
        ]
      : []),
    {
      label: `Current status: ${formatStatusLabel(status)}`,
      detail:
        status === 'resolved'
          ? 'Verify the updated entry on your next bureau report.'
          : status === 'submitted_externally'
            ? 'Track follow-up timelines directly with the lender or bureau portal.'
            : 'Review your supporting documents before filing externally.',
      date: updatedAt.slice(0, 10),
    },
  ];

  return (
    <ol className="space-y-4">
      {events.map((ev, idx) => (
        <li key={`${ev.label}-${idx}`} className="flex gap-3">
          <div className="flex flex-col items-center pt-1">
            <span className="h-2 w-2 rounded-full bg-[#153B32]" aria-hidden="true" />
            {idx < events.length - 1 && (
              <span className="mt-1 w-px flex-1 bg-[#E3E7E4]" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1 pb-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs font-medium text-[#202925]">{ev.label}</p>
              <span className="font-mono text-[11px] text-[#929A95] tabular-nums shrink-0">
                {ev.date}
              </span>
            </div>
            <p className="mt-0.5 text-xs leading-relaxed text-[#707B75]">{ev.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
