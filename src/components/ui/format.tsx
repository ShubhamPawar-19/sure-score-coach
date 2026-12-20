import React from 'react';
import type { CreditAccountRow, CreditFindingRow, DisputePrefill, RecommendationRow } from '../../types/api.ts';

export function formatINRClient(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Unknown';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatAccountType(type: string): string {
  const map: Record<string, string> = {
    credit_card: 'Credit Card',
    personal_loan: 'Personal Loan',
    home_loan: 'Home Loan',
    auto_loan: 'Auto Loan',
    education_loan: 'Education Loan',
    consumer_loan: 'Consumer Loan',
    overdraft: 'Overdraft',
    other: 'Credit Facility',
  };
  return map[type] ?? type.replace(/_/g, ' ');
}

export function formatStatusLabel(status: string): string {
  return status
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function severityTextClass(severity: string): string {
  if (severity === 'high') return 'text-[#9E2A2B]';
  if (severity === 'medium') return 'text-[#9A5B13]';
  if (severity === 'low') return 'text-[#1D6B48]';
  return 'text-[#707B75]';
}

export function formatSourceFieldLabel(field: string): string {
  const map: Record<string, string> = {
    creditLimit: 'Credit limit',
    sanctionedAmount: 'Sanctioned amount',
    outstandingBalance: 'Outstanding balance',
    overdueAmount: 'Overdue amount',
    accountType: 'Account type',
    accountStatus: 'Account status',
    lenderName: 'Lender name',
    openedAt: 'Opening date',
    closedAt: 'Closure date',
    paymentHistory: 'Payment history',
    missedPaymentCount: 'Late payment count',
    maxDpd: 'Peak days past due (DPD)',
    extractionConfidence: 'PDF extraction confidence',
    'enquiries.enquiryDate': 'Enquiry date',
    'enquiries.lenderName': 'Enquiry lender',
    'enquiries.enquiryType': 'Enquiry type',
  };
  return map[field] ?? field.replace(/([A-Z])/g, ' $1').replace(/[_.]/g, ' ').trim();
}

export function formatReportSourceLabel(uploadMethod: string, isDemo: boolean): string {
  if (isDemo) return 'Demo dataset (fictional)';
  if (uploadMethod === 'pdf') return 'PDF report (user-confirmed)';
  if (uploadMethod === 'manual') return 'Manual entry (self-reported)';
  return formatStatusLabel(uploadMethod);
}

export function suggestDisputeType(findingType?: string | null): string {
  switch (findingType) {
    case 'potential_duplicate_account':
      return 'duplicate_account';
    case 'closure_status_verification':
    case 'settled_account':
    case 'written_off_account':
      return 'incorrect_status';
    case 'inconsistent_closed_balance':
    case 'balance_exceeds_sanctioned':
      return 'incorrect_balance';
    case 'active_overdue_amount':
      return 'incorrect_overdue';
    case 'historical_missed_payment':
      return 'incorrect_payment_history';
    default:
      return 'other';
  }
}

export function buildDisputePrefillFromRecommendation(
  rec: RecommendationRow,
  findings: CreditFindingRow[],
  accounts: CreditAccountRow[]
): DisputePrefill {
  const finding = rec.findingId !== null ? findings.find((f) => f.id === rec.findingId) : undefined;
  const candidateLender = finding?.evidence.lenders?.[0]?.trim() ?? '';
  const candidateAccountId = finding?.evidence.accountIds?.[0] ?? null;

  let matchedAccount =
    candidateAccountId !== null
      ? accounts.find((a) => a.id === candidateAccountId)
      : undefined;

  if (!matchedAccount && candidateLender) {
    const lower = candidateLender.toLowerCase();
    matchedAccount = accounts.find((a) => a.lenderName.trim().toLowerCase() === lower);
  }

  if (!matchedAccount) {
    const lowerTitle = rec.title.toLowerCase();
    matchedAccount = accounts.find((a) => lowerTitle.includes(a.lenderName.trim().toLowerCase()));
  }

  const lenderName = matchedAccount?.lenderName ?? candidateLender;
  const disputeType = suggestDisputeType(finding?.findingType);

  const summarySource = finding?.description ?? rec.description;
  const description = lenderName
    ? `Please review the reported entry for ${lenderName}: ${summarySource}`
    : summarySource;

  return {
    accountId: matchedAccount?.id ?? null,
    lenderName,
    disputeType,
    description: description.slice(0, 500),
  };
}

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-[#E9ECE9] ${className}`} aria-hidden="true" />;
}
