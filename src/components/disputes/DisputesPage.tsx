import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  Paperclip,
  Plus,
  Scale,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import type { CreditAccountRow, DisputePrefill, DisputeRow } from '../../types/api.ts';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { formatStatusLabel } from '../ui/format.tsx';
import { useToast } from '../ui/Toast.tsx';
import { EmptyState, PageHeader, StatusIndicator } from '../design-system/primitives.tsx';
import { DisputeTimeline } from '../design-system/DataViews.tsx';

interface DisputesPageProps {
  disputes: DisputeRow[];
  accounts: CreditAccountRow[];
  latestReportId: number | null;
  onRefresh: () => void;
  prefill?: DisputePrefill | null;
  onClearPrefill?: () => void;
  isDemo?: boolean;
}

const CIBIL_URL = 'https://www.cibil.com/consumer-dispute-resolution';

const DISPUTE_TYPES = [
  { id: 'incorrect_balance', label: 'Incorrect balance' },
  { id: 'incorrect_overdue', label: 'Incorrect overdue amount' },
  { id: 'unrecognized_account', label: 'Unrecognized account' },
  { id: 'incorrect_payment_history', label: 'Incorrect payment history' },
  { id: 'duplicate_account', label: 'Duplicate account' },
  { id: 'incorrect_status', label: 'Incorrect account status' },
  { id: 'incorrect_personal_info', label: 'Incorrect personal information' },
  { id: 'other', label: 'Other' },
];

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function DisputesPage({
  disputes,
  accounts,
  latestReportId,
  onRefresh,
  prefill,
  onClearPrefill,
  isDemo = false,
}: DisputesPageProps) {
  const { notify } = useToast();
  const formRef = useRef<HTMLFormElement | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [isPrefilled, setIsPrefilled] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [lenderName, setLenderName] = useState('');
  const [disputeType, setDisputeType] = useState('incorrect_status');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [activeDisputeId, setActiveDisputeId] = useState<number | null>(null);
  const activeDispute = disputes.find((d) => d.id === activeDisputeId) ?? null;

  const [previewDoc, setPreviewDoc] = useState<{
    fileName: string;
    mimeType: string;
    url: string;
    disputeId: number;
    docId: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    disputeId: number;
    docId: string;
    fileName: string;
  } | null>(null);
  const [deletingDoc, setDeletingDoc] = useState(false);

  useEffect(() => {
    if (!prefill) return;
    setShowForm(true);
    setIsPrefilled(true);
    setSelectedAccountId(prefill.accountId ? String(prefill.accountId) : '');
    setLenderName(prefill.lenderName ?? '');
    setDisputeType(
      prefill.disputeType && DISPUTE_TYPES.some((t) => t.id === prefill.disputeType)
        ? prefill.disputeType
        : 'incorrect_status'
    );
    setDescription(prefill.description ?? '');
    onClearPrefill?.();
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [prefill, onClearPrefill]);

  useEffect(() => {
    return () => {
      if (previewDoc?.url) {
        URL.revokeObjectURL(previewDoc.url);
      }
    };
  }, [previewDoc]);

  const closePreview = () => {
    if (previewDoc?.url) {
      URL.revokeObjectURL(previewDoc.url);
    }
    setPreviewDoc(null);
  };

  const handleAccountSelect = (val: string) => {
    setSelectedAccountId(val);
    const acc = accounts.find((a) => String(a.id) === val);
    if (acc) setLenderName(acc.lenderName);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lenderName.trim().length < 2 || description.trim().length < 10) {
      notify('Enter a lender name and at least 10 characters describing the issue.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authFetch('/api/disputes', {
        method: 'POST',
        body: JSON.stringify({
          reportId: latestReportId,
          accountId: selectedAccountId ? Number(selectedAccountId) : null,
          lenderName: lenderName.trim(),
          disputeType,
          description: description.trim(),
          status: 'ready_to_submit',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not create dispute.');
      notify('Dispute draft created. Review summary and submit externally.', 'success');
      setShowForm(false);
      setIsPrefilled(false);
      setSelectedAccountId('');
      setLenderName('');
      setDescription('');
      if (json.dispute?.id) {
        setActiveDisputeId(json.dispute.id);
      }
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create dispute.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const updateStatus = async (id: number, status: string) => {
    try {
      const res = await authFetch(`/api/disputes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error('Update failed.');
      notify('Dispute status updated.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update status.', 'error');
    }
  };

  const handleUploadDoc = async (disputeId: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await authFetch(`/api/disputes/${disputeId}/documents`, {
        method: 'POST',
        body: form,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Document upload failed.');
      notify('Supporting document stored privately.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleViewDoc = async (
    disputeId: number,
    docId: string,
    fileName: string,
    mimeType: string
  ) => {
    try {
      const res = await authFetch(
        `/api/disputes/${disputeId}/documents/${encodeURIComponent(docId)}`
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || 'Unable to load attachment.');
      }
      const blob = await res.blob();
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
      const objectUrl = URL.createObjectURL(blob);
      setPreviewDoc({ fileName, mimeType, url: objectUrl, disputeId, docId });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to preview document.', 'error');
    }
  };

  const handleDownloadDoc = async (disputeId: number, docId: string, fileName: string) => {
    try {
      const res = await authFetch(
        `/api/disputes/${disputeId}/documents/${encodeURIComponent(docId)}?download=1`
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || 'Unable to download attachment.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Download failed.', 'error');
    }
  };

  const handleConfirmDeleteDoc = async () => {
    if (!deleteTarget) return;
    setDeletingDoc(true);
    try {
      const res = await authFetch(
        `/api/disputes/${deleteTarget.disputeId}/documents/${encodeURIComponent(deleteTarget.docId)}`,
        { method: 'DELETE' }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not remove attachment.');
      if (
        previewDoc &&
        previewDoc.disputeId === deleteTarget.disputeId &&
        previewDoc.docId === deleteTarget.docId
      ) {
        closePreview();
      }
      notify('Attachment removed from private storage.', 'success');
      setDeleteTarget(null);
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setDeletingDoc(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Disputes"
        description="Prepare structured dispute records, store supporting evidence privately, and track bureau follow-ups."
        demoNotice={
          isDemo
            ? 'Viewing accounts from fictional demo data (Rahul Sharma) · Drafts stay private in your workspace.'
            : null
        }
        actions={
          <button
            type="button"
            onClick={() => {
              if (!showForm) {
                setIsPrefilled(false);
                setSelectedAccountId('');
                setLenderName('');
                setDisputeType('incorrect_status');
                setDescription('');
              }
              setShowForm((v) => !v);
            }}
            className="btn-primary px-4 py-2"
          >
            <Plus className="h-4 w-4" />
            New dispute draft
          </button>
        }
      />

      {/* Honest External Submission Notice */}
      <section className="rounded-[10px] border border-[#E3E7E4] bg-[#F0F3F0] px-5 py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed text-[#707B75] max-w-2xl">
          <strong className="font-semibold text-[#202925]">External filing required:</strong> Sure
          Score Coach does not submit disputes directly to credit bureaus without an authorized
          integration. Use your prepared summary when filing directly with your lender or the
          official CIBIL dispute portal.
        </p>
        <a
          href={CIBIL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#153B32] underline underline-offset-4 whitespace-nowrap shrink-0"
        >
          Official CIBIL portal
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </section>

      {showForm && (
        <form ref={formRef} onSubmit={handleCreate} className="surface-panel p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#202925]">
              Create dispute draft
            </h2>
            {isPrefilled && (
              <p className="mt-1 text-xs font-medium text-[#1D6B48]">
                Pre-filled from your selected action item — verify every detail against your lender
                statement before saving.
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#707B75]">
                Account from latest report (optional)
              </label>
              <select
                value={selectedAccountId}
                onChange={(e) => handleAccountSelect(e.target.value)}
                className="control-input mt-1"
              >
                <option value="">Select account or enter lender below</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.lenderName} ({formatStatusLabel(a.accountStatus)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#707B75]">Issue type</label>
              <select
                value={disputeType}
                onChange={(e) => setDisputeType(e.target.value)}
                className="control-input mt-1"
              >
                {DISPUTE_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#707B75]">Lender name</label>
            <input
              type="text"
              value={lenderName}
              onChange={(e) => setLenderName(e.target.value)}
              placeholder="e.g. Demo Consumer Finserv"
              required
              className="control-input mt-1"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#707B75]">
              Describe the discrepancy
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain what appears inaccurate and what supporting statement or closure letter you have."
              required
              className="control-input mt-1"
            />
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button type="submit" disabled={submitting} className="btn-primary px-4 py-2">
              {submitting ? 'Saving draft...' : 'Save dispute draft'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setIsPrefilled(false);
              }}
              className="btn-secondary px-4 py-2"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Case Management Ledger */}
      {disputes.length === 0 ? (
        <EmptyState
          icon={<Scale className="h-5 w-5" />}
          title="No disputes created yet"
          description="Prepare a dispute record only when a report entry appears genuinely inaccurate after comparing it with your lender statement or closure letter."
        />
      ) : (
        <section className="surface-panel px-6">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E3E7E4] text-xs font-medium text-[#707B75]">
                  <th className="py-3 pr-4 font-medium">Ref #</th>
                  <th className="px-3 py-3 font-medium">Lender</th>
                  <th className="px-3 py-3 font-medium">Issue type</th>
                  <th className="px-3 py-3 font-medium">Created</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 text-right font-medium">Updated</th>
                  <th className="py-3 pl-3 text-right font-medium">Case</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E7E4]">
                {disputes.map((d) => {
                  const files = (d.supportingDocuments ?? []).length;
                  return (
                    <tr
                      key={d.id}
                      onClick={() => setActiveDisputeId(d.id)}
                      className="cursor-pointer transition-colors hover:bg-[#F8F9F7]"
                    >
                      <td className="py-3.5 pr-4 font-mono text-xs text-[#707B75] tabular-nums whitespace-nowrap">
                        DSP-{String(d.id).padStart(4, '0')}
                      </td>
                      <td className="px-3 py-3.5">
                        <p className="font-medium text-[#202925]">{d.lenderName}</p>
                        {files > 0 && (
                          <p className="text-[11px] text-[#707B75]">
                            {files} attachment{files === 1 ? '' : 's'}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3.5 text-[#707B75] whitespace-nowrap">
                        {formatStatusLabel(d.disputeType)}
                      </td>
                      <td className="px-3 py-3.5 font-mono text-xs text-[#707B75] tabular-nums whitespace-nowrap">
                        {d.createdAt.slice(0, 10)}
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <StatusIndicator status={d.status} />
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-xs text-[#707B75] tabular-nums whitespace-nowrap">
                        {d.updatedAt.slice(0, 10)}
                      </td>
                      <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                        <span className="inline-flex items-center gap-0.5 text-xs font-medium text-[#153B32]">
                          Open
                          <ChevronRight className="h-3.5 w-3.5" />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Summary Rows */}
          <div className="divide-y divide-[#E3E7E4] md:hidden">
            {disputes.map((d) => (
              <button
                key={`md-${d.id}`}
                type="button"
                onClick={() => setActiveDisputeId(d.id)}
                className="flex w-full items-start justify-between gap-3 py-4 text-left"
              >
                <div className="min-w-0">
                  <p className="font-mono text-[11px] text-[#929A95] tabular-nums">
                    DSP-{String(d.id).padStart(4, '0')} · {d.updatedAt.slice(0, 10)}
                  </p>
                  <p className="mt-0.5 font-medium text-[#202925] truncate">{d.lenderName}</p>
                  <p className="text-xs text-[#707B75]">{formatStatusLabel(d.disputeType)}</p>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <StatusIndicator status={d.status} />
                  <span className="text-[11px] font-medium text-[#153B32]">View details</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Slide-over Case Detail Drawer */}
      {activeDispute && (
        <div
          className="fixed inset-0 z-40 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Dispute details for ${activeDispute.lenderName}`}
        >
          <div
            className="fixed inset-0 bg-[#202925]/30 backdrop-blur-[1px]"
            onClick={() => setActiveDisputeId(null)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-full max-w-xl flex-col bg-white border-l border-[#E3E7E4] shadow-lg overflow-hidden">
            <div className="flex items-start justify-between gap-4 border-b border-[#E3E7E4] px-6 py-5">
              <div className="min-w-0">
                <p className="font-mono text-[11px] text-[#707B75] tabular-nums">
                  DSP-{String(activeDispute.id).padStart(4, '0')} ·{' '}
                  <span className="font-sans">{formatStatusLabel(activeDispute.disputeType)}</span>
                </p>
                <h2 className="mt-1 font-display text-lg font-semibold text-[#202925] truncate">
                  {activeDispute.lenderName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveDisputeId(null)}
                aria-label="Close dispute details"
                className="rounded-md p-1.5 text-[#707B75] hover:bg-[#F0F3F0] hover:text-[#202925]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
              {/* Status Selector */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#E3E7E4] pb-5">
                <div className="shrink-0 whitespace-nowrap">
                  <p className="text-xs font-medium text-[#707B75]">Case status</p>
                  <div className="mt-1 whitespace-nowrap">
                    <StatusIndicator status={activeDispute.status} />
                  </div>
                </div>
                <select
                  value={activeDispute.status}
                  onChange={(e) => updateStatus(activeDispute.id, e.target.value)}
                  aria-label="Update dispute status"
                  className="control-input sm:w-56"
                >
                  <option value="draft">Draft</option>
                  <option value="ready_to_submit">Ready to submit</option>
                  <option value="submitted_externally">Submitted externally</option>
                  <option value="under_review">Under review</option>
                  <option value="needs_additional_info">Needs additional info</option>
                  <option value="resolved">Resolved</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-[#202925]">Discrepancy description</h3>
                <p className="text-sm leading-relaxed text-[#707B75]">
                  {activeDispute.description}
                </p>
              </div>

              {/* Prepared Filing Summary */}
              {activeDispute.disputeSummary && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#202925]">
                    Prepared filing summary
                  </h3>
                  <pre className="whitespace-pre-wrap rounded-lg border border-[#E3E7E4] bg-[#F8F9F7] p-4 font-mono text-xs leading-relaxed text-[#202925]">
                    {activeDispute.disputeSummary}
                  </pre>
                </div>
              )}

              {/* Supporting Documents */}
              <div className="space-y-3 border-t border-[#E3E7E4] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[#202925]">
                    Supporting documents ({(activeDispute.supportingDocuments ?? []).length})
                  </h3>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#153B32] hover:underline">
                    <Paperclip className="h-3.5 w-3.5" />
                    Attach proof (PDF/PNG/JPEG)
                    <input
                      type="file"
                      accept="application/pdf,image/png,image/jpeg"
                      className="hidden"
                      onChange={(e) => handleUploadDoc(activeDispute.id, e)}
                    />
                  </label>
                </div>

                {(activeDispute.supportingDocuments ?? []).length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#CFD5D1] bg-[#F8F9F7] px-4 py-5 text-xs text-[#707B75]">
                    No supporting files attached yet. Add a loan closure letter, NOC, or statement
                    showing the accurate record.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E3E7E4] rounded-lg border border-[#E3E7E4] bg-[#F8F9F7]">
                    {(activeDispute.supportingDocuments ?? []).map((doc) => (
                      <li key={doc.id} className="px-4 py-3 space-y-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-[#202925]">
                            {doc.fileName}
                          </p>
                          <p className="text-[11px] text-[#707B75] tabular-nums">
                            {formatFileSize(doc.sizeBytes)} · Uploaded{' '}
                            {doc.uploadedAt.slice(0, 10)}
                          </p>
                        </div>
                        <div className="flex items-center gap-4 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              handleViewDoc(activeDispute.id, doc.id, doc.fileName, doc.mimeType)
                            }
                            className="inline-flex items-center gap-1 font-medium text-[#153B32] hover:underline"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadDoc(activeDispute.id, doc.id, doc.fileName)
                            }
                            className="inline-flex items-center gap-1 font-medium text-[#202925] hover:underline"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                disputeId: activeDispute.id,
                                docId: doc.id,
                                fileName: doc.fileName,
                              })
                            }
                            aria-label={`Delete attachment ${doc.fileName}`}
                            className="inline-flex items-center gap-1 text-[#707B75] hover:text-[#9E2A2B]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Activity Timeline */}
              <div className="space-y-3 border-t border-[#E3E7E4] pt-5">
                <h3 className="text-xs font-semibold text-[#202925]">Activity timeline</h3>
                <DisputeTimeline
                  createdAt={activeDispute.createdAt}
                  updatedAt={activeDispute.updatedAt}
                  status={activeDispute.status}
                  attachmentCount={(activeDispute.supportingDocuments ?? []).length}
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[#E3E7E4] bg-[#F8F9F7] px-6 py-4">
              <a
                href={CIBIL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#153B32] hover:underline"
              >
                Open CIBIL portal
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                onClick={() => setActiveDisputeId(null)}
                className="btn-secondary !py-1.5 !px-3 !text-xs"
              >
                Done
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Safe in-app private attachment preview modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#202925]/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewDoc.fileName}`}
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[10px] border border-[#E3E7E4] bg-white shadow-lg">
            <div className="flex items-center justify-between gap-4 border-b border-[#E3E7E4] px-5 py-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#202925]">
                  {previewDoc.fileName}
                </p>
                <p className="text-[11px] text-[#707B75]">Private authenticated preview</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadDoc(previewDoc.disputeId, previewDoc.docId, previewDoc.fileName)
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#153B32] hover:underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={closePreview}
                  aria-label="Close preview"
                  className="text-[#707B75] hover:text-[#202925]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-[#F8F9F7] p-4 flex items-center justify-center">
              {previewDoc.mimeType.startsWith('image/') ? (
                <img
                  src={previewDoc.url}
                  alt={previewDoc.fileName}
                  className="max-h-[70vh] max-w-full rounded border border-[#E3E7E4] object-contain"
                />
              ) : (
                <iframe
                  src={previewDoc.url}
                  title={previewDoc.fileName}
                  className="h-[70vh] w-full rounded border border-[#E3E7E4] bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete supporting attachment?"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.fileName}" from private storage?`
            : ''
        }
        confirmLabel="Delete attachment"
        destructive
        busy={deletingDoc}
        onConfirm={handleConfirmDeleteDoc}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
