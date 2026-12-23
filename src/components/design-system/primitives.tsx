import React from 'react';
import { formatStatusLabel } from '../ui/format.tsx';

export interface PageHeaderProps {
  title: string;
  description?: string;
  meta?: React.ReactNode;
  demoNotice?: string | null;
  actions?: React.ReactNode;
}

export function PageHeader({
  title,
  description,
  meta,
  demoNotice,
  actions,
}: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-4 border-b border-[#E3E7E4] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight text-[#202925]">
            {title}
          </h1>
          {meta && <span className="text-xs text-[#707B75]">{meta}</span>}
        </div>
        {description && (
          <p className="mt-1.5 max-w-[68ch] text-sm leading-relaxed text-[#707B75]">
            {description}
          </p>
        )}
        {demoNotice && (
          <p className="mt-1.5 text-xs font-medium text-[#9A5B13]">{demoNotice}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </header>
  );
}

export function PriorityIndicator({ priority }: { priority: string }) {
  const key = priority.toLowerCase();
  const colorClass =
    key === 'high'
      ? 'text-[#9E2A2B]'
      : key === 'medium'
        ? 'text-[#9A5B13]'
        : key === 'low'
          ? 'text-[#1D6B48]'
          : 'text-[#707B75]';
  const label =
    key === 'high'
      ? 'High priority'
      : key === 'medium'
        ? 'Medium priority'
        : key === 'low'
          ? 'Low priority'
          : formatStatusLabel(priority);

  return <span className={`text-xs font-medium ${colorClass}`}>{label}</span>;
}

export function StatusIndicator({ status }: { status: string }) {
  const key = status.toLowerCase();
  let tone = 'text-[#202925]';
  if (
    key === 'completed' ||
    key === 'confirmed' ||
    key === 'resolved' ||
    key === 'active'
  ) {
    tone = 'text-[#1D6B48]';
  } else if (
    key === 'review_required' ||
    key === 'needs_additional_info' ||
    key === 'under_review' ||
    key === 'in_progress' ||
    key === 'settled'
  ) {
    tone = 'text-[#9A5B13]';
  } else if (
    key === 'failed' ||
    key === 'rejected' ||
    key === 'written_off' ||
    key === 'suit_filed'
  ) {
    tone = 'text-[#9E2A2B]';
  } else if (key === 'closed' || key === 'dismissed' || key === 'not_started') {
    tone = 'text-[#707B75]';
  } else if (key === 'ready_to_submit' || key === 'submitted_externally') {
    tone = 'text-[#2B5B84]';
  }

  return (
    <span className={`text-xs font-medium ${tone}`}>
      {formatStatusLabel(status)}
    </span>
  );
}

export function FinancialMetric({
  label,
  value,
  note,
  tone = 'neutral',
}: {
  label: string;
  value: string | number;
  note?: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
}) {
  const valueClass =
    tone === 'positive'
      ? 'text-[#1D6B48]'
      : tone === 'warning'
        ? 'text-[#9A5B13]'
        : tone === 'danger'
          ? 'text-[#9E2A2B]'
          : 'text-[#202925]';

  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-[#707B75]">{label}</p>
      <p className={`mt-1.5 font-mono text-[22px] font-semibold leading-none tracking-tight tabular-nums ${valueClass}`}>
        {value}
      </p>
      {note && <p className="mt-1.5 text-xs leading-snug text-[#707B75]">{note}</p>}
    </div>
  );
}

function classifyScoreBand(score: number | null): { label: string; tone: string } {
  if (score === null) return { label: 'Score unavailable', tone: 'text-[#707B75]' };
  if (score >= 750) return { label: 'Strong range', tone: 'text-[#1D6B48]' };
  if (score >= 700) return { label: 'Healthy range', tone: 'text-[#1D6B48]' };
  if (score >= 650) return { label: 'Fair range', tone: 'text-[#9A5B13]' };
  if (score >= 550) return { label: 'Needs attention', tone: 'text-[#9A5B13]' };
  return { label: 'Low range', tone: 'text-[#9E2A2B]' };
}

export function ScoreDisplay({
  score,
  bureau,
  scoreRange,
  reportDate,
  sourceLabel,
  delta,
}: {
  score: number | null;
  bureau: string;
  scoreRange: string;
  reportDate: string | null;
  sourceLabel: string;
  delta?: number | null;
}) {
  const band = classifyScoreBand(score);
  const clamped = score !== null ? Math.min(900, Math.max(300, score)) : null;
  const percent = clamped !== null ? ((clamped - 300) / 600) * 100 : null;

  return (
    <div className="flex flex-col justify-between gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#707B75]">
          <span className="font-medium text-[#202925]">{bureau}</span>
          <span aria-hidden="true">·</span>
          <span>Range {scoreRange}</span>
          <span aria-hidden="true">·</span>
          <span>{sourceLabel}</span>
        </div>

        <div className="mt-3 flex items-baseline gap-3">
          <span className="font-mono text-[44px] font-semibold leading-none tracking-tight text-[#153B32] tabular-nums">
            {score ?? '—'}
          </span>
          {delta !== null && delta !== undefined && (
            <span
              className={`font-mono text-sm font-medium tabular-nums ${
                delta > 0
                  ? 'text-[#1D6B48]'
                  : delta < 0
                    ? 'text-[#9E2A2B]'
                    : 'text-[#707B75]'
              }`}
            >
              {delta > 0 ? `+${delta}` : delta} pts vs prior
            </span>
          )}
        </div>

        <p className={`mt-2 text-xs font-medium ${band.tone}`}>
          {band.label}
          <span className="font-normal text-[#707B75]"> · Reported {reportDate ?? 'Date unavailable'}</span>
        </p>
      </div>

      {/* Restrained linear score scale (300–900) instead of a decorative gauge */}
      <div className="space-y-1.5">
        <div className="relative h-2 w-full rounded-full bg-[#F0F3F0] overflow-visible">
          <div
            className="absolute inset-y-0 left-0 rounded-l-full bg-[#E8C7C7]/70"
            style={{ width: '41.6%' }}
            aria-hidden="true"
          />
          <div
            className="absolute inset-y-0 bg-[#EDD8B4]/80"
            style={{ left: '41.6%', width: '25%' }}
            aria-hidden="true"
          />
          <div
            className="absolute inset-y-0 right-0 rounded-r-full bg-[#CCE0D6]/90"
            style={{ left: '66.6%' }}
            aria-hidden="true"
          />
          {percent !== null && (
            <div
              className="absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded-sm bg-[#153B32]"
              style={{ left: `${percent}%` }}
              aria-label={`Score position ${score} on 300 to 900 scale`}
            />
          )}
        </div>
        <div className="flex justify-between font-mono text-[10px] text-[#929A95] tabular-nums">
          <span>300</span>
          <span>550</span>
          <span>700</span>
          <span>900</span>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-[#707B75]">
        Informational band only. Bureaus use confidential scoring formulas; Sure Score Coach does not guarantee point gains.
      </p>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-[10px] border border-dashed border-[#CFD5D1] bg-[#FFFFFF] px-6 py-10 text-center">
      {icon && (
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-[#F0F3F0] text-[#707B75]">
          {icon}
        </div>
      )}
      <h2 className="font-display text-base font-semibold text-[#202925]">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#707B75]">
        {description}
      </p>
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2.5">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-lg bg-[#E9ECE9] ${className}`}
      aria-hidden="true"
    />
  );
}
