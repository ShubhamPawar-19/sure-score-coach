import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type {
  CreditAccountRow,
  CreditEnquiryRow,
  CreditReportRow,
} from '../../types/api.ts';
import { useToast } from '../ui/Toast.tsx';

interface ExtractionReviewPanelProps {
  reportId: number;
  onConfirmed: () => void;
  onClose: () => void;
}

interface EditablePaymentMonth {
  month: string;
  status: string;
  dpd: string;
}

interface EditableAccount {
  lenderName: string;
  accountType: string;
  accountStatus: string;
  openedAt: string;
  closedAt: string;
  lastReportedAt: string;
  creditLimit: string;
  sanctionedAmount: string;
  outstandingBalance: string;
  overdueAmount: string;
  emiAmount: string;
  missedPaymentCount: string;
  maxDpd: string;
  ownershipType: string;
  accountRefMasked: string;
  paymentMonths: EditablePaymentMonth[];
  summaryNote: string;
}

interface EditableEnquiry {
  lenderName: string;
  enquiryType: 'hard' | 'soft' | 'unknown';
  accountCategory: string;
  enquiryDate: string;
}

function numToInput(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

function inputToNullableInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed);
}

function emptyEditableAccount(): EditableAccount {
  return {
    lenderName: '',
    accountType: 'credit_card',
    accountStatus: 'unknown',
    openedAt: '',
    closedAt: '',
    lastReportedAt: '',
    creditLimit: '',
    sanctionedAmount: '',
    outstandingBalance: '',
    overdueAmount: '',
    emiAmount: '',
    missedPaymentCount: '',
    maxDpd: '',
    ownershipType: 'individual',
    accountRefMasked: '',
    paymentMonths: [],
    summaryNote: '',
  };
}

function mapAccountToEditable(a: CreditAccountRow): EditableAccount {
  return {
    lenderName: a.lenderName ?? '',
    accountType: a.accountType ?? 'other',
    accountStatus: a.accountStatus ?? 'unknown',
    openedAt: a.openedAt ?? '',
    closedAt: a.closedAt ?? '',
    lastReportedAt: a.lastReportedAt ?? '',
    creditLimit: numToInput(a.creditLimit),
    sanctionedAmount: numToInput(a.sanctionedAmount),
    outstandingBalance: numToInput(a.outstandingBalance),
    overdueAmount: numToInput(a.overdueAmount),
    emiAmount: numToInput(a.emiAmount),
    missedPaymentCount: numToInput(a.missedPaymentCount),
    maxDpd: numToInput(a.maxDpd),
    ownershipType: a.ownershipType ?? 'individual',
    accountRefMasked: a.accountRefMasked ?? '',
    paymentMonths: (a.paymentHistory?.months ?? []).map((m) => ({
      month: m.month,
      status: m.status,
      dpd: m.dpd === null || m.dpd === undefined ? '' : String(m.dpd),
    })),
    summaryNote: a.paymentHistory?.summaryNote ?? '',
  };
}

function mapEnquiryToEditable(e: CreditEnquiryRow): EditableEnquiry {
  const type =
    e.enquiryType === 'hard' || e.enquiryType === 'soft' ? e.enquiryType : 'unknown';
  return {
    lenderName: e.lenderName ?? '',
    enquiryType: type,
    accountCategory: e.accountCategory ?? '',
    enquiryDate: e.enquiryDate ?? '',
  };
}

const VALID_BUREAUS = new Set(['CIBIL', 'Experian', 'CRIF', 'Equifax']);

export function ExtractionReviewPanel({
  reportId,
  onConfirmed,
  onClose,
}: ExtractionReviewPanelProps) {
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [report, setReport] = useState<CreditReportRow | null>(null);

  const [bureau, setBureau] = useState<'CIBIL' | 'Experian' | 'CRIF' | 'Equifax' | 'Unknown'>(
    'CIBIL'
  );
  const [reportDate, setReportDate] = useState('');
  const [score, setScore] = useState('');
  const [accounts, setAccounts] = useState<EditableAccount[]>([]);
  const [enquiries, setEnquiries] = useState<EditableEnquiry[]>([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    authFetch(`/api/reports/${reportId}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Could not load extracted report.');
        return json;
      })
      .then((json) => {
        if (!active) return;
        const r: CreditReportRow = json.report;
        setReport(r);
        setBureau(
          VALID_BUREAUS.has(r.bureau)
            ? (r.bureau as 'CIBIL' | 'Experian' | 'CRIF' | 'Equifax')
            : 'Unknown'
        );
        setReportDate(r.reportDate ?? '');
        setScore(numToInput(r.score));
        const loadedAccounts: CreditAccountRow[] = json.accounts ?? [];
        setAccounts(
          loadedAccounts.length > 0
            ? loadedAccounts.map(mapAccountToEditable)
            : [emptyEditableAccount()]
        );
        const loadedEnquiries: CreditEnquiryRow[] = json.enquiries ?? [];
        setEnquiries(loadedEnquiries.map(mapEnquiryToEditable));
      })
      .catch((err) => {
        if (!active) return;
        notify(err instanceof Error ? err.message : 'Unable to load extraction review.', 'error');
        onClose();
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reportId, notify, onClose]);

  const updateAccount = (index: number, patch: Partial<EditableAccount>) => {
    setAccounts((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const updatePaymentMonth = (
    accIndex: number,
    monthIndex: number,
    patch: Partial<EditablePaymentMonth>
  ) => {
    setAccounts((prev) =>
      prev.map((acc, i) => {
        if (i !== accIndex) return acc;
        return {
          ...acc,
          paymentMonths: acc.paymentMonths.map((pm, j) =>
            j === monthIndex ? { ...pm, ...patch } : pm
          ),
        };
      })
    );
  };

  const addPaymentMonth = (accIndex: number) => {
    const defaultMonth = new Date().toISOString().slice(0, 7);
    setAccounts((prev) =>
      prev.map((acc, i) =>
        i === accIndex
          ? {
              ...acc,
              paymentMonths: [
                ...acc.paymentMonths,
                { month: defaultMonth, status: 'XXX', dpd: '' },
              ],
            }
          : acc
      )
    );
  };

  const removePaymentMonth = (accIndex: number, monthIndex: number) => {
    setAccounts((prev) =>
      prev.map((acc, i) =>
        i === accIndex
          ? {
              ...acc,
              paymentMonths: acc.paymentMonths.filter((_, j) => j !== monthIndex),
            }
          : acc
      )
    );
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    const validAccounts = accounts.filter((a) => a.lenderName.trim().length >= 2);
    if (validAccounts.length === 0) {
      notify('Include at least one account with a lender name before confirming.', 'error');
      return;
    }

    const scoreNum = inputToNullableInt(score);
    if (scoreNum !== null && (scoreNum < 300 || scoreNum > 900)) {
      notify('Credit score must be between 300 and 900, or left blank if unknown.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        bureau,
        reportDate: reportDate || null,
        score: scoreNum,
        accounts: validAccounts.map((a) => {
          const validMonths = a.paymentMonths
            .filter((m) => /^\d{4}-\d{2}$/.test(m.month.trim()) && m.status.trim().length > 0)
            .map((m) => ({
              month: m.month.trim(),
              status: m.status.trim().toUpperCase().slice(0, 16),
              dpd: inputToNullableInt(m.dpd),
            }));

          return {
            lenderName: a.lenderName.trim(),
            accountType: a.accountType,
            accountStatus: a.accountStatus,
            openedAt: a.openedAt.trim() || null,
            closedAt: a.closedAt.trim() || null,
            lastReportedAt: a.lastReportedAt.trim() || null,
            creditLimit: inputToNullableInt(a.creditLimit),
            sanctionedAmount: inputToNullableInt(a.sanctionedAmount),
            outstandingBalance: inputToNullableInt(a.outstandingBalance),
            overdueAmount: inputToNullableInt(a.overdueAmount),
            emiAmount: inputToNullableInt(a.emiAmount),
            missedPaymentCount: inputToNullableInt(a.missedPaymentCount),
            maxDpd: inputToNullableInt(a.maxDpd),
            ownershipType: a.ownershipType,
            accountRefMasked: a.accountRefMasked.trim() || null,
            paymentHistory:
              validMonths.length > 0 || a.summaryNote.trim()
                ? {
                    months: validMonths,
                    ...(a.summaryNote.trim() ? { summaryNote: a.summaryNote.trim() } : {}),
                  }
                : null,
          };
        }),
        enquiries: enquiries
          .filter((eq) => eq.lenderName.trim().length >= 2)
          .map((eq) => ({
            lenderName: eq.lenderName.trim(),
            enquiryType: eq.enquiryType,
            accountCategory: eq.accountCategory.trim() || null,
            enquiryDate: eq.enquiryDate.trim() || null,
          })),
      };

      const res = await authFetch(`/api/reports/${reportId}/confirm`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Could not confirm extracted report.');
      }
      notify('Report confirmed and deterministic credit analysis completed.', 'success');
      onConfirmed();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Confirmation failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="surface-panel p-8">
        <p className="text-sm text-[#707B75]">Loading extracted credit report for review...</p>
      </div>
    );
  }
const confidence = report?.extractionConfidence ?? null;
const isLowConfidence = confidence !== null && confidence < 0.7;
const confidenceUnavailable = confidence === null;
  const missingScore = score.trim() === '';
  const flaggedCount =
    (missingScore ? 1 : 0) +
    (bureau === 'Unknown' ? 1 : 0) +
    accounts.reduce((sum, a) => {
      let c = 0;
      if (a.accountStatus === 'unknown') c += 1;
      if (a.outstandingBalance.trim() === '') c += 1;
      if (a.accountType === 'credit_card' && a.creditLimit.trim() === '') c += 1;
      if (a.overdueAmount.trim() === '') c += 1;
      return sum + c;
    }, 0);

  return (
    <form onSubmit={handleConfirm} className="surface-panel p-6 sm:p-8 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-[#E3E7E4] pb-5">
        <div>
          <p className="text-xs font-medium text-[#9A5B13]">
            Pending confirmation · Final analysis runs only after you confirm
          </p>
          <h2 className="mt-1 font-display text-xl font-semibold text-[#202925]">
            Review extracted credit report
          </h2>
          <p className="mt-1 text-xs text-[#707B75]">
            {report?.originalFileName ? `Source file: ${report.originalFileName} · ` : ''}
            Extraction confidence:{' '}
            <span
              className={`font-mono tabular-nums ${
                isLowConfidence ? 'text-[#9A5B13] font-semibold' : 'text-[#202925]'
              }`}
            >
              {confidence === null ? 'Unknown' : `${Math.round(confidence * 100)}%`}
            </span>
            {flaggedCount > 0 && (
              <>
                {' · '}
                <span className="text-[#9A5B13] font-medium tabular-nums">
                  {flaggedCount} field{flaggedCount === 1 ? '' : 's'} missing or uncertain
                </span>
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close review panel"
          className="inline-flex items-center gap-1 text-xs font-medium text-[#707B75] hover:text-[#202925] self-start"
        >
          <X className="h-4 w-4" />
          Close
        </button>
      </div>

      {(isLowConfidence || confidenceUnavailable || (report?.dataQualityNotes ?? []).length > 0) && (
        <div className="rounded-lg border border-[#EDD8B4] bg-[#FBF4E8] p-4 space-y-1.5 text-xs text-[#9A5B13]">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Verify extracted values against your original statement</span>
          </div>
          <p className="text-[#202925]">
            Blank fields remain unknown — never silently converted to zero. Enter values only when
            verified on your statement.
          </p>
          {(report?.dataQualityNotes ?? []).map((note) => (
            <p key={note} className="text-[#9A5B13]">
              • {note}
            </p>
          ))}
        </div>
      )}

      {/* Report Metadata */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label className="block text-xs font-medium text-[#707B75]">
            Bureau{' '}
            {bureau === 'Unknown' && <span className="text-[#9A5B13]">· Missing / verify</span>}
          </label>
          <select
            value={bureau}
            onChange={(e) =>
              setBureau(e.target.value as 'CIBIL' | 'Experian' | 'CRIF' | 'Equifax' | 'Unknown')
            }
            className={`control-input mt-1 ${bureau === 'Unknown' ? '!border-[#9A5B13]' : ''}`}
          >
            <option value="CIBIL">CIBIL</option>
            <option value="Experian">Experian</option>
            <option value="CRIF">CRIF High Mark</option>
            <option value="Equifax">Equifax</option>
            <option value="Unknown">Unknown</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#707B75]">Report date</label>
          <input
            type="date"
            value={reportDate}
            onChange={(e) => setReportDate(e.target.value)}
            required
            className="control-input mt-1 font-mono tabular-nums"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#707B75]">
            Credit score{' '}
            {missingScore && <span className="text-[#9A5B13]">· Missing (blank if unknown)</span>}
          </label>
          <input
            type="number"
            min={300}
            max={900}
            placeholder="Leave blank if unknown"
            value={score}
            onChange={(e) => setScore(e.target.value)}
            className={`control-input mt-1 font-mono tabular-nums ${
              missingScore ? '!border-[#9A5B13]' : ''
            }`}
          />
        </div>
      </div>

      {/* Extracted Accounts */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-[#202925]">
            Extracted credit accounts ({accounts.length})
          </h3>
          <button
            type="button"
            onClick={() => setAccounts((prev) => [...prev, emptyEditableAccount()])}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#153B32] hover:underline"
          >
            <Plus className="h-3.5 w-3.5" />
            Add account
          </button>
        </div>

        {accounts.map((acc, idx) => {
          const statusUncertain = acc.accountStatus === 'unknown';
          const missingBalance = acc.outstandingBalance.trim() === '';
          const missingLimit = acc.accountType === 'credit_card' && acc.creditLimit.trim() === '';
          const missingOverdue = acc.overdueAmount.trim() === '';
          return (
            <div
              key={idx}
              className="rounded-lg border border-[#E3E7E4] bg-[#F8F9F7] p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#707B75]">
                  Account {idx + 1}
                  {(statusUncertain || missingBalance || missingLimit || missingOverdue) && (
                    <span className="text-[#9A5B13]"> · Needs review</span>
                  )}
                </span>
                {accounts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setAccounts((prev) => prev.filter((_, i) => i !== idx))}
                    className="inline-flex items-center gap-1 text-xs text-[#707B75] hover:text-[#9E2A2B]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#707B75]">Lender name</label>
                  <input
                    type="text"
                    required
                    value={acc.lenderName}
                    onChange={(e) => updateAccount(idx, { lenderName: e.target.value })}
                    placeholder="e.g. HDFC Bank"
                    className="control-input mt-1"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#707B75]">Account type</label>
                  <select
                    value={acc.accountType}
                    onChange={(e) => updateAccount(idx, { accountType: e.target.value })}
                    className="control-input mt-1"
                  >
                    <option value="credit_card">Credit Card</option>
                    <option value="personal_loan">Personal Loan</option>
                    <option value="home_loan">Home Loan</option>
                    <option value="auto_loan">Auto Loan</option>
                    <option value="education_loan">Education Loan</option>
                    <option value="consumer_loan">Consumer Loan</option>
                    <option value="overdraft">Overdraft</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#707B75]">
                    Status {statusUncertain && <span className="text-[#9A5B13]">· Uncertain</span>}
                  </label>
                  <select
                    value={acc.accountStatus}
                    onChange={(e) => updateAccount(idx, { accountStatus: e.target.value })}
                    className={`control-input mt-1 ${statusUncertain ? '!border-[#9A5B13]' : ''}`}
                  >
                    <option value="active">Active</option>
                    <option value="closed">Closed</option>
                    <option value="settled">Settled</option>
                    <option value="written_off">Written Off</option>
                    <option value="suit_filed">Suit Filed</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div>
                  <label className="block text-[11px] font-medium text-[#707B75]">
                    Credit limit (₹){' '}
                    {missingLimit && <span className="text-[#9A5B13]">· Missing</span>}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={acc.creditLimit}
                    onChange={(e) => updateAccount(idx, { creditLimit: e.target.value })}
                    placeholder="Unknown"
                    className={`control-input mt-1 font-mono tabular-nums ${
                      missingLimit ? '!border-[#9A5B13]' : ''
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#707B75]">
                    Current balance (₹){' '}
                    {missingBalance && <span className="text-[#9A5B13]">· Missing</span>}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={acc.outstandingBalance}
                    onChange={(e) => updateAccount(idx, { outstandingBalance: e.target.value })}
                    placeholder="Unknown"
                    className={`control-input mt-1 font-mono tabular-nums ${
                      missingBalance ? '!border-[#9A5B13]' : ''
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#707B75]">
                    Overdue amount (₹){' '}
                    {missingOverdue && <span className="text-[#9A5B13]">· Missing</span>}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={acc.overdueAmount}
                    onChange={(e) => updateAccount(idx, { overdueAmount: e.target.value })}
                    placeholder="Unknown"
                    className={`control-input mt-1 font-mono tabular-nums ${
                      missingOverdue ? '!border-[#9A5B13]' : ''
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#707B75]">
                    Sanctioned amount (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={acc.sanctionedAmount}
                    onChange={(e) => updateAccount(idx, { sanctionedAmount: e.target.value })}
                    placeholder="Unknown"
                    className="control-input mt-1 font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div>
                  <label className="block text-[11px] font-medium text-[#707B75]">
                    Missed payments
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={acc.missedPaymentCount}
                    onChange={(e) => updateAccount(idx, { missedPaymentCount: e.target.value })}
                    placeholder="Unknown"
                    className="control-input mt-1 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#707B75]">Max DPD</label>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={acc.maxDpd}
                    onChange={(e) => updateAccount(idx, { maxDpd: e.target.value })}
                    placeholder="Unknown"
                    className="control-input mt-1 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#707B75]">
                    EMI amount (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={acc.emiAmount}
                    onChange={(e) => updateAccount(idx, { emiAmount: e.target.value })}
                    placeholder="Unknown"
                    className="control-input mt-1 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#707B75]">Ownership</label>
                  <select
                    value={acc.ownershipType}
                    onChange={(e) => updateAccount(idx, { ownershipType: e.target.value })}
                    className="control-input mt-1"
                  >
                    <option value="individual">Individual</option>
                    <option value="joint">Joint</option>
                    <option value="guarantor">Guarantor</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium text-[#707B75]">
                    Opened date (YYYY-MM-DD)
                  </label>
                  <input
                    type="text"
                    value={acc.openedAt}
                    onChange={(e) => updateAccount(idx, { openedAt: e.target.value })}
                    placeholder="Leave blank if unknown"
                    className="control-input mt-1 !text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#707B75]">
                    Closed date (YYYY-MM-DD)
                  </label>
                  <input
                    type="text"
                    value={acc.closedAt}
                    onChange={(e) => updateAccount(idx, { closedAt: e.target.value })}
                    placeholder="Leave blank if active / unknown"
                    className="control-input mt-1 !text-xs font-mono"
                  />
                </div>
              </div>

              {/* Payment History */}
              <div className="border-t border-[#E3E7E4] pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[#707B75]">
                    Payment history ({acc.paymentMonths.length} month
                    {acc.paymentMonths.length === 1 ? '' : 's'})
                  </span>
                  <button
                    type="button"
                    onClick={() => addPaymentMonth(idx)}
                    className="text-[11px] font-medium text-[#153B32] hover:underline"
                  >
                    + Add month
                  </button>
                </div>
                {acc.paymentMonths.length === 0 ? (
                  <p className="text-[11px] text-[#707B75]">
                    No monthly payment history extracted. Leave empty if unavailable on your PDF.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {acc.paymentMonths.map((pm, mIdx) => (
                      <div key={mIdx} className="grid grid-cols-1 gap-2 sm:grid-cols-4 items-center">
                        <input
                          type="text"
                          value={pm.month}
                          onChange={(e) =>
                            updatePaymentMonth(idx, mIdx, { month: e.target.value })
                          }
                          placeholder="YYYY-MM"
                          className="control-input !py-1.5 !text-xs font-mono"
                        />
                        <input
                          type="text"
                          value={pm.status}
                          onChange={(e) =>
                            updatePaymentMonth(idx, mIdx, { status: e.target.value })
                          }
                          placeholder="STD / 030 / XXX"
                          className="control-input !py-1.5 !text-xs font-mono uppercase"
                        />
                        <input
                          type="number"
                          min={0}
                          max={999}
                          value={pm.dpd}
                          onChange={(e) =>
                            updatePaymentMonth(idx, mIdx, { dpd: e.target.value })
                          }
                          placeholder="DPD (unknown)"
                          className="control-input !py-1.5 !text-xs font-mono tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => removePaymentMonth(idx, mIdx)}
                          className="text-xs text-[#707B75] hover:text-[#9E2A2B] justify-self-start"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Enquiries */}
      <div className="space-y-3 border-t border-[#E3E7E4] pt-5">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-[#202925]">
            Extracted enquiries ({enquiries.length})
          </h3>
          <button
            type="button"
            onClick={() =>
              setEnquiries((prev) => [
                ...prev,
                { lenderName: '', enquiryType: 'hard', accountCategory: '', enquiryDate: '' },
              ])
            }
            className="inline-flex items-center gap-1 text-xs font-medium text-[#153B32] hover:underline"
          >
            <Plus className="h-3.5 w-3.5" />
            Add enquiry
          </button>
        </div>
        {enquiries.length === 0 ? (
          <p className="text-xs text-[#707B75]">No enquiries detected in this report.</p>
        ) : (
          <div className="space-y-2">
            {enquiries.map((eq, eIdx) => (
              <div key={eIdx} className="grid grid-cols-1 gap-2 sm:grid-cols-4 items-center">
                <input
                  type="text"
                  value={eq.lenderName}
                  onChange={(e) =>
                    setEnquiries((prev) =>
                      prev.map((item, i) =>
                        i === eIdx ? { ...item, lenderName: e.target.value } : item
                      )
                    )
                  }
                  placeholder="Lender name"
                  className="control-input !py-1.5 !text-xs"
                />
                <select
                  value={eq.enquiryType}
                  onChange={(e) =>
                    setEnquiries((prev) =>
                      prev.map((item, i) =>
                        i === eIdx
                          ? { ...item, enquiryType: e.target.value as 'hard' | 'soft' | 'unknown' }
                          : item
                      )
                    )
                  }
                  className="control-input !py-1.5 !text-xs"
                >
                  <option value="hard">Hard</option>
                  <option value="soft">Soft</option>
                  <option value="unknown">Unknown</option>
                </select>
                <input
                  type="text"
                  value={eq.enquiryDate}
                  onChange={(e) =>
                    setEnquiries((prev) =>
                      prev.map((item, i) =>
                        i === eIdx ? { ...item, enquiryDate: e.target.value } : item
                      )
                    )
                  }
                  placeholder="YYYY-MM-DD"
                  className="control-input !py-1.5 !text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => setEnquiries((prev) => prev.filter((_, i) => i !== eIdx))}
                  className="text-xs text-[#707B75] hover:text-[#9E2A2B] justify-self-start"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-[#E3E7E4] pt-5">
        <button type="submit" disabled={submitting} className="btn-primary px-5 py-2.5">
          <CheckCircle2 className="h-4 w-4" />
          {submitting ? 'Confirming & analyzing...' : 'Confirm & run analysis'}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          className="btn-secondary px-4 py-2.5"
        >
          Save for later
        </button>
      </div>
    </form>
  );
}
