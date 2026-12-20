import React, { useEffect, useState } from 'react';
import { Upload, Plus, Trash2, GitCompare, FileText } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type { CreditReportRow, RuntimeConfig } from '../../types/api.ts';
import type { ReportComparison } from '../../lib/credit/types.ts';
import { formatAccountType, formatINRClient } from '../ui/format.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { useToast } from '../ui/Toast.tsx';
import { ExtractionReviewPanel } from './ExtractionReviewPanel.tsx';
import {
  EmptyState,
  FinancialMetric,
  PageHeader,
  StatusIndicator,
} from '../design-system/primitives.tsx';

interface ReportsPageProps {
  onReportChanged: () => void;
  config?: RuntimeConfig | null;
}

interface DraftAccount {
  lenderName: string;
  accountType: string;
  accountStatus: string;
  creditLimit: string;
  sanctionedAmount: string;
  outstandingBalance: string;
  overdueAmount: string;
  missedPaymentCount: string;
  closedAt: string;
}

const emptyAccount = (): DraftAccount => ({
  lenderName: '',
  accountType: 'credit_card',
  accountStatus: 'active',
  creditLimit: '',
  sanctionedAmount: '',
  outstandingBalance: '',
  overdueAmount: '',
  missedPaymentCount: '',
  closedAt: '',
});

export function ReportsPage({ onReportChanged, config }: ReportsPageProps) {
  const { notify } = useToast();
  const [reports, setReports] = useState<CreditReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'list' | 'upload' | 'manual' | 'compare'>('list');
  const [fetchedConfig, setFetchedConfig] = useState<RuntimeConfig | null>(null);

  const effectiveConfig = config ?? fetchedConfig;
  const maxUploadBytes = effectiveConfig?.maxUploadBytes ?? 10 * 1024 * 1024;
  const maxUploadLabel = effectiveConfig?.maxUploadLabel ?? '10 MB';

  // Upload & review state
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [selectedFileMeta, setSelectedFileMeta] = useState<{ name: string; size: string } | null>(
    null
  );
  const [uploadNote, setUploadNote] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [reviewingReportId, setReviewingReportId] = useState<number | null>(null);

  // Manual form state
  const [bureau, setBureau] = useState<'CIBIL' | 'Experian' | 'CRIF' | 'Equifax'>('CIBIL');
  const [reportDate, setReportDate] = useState(new Date().toISOString().slice(0, 10));
  const [score, setScore] = useState('');
  const [draftAccounts, setDraftAccounts] = useState<DraftAccount[]>([emptyAccount()]);
  const [savingManual, setSavingManual] = useState(false);

  // Compare state
  const [fromId, setFromId] = useState<string>('');
  const [toId, setToId] = useState<string>('');
  const [comparison, setComparison] = useState<ReportComparison | null>(null);
  const [comparing, setComparing] = useState(false);

  // Delete state
  const [deleteTarget, setDeleteTarget] = useState<CreditReportRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadReports = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/reports');
      const json = await res.json();
      if (res.ok) {
        setReports(json.reports ?? []);
        if ((json.reports ?? []).length >= 2) {
          setFromId(String(json.reports[1].id));
          setToId(String(json.reports[0].id));
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  useEffect(() => {
    if (config) return;
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((json: RuntimeConfig | null) => {
        if (json) setFetchedConfig(json);
      })
      .catch(() => {
        // Keep default fallback limit if config endpoint is unreachable
      });
  }, [config]);

  const formatFileSize = (bytes: number) => {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${bytes} B`;
  };

  const processFileUpload = async (file: File) => {
    setUploadError(null);
    setUploadNote(null);

    if (file.type !== 'application/pdf') {
      const msg = 'Only PDF files are accepted.';
      setUploadError(msg);
      notify(msg, 'error');
      return;
    }
    if (file.size > maxUploadBytes) {
      const msg = `File exceeds the maximum allowed size of ${maxUploadLabel}.`;
      setUploadError(msg);
      notify(msg, 'error');
      return;
    }

    setSelectedFileMeta({ name: file.name, size: formatFileSize(file.size) });
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await authFetch('/api/reports/upload', {
        method: 'POST',
        body: form,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Upload failed.');
      }
      if (json.extraction?.success) {
        setUploadNote(
          `Uploaded privately. Extracted ${json.extraction.extractedAccountCount} account(s). Review and confirm below before running analysis.`
        );
        notify('PDF uploaded — review extracted details to confirm.', 'success');
      } else {
        setUploadNote(
          json.extraction?.errorMessage ||
            'PDF could not be read automatically. Review and enter account details below.'
        );
        notify('PDF saved — manual review required before analysis.', 'info');
      }
      await loadReports();
      if (json.report?.id) {
        setReviewingReportId(json.report.id);
      }
      onReportChanged();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setUploadError(msg);
      notify(msg, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processFileUpload(file);
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (uploading) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await processFileUpload(file);
    }
  };

  const toNullableInt = (s: string) => {
    const trimmed = s.trim();
    if (!trimmed) return null;
    const n = Math.round(Number(trimmed));
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftAccounts.filter((a) => a.lenderName.trim().length >= 2);
    if (cleaned.length === 0) {
      notify('Add at least one lender account.', 'error');
      return;
    }

    setSavingManual(true);
    try {
      const res = await authFetch('/api/reports/manual', {
        method: 'POST',
        body: JSON.stringify({
          bureau,
          reportDate,
          score: toNullableInt(score),
          accounts: cleaned.map((a) => ({
            lenderName: a.lenderName.trim(),
            accountType: a.accountType,
            accountStatus: a.accountStatus,
            creditLimit: toNullableInt(a.creditLimit),
            sanctionedAmount: toNullableInt(a.sanctionedAmount),
            outstandingBalance: toNullableInt(a.outstandingBalance),
            overdueAmount: toNullableInt(a.overdueAmount),
            missedPaymentCount: toNullableInt(a.missedPaymentCount),
            closedAt: a.closedAt.trim() || null,
            ownershipType: 'individual',
          })),
          enquiries: [],
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not save report.');
      notify('Report saved and analyzed deterministically.', 'success');
      setTab('list');
      setScore('');
      setDraftAccounts([emptyAccount()]);
      await loadReports();
      onReportChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save report.', 'error');
    } finally {
      setSavingManual(false);
    }
  };

  const handleCompare = async () => {
    if (!fromId || !toId || fromId === toId) {
      notify('Choose two different reports to compare.', 'error');
      return;
    }
    setComparing(true);
    try {
      const res = await authFetch(`/api/reports/compare?from=${fromId}&to=${toId}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Comparison failed.');
      setComparison(json.comparison);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Comparison failed.', 'error');
    } finally {
      setComparing(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await authFetch(`/api/reports/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete report.');
      notify('Report deleted.', 'success');
      setDeleteTarget(null);
      await loadReports();
      onReportChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Reports"
        description="Upload bureau PDFs privately, review extracted values before analysis, enter accounts manually, or compare two reports."
        actions={
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F0F3F0] p-1">
            {[
              { id: 'list' as const, label: 'Reports' },
              { id: 'upload' as const, label: 'Upload PDF' },
              { id: 'manual' as const, label: 'Manual entry' },
              { id: 'compare' as const, label: 'Compare' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === item.id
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

      {reviewingReportId !== null && (
        <ExtractionReviewPanel
          reportId={reviewingReportId}
          onClose={() => setReviewingReportId(null)}
          onConfirmed={async () => {
            setReviewingReportId(null);
            setTab('list');
            await loadReports();
            onReportChanged();
          }}
        />
      )}

      {tab === 'list' && (
        <>
          {loading ? (
            <div className="surface-panel p-8 text-sm text-[#707B75]">Loading reports...</div>
          ) : reports.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-5 w-5" />}
              title="No reports stored yet"
              description="Upload a credit report PDF or enter your accounts manually to run your first deterministic credit analysis."
              action={
                <>
                  <button
                    type="button"
                    onClick={() => setTab('upload')}
                    className="btn-primary px-4 py-2"
                  >
                    Upload PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('manual')}
                    className="btn-secondary px-4 py-2"
                  >
                    Enter manually
                  </button>
                </>
              }
            />
          ) : (
            <section className="surface-panel px-6">
              {/* Desktop Document Management Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E3E7E4] text-xs font-medium text-[#707B75]">
                      <th className="py-3 pr-4 font-medium">Bureau</th>
                      <th className="px-3 py-3 font-medium">Report date</th>
                      <th className="px-3 py-3 font-medium">Source</th>
                      <th className="px-3 py-3 font-medium">Status</th>
                      <th className="px-3 py-3 text-right font-medium">Score</th>
                      <th className="px-3 py-3 text-right font-medium">Confidence</th>
                      <th className="py-3 pl-3 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3E7E4]">
                    {reports.map((r) => (
                      <tr key={r.id} className="hover:bg-[#F8F9F7] transition-colors">
                        <td className="py-3.5 pr-4">
                          <p className="font-medium text-[#202925]">
                            {r.bureau}
                            {r.isDemo && (
                              <span className="ml-2 text-[11px] font-medium text-[#9A5B13]">
                                Demo
                              </span>
                            )}
                          </p>
                          {r.originalFileName && (
                            <p className="truncate max-w-[220px] text-[11px] text-[#929A95]">
                              {r.originalFileName}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3.5 font-mono text-xs tabular-nums text-[#707B75] whitespace-nowrap">
                          {r.reportDate}
                        </td>
                        <td className="px-3 py-3.5 capitalize text-[#707B75] whitespace-nowrap">
                          {r.uploadMethod}
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <StatusIndicator status={r.extractionStatus} />
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono font-semibold tabular-nums text-[#153B32] whitespace-nowrap">
                          {r.score ?? 'Unknown'}
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono text-xs tabular-nums text-[#707B75] whitespace-nowrap">
                          {r.extractionConfidence !== null
                            ? `${Math.round(r.extractionConfidence * 100)}%`
                            : '—'}
                        </td>
                        <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            {(r.extractionStatus === 'review_required' ||
                              r.extractionStatus === 'failed') && (
                              <button
                                type="button"
                                onClick={() => setReviewingReportId(r.id)}
                                className="text-xs font-medium text-[#153B32] hover:underline"
                              >
                                Review
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              aria-label={`Delete ${r.bureau} report`}
                              className="text-[#929A95] hover:text-[#9E2A2B] transition-colors"
                            >
                              <Trash2 className="h-4 w-4 inline" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Summary Rows */}
              <div className="divide-y divide-[#E3E7E4] md:hidden">
                {reports.map((r) => (
                  <div key={`mr-${r.id}`} className="py-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[#202925]">
                          {r.bureau}
                          {r.isDemo && (
                            <span className="ml-1.5 text-[11px] font-medium text-[#9A5B13]">
                              Demo
                            </span>
                          )}
                        </p>
                        <p className="font-mono text-xs text-[#707B75] tabular-nums">
                          {r.reportDate} · <span className="font-sans capitalize">{r.uploadMethod}</span>
                        </p>
                      </div>
                      <StatusIndicator status={r.extractionStatus} />
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <p className="text-xs text-[#707B75]">
                        Score:{' '}
                        <span className="font-mono font-semibold text-[#153B32] tabular-nums">
                          {r.score ?? 'Unknown'}
                        </span>
                      </p>
                      <div className="flex items-center gap-3">
                        {(r.extractionStatus === 'review_required' ||
                          r.extractionStatus === 'failed') && (
                          <button
                            type="button"
                            onClick={() => setReviewingReportId(r.id)}
                            className="text-xs font-medium text-[#153B32] hover:underline"
                          >
                            Review
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(r)}
                          aria-label={`Delete ${r.bureau} report`}
                          className="text-xs text-[#707B75] hover:text-[#9E2A2B]"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {tab === 'upload' && (
        <section className="surface-panel p-6 sm:p-8 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-[#202925]">
              Upload a credit report PDF
            </h2>
            <p className="mt-1 text-sm text-[#707B75]">
              PDF only, maximum {maxUploadLabel}. Stored privately outside public web paths with
              SHA-256 duplicate detection. Scanned or password-protected PDFs fall back cleanly to
              inline manual review.
            </p>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-[10px] border border-dashed px-6 py-12 text-center transition-colors ${
              dragActive
                ? 'border-[#153B32] bg-[#EEF6F2]/60'
                : 'border-[#CFD5D1] bg-[#F8F9F7] hover:bg-[#F0F3F0]'
            } ${uploading ? 'opacity-70 cursor-wait' : ''}`}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white border border-[#E3E7E4] text-[#153B32]">
              <Upload className="h-4 w-4" />
            </div>
            <span className="mt-3 text-sm font-medium text-[#202925]">
              {uploading
                ? 'Validating and extracting report...'
                : 'Drop your PDF report here, or click to browse'}
            </span>
            <span className="mt-1 text-xs text-[#707B75]">
              Accepts CIBIL, Experian, CRIF, or Equifax text PDFs · Max {maxUploadLabel}
            </span>
            {selectedFileMeta && (
              <span className="mt-2 font-mono text-[11px] text-[#153B32] tabular-nums">
                {selectedFileMeta.name} ({selectedFileMeta.size})
              </span>
            )}
            <input
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={handleFileInputChange}
              disabled={uploading}
            />
          </label>

          {uploading && (
            <div className="space-y-2">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F0F3F0]">
                <div className="h-full w-2/3 animate-pulse bg-[#153B32]" />
              </div>
              <p className="text-xs text-[#707B75]">
                Storing securely and extracting account entries for your review...
              </p>
            </div>
          )}

          {uploadNote && (
            <p className="rounded-lg border border-[#CCE0D6] bg-[#EEF6F2] p-4 text-sm text-[#1D6B48]">
              {uploadNote}
            </p>
          )}
          {uploadError && (
            <p className="rounded-lg border border-[#E8C7C7] bg-[#FAEEEE] p-4 text-sm text-[#9E2A2B]">
              {uploadError}
            </p>
          )}
        </section>
      )}

      {tab === 'manual' && (
        <form onSubmit={handleManualSubmit} className="surface-panel p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#707B75]">Bureau</label>
              <select
                value={bureau}
                onChange={(e) =>
                  setBureau(e.target.value as 'CIBIL' | 'Experian' | 'CRIF' | 'Equifax')
                }
                className="control-input mt-1.5"
              >
                <option value="CIBIL">CIBIL</option>
                <option value="Experian">Experian</option>
                <option value="CRIF">CRIF High Mark</option>
                <option value="Equifax">Equifax</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#707B75]">Report date</label>
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                required
                className="control-input mt-1.5 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#707B75]">
                Credit score (300–900, optional)
              </label>
              <input
                type="number"
                min={300}
                max={900}
                value={score}
                onChange={(e) => setScore(e.target.value)}
                placeholder="Leave blank if unknown"
                className="control-input mt-1.5 font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#202925]">Accounts</h3>
              <button
                type="button"
                onClick={() => setDraftAccounts((p) => [...p, emptyAccount()])}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#153B32] hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                Add account
              </button>
            </div>

            {draftAccounts.map((acc, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 gap-3 border-t border-[#E3E7E4] pt-4 sm:grid-cols-4"
              >
                <input
                  type="text"
                  placeholder="Lender name"
                  value={acc.lenderName}
                  onChange={(e) =>
                    setDraftAccounts((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, lenderName: e.target.value } : row
                      )
                    )
                  }
                  className="control-input sm:col-span-2"
                />
                <select
                  value={acc.accountType}
                  onChange={(e) =>
                    setDraftAccounts((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, accountType: e.target.value } : row
                      )
                    )
                  }
                  className="control-input"
                >
                  <option value="credit_card">Credit Card</option>
                  <option value="personal_loan">Personal Loan</option>
                  <option value="home_loan">Home Loan</option>
                  <option value="auto_loan">Auto Loan</option>
                  <option value="consumer_loan">Consumer Loan</option>
                  <option value="overdraft">Overdraft</option>
                </select>
                <select
                  value={acc.accountStatus}
                  onChange={(e) =>
                    setDraftAccounts((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, accountStatus: e.target.value } : row
                      )
                    )
                  }
                  className="control-input"
                >
                  <option value="active">Active</option>
                  <option value="closed">Closed</option>
                  <option value="settled">Settled</option>
                  <option value="written_off">Written Off</option>
                </select>
                <input
                  type="number"
                  placeholder="Credit limit (₹)"
                  value={acc.creditLimit}
                  onChange={(e) =>
                    setDraftAccounts((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, creditLimit: e.target.value } : row
                      )
                    )
                  }
                  className="control-input font-mono tabular-nums"
                />
                <input
                  type="number"
                  placeholder="Current balance (₹)"
                  value={acc.outstandingBalance}
                  onChange={(e) =>
                    setDraftAccounts((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, outstandingBalance: e.target.value } : row
                      )
                    )
                  }
                  className="control-input font-mono tabular-nums"
                />
                <input
                  type="number"
                  placeholder="Overdue amount (₹)"
                  value={acc.overdueAmount}
                  onChange={(e) =>
                    setDraftAccounts((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, overdueAmount: e.target.value } : row
                      )
                    )
                  }
                  className="control-input font-mono tabular-nums"
                />
                <input
                  type="number"
                  placeholder="Missed months"
                  value={acc.missedPaymentCount}
                  onChange={(e) =>
                    setDraftAccounts((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, missedPaymentCount: e.target.value } : row
                      )
                    )
                  }
                  className="control-input font-mono tabular-nums"
                />
              </div>
            ))}
          </div>

          <button type="submit" disabled={savingManual} className="btn-primary px-5 py-2.5">
            {savingManual ? 'Saving & analyzing...' : 'Save & run analysis'}
          </button>
        </form>
      )}

      {tab === 'compare' && (
        <section className="surface-panel p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
            <div>
              <label className="block text-xs font-medium text-[#707B75]">Earlier report</label>
              <select
                value={fromId}
                onChange={(e) => setFromId(e.target.value)}
                className="control-input mt-1.5"
              >
                <option value="">Select report</option>
                {reports.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.bureau} · {r.reportDate} {r.isDemo ? '(Demo)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#707B75]">Later report</label>
              <select
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                className="control-input mt-1.5"
              >
                <option value="">Select report</option>
                {reports.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.bureau} · {r.reportDate} {r.isDemo ? '(Demo)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleCompare}
              disabled={comparing || reports.length < 2}
              className="btn-primary py-2"
            >
              <GitCompare className="h-4 w-4" />
              {comparing ? 'Comparing...' : 'Compare reports'}
            </button>
          </div>

          {comparison && (
            <div className="space-y-6 border-t border-[#E3E7E4] pt-6">
              <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
                <FinancialMetric
                  label="Score change"
                  value={
                    comparison.scoreChange !== null
                      ? `${comparison.scoreChange >= 0 ? '+' : ''}${comparison.scoreChange}`
                      : '—'
                  }
                  tone={
                    comparison.scoreChange !== null && comparison.scoreChange > 0
                      ? 'positive'
                      : comparison.scoreChange !== null && comparison.scoreChange < 0
                        ? 'danger'
                        : 'neutral'
                  }
                />
                <FinancialMetric
                  label="Utilization delta"
                  value={
                    comparison.utilizationChange !== null
                      ? `${comparison.utilizationChange >= 0 ? '+' : ''}${comparison.utilizationChange}%`
                      : '—'
                  }
                />
                <FinancialMetric label="New enquiries" value={comparison.newEnquiriesCount} />
                <FinancialMetric label="Status changes" value={comparison.changedStatuses.length} />
              </div>

              <div className="space-y-1.5">
                {comparison.observations.map((obs) => (
                  <p key={obs} className="text-sm text-[#707B75]">
                    {obs}
                  </p>
                ))}
              </div>

              {comparison.changedBalances.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E3E7E4] text-xs font-medium text-[#707B75]">
                        <th className="py-2.5 pr-4 font-medium">Lender</th>
                        <th className="px-3 py-2.5 font-medium">Type</th>
                        <th className="px-3 py-2.5 text-right font-medium">Previous</th>
                        <th className="px-3 py-2.5 text-right font-medium">Latest</th>
                        <th className="py-2.5 pl-3 text-right font-medium">Change</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E7E4]">
                      {comparison.changedBalances.map((cb) => (
                        <tr key={`${cb.lenderName}-${cb.accountType}`}>
                          <td className="py-2.5 pr-4 font-medium text-[#202925]">{cb.lenderName}</td>
                          <td className="px-3 py-2.5 text-[#707B75]">
                            {formatAccountType(cb.accountType)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#707B75]">
                            {formatINRClient(cb.previousBalance)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#202925]">
                            {formatINRClient(cb.latestBalance)}
                          </td>
                          <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-[#202925]">
                            {cb.delta !== null ? formatINRClient(cb.delta) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete credit report?"
        description={`This removes the ${deleteTarget?.bureau ?? ''} report dated ${deleteTarget?.reportDate ?? ''}, its extracted accounts, findings, and private uploaded file permanently.`}
        confirmLabel="Delete report"
        destructive
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
