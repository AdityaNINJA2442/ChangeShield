import React, { useMemo, useRef, useState } from 'react';
import { ArrowRight, FileText, PenLine, Upload } from 'lucide-react';
import { runAiIntake, type AiAuditCallback, type AiError } from '../ai/client';
import { usePermission } from '../lib/roles';
import { buildSequentialApprovals } from '../lib/workflow';
import { PartIdentityCard } from '../components/PartIdentityCard';
import {
  AiBadge,
  AiNotice,
  AiThinkingDots,
  HeroBand,
  HeroHeadline,
  InlineNotice,
  LockWobbleHint,
} from '../components/ui';
import type { EngineeringChange, WorkspaceDataset } from '../types';

const SAMPLE_CLEAN_ECN = `ENGINEERING CHANGE NOTICE — ECN-2026-109
Title: Upgrade Housing Fastener to Torque-Lock Dacromet
Old Part: SCREW-A101
New Part: SCREW-A102
Affected Product: PROD-X (Automotive Assembly X)
Proposed Effective Date: 2026-12-10
Allowed Shift Window: -2 to +14 days
Mandatory: No (Design improvement for vibration resistance)
Change Owner: Priya Nair`;

const SAMPLE_MESSY_ECN = `Fwd: urgent screw swap on auto line??
Hey team, engineering just pinged about moving from the zinc A101 screw to the newer SCREW-A102 on Assembly X. Not a safety recall, mostly a reliability tweak from R&D. Can we cut in around Dec 9 or mid-month? Let's check with Priya or whoever owns fasteners—flex window maybe +/- a week or two, not 100% sure on exact max shift yet.`;

export function NewChangePage({
  dataset,
  aiAvailable,
  onCreateChange,
  onOpenSettings,
  onAudit,
}: {
  dataset: WorkspaceDataset;
  aiAvailable: boolean;
  onCreateChange: (change: EngineeringChange) => void;
  onOpenSettings?: () => void;
  onAudit: AiAuditCallback;
}) {
  const createPerm = usePermission('create');
  const [entryMode, setEntryMode] = useState<'choose' | 'paste' | 'manual'>('choose');
  const [noticeText, setNoticeText] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [hasExtracted, setHasExtracted] = useState(false);
  const [extractedSaved, setExtractedSaved] = useState(false);
  const [aiError, setAiError] = useState<AiError | null>(null);
  const [noticeWarning, setNoticeWarning] = useState<string | null>(null);
  const [confidence, setConfidence] = useState<Record<string, number> | null>(null);
  const extractInFlightRef = useRef(false);

  const [form, setForm] = useState({
    id: `EC-2026-00${dataset.changes.length + 1}`,
    title: '',
    oldPartId: dataset.parts[0]?.id ?? 'SCREW-A101',
    newPartId: dataset.parts[1]?.id ?? 'SCREW-A102',
    targetProductId: dataset.products[0]?.id ?? 'PROD-X',
    proposedEffectiveDate: '2026-12-10',
    shiftMinDays: -3,
    shiftMaxDays: 14,
    reason: '',
    mandatory: false,
    owner: 'Priya Nair',
  });

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const oldPart = dataset.parts.find((p) => p.id === form.oldPartId);
  const newPart = dataset.parts.find((p) => p.id === form.newPartId);
  const oldOnHand = dataset.inventory
    .filter((i) => i.partId === form.oldPartId)
    .reduce((s, i) => s + i.qty, 0);
  const newOnHand = dataset.inventory
    .filter((i) => i.partId === form.newPartId)
    .reduce((s, i) => s + i.qty, 0);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.pdf')) {
      const buf = await file.arrayBuffer();
      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(buf);
      const printable = decoded.replace(/[^\x20-\x7E\n\r]/g, ' ').replace(/\s{2,}/g, ' ').trim();
      setNoticeText(
        printable.slice(0, 3000) ||
          `Uploaded PDF "${file.name}". Please paste plain text notice if PDF stream is compressed.`
      );
    } else {
      const text = await file.text();
      setNoticeText(text);
    }
  };

  const handleExtract = async () => {
    if (extracting || extractInFlightRef.current) return;
    if (!noticeText.trim()) {
      setNoticeWarning('Paste or upload an engineering change notice first.');
      setAiError(null);
      return;
    }
    extractInFlightRef.current = true;
    setExtracting(true);
    setAiError(null);
    setNoticeWarning(null);

    try {
      const res = await runAiIntake(
        noticeText,
        dataset.parts.map((p) => p.id),
        dataset.products.map((p) => p.id),
        onAudit
      );

      if (!res.ok) {
        setAiError(res.error);
        return;
      }

      const d = res.data;
      setForm((prev) => ({
        ...prev,
        title: d.title || prev.title,
        oldPartId: d.oldPartId || prev.oldPartId,
        newPartId: d.newPartId || prev.newPartId,
        targetProductId: d.targetProductId || prev.targetProductId,
        proposedEffectiveDate: /^\d{4}-\d{2}-\d{2}$/.test(d.proposedEffectiveDate)
          ? d.proposedEffectiveDate
          : prev.proposedEffectiveDate,
        reason: d.reason || prev.reason,
        mandatory: Boolean(d.mandatory),
        owner: d.owner || prev.owner,
        shiftMinDays: Number.isFinite(d.shiftMinDays) ? d.shiftMinDays : prev.shiftMinDays,
        shiftMaxDays: Number.isFinite(d.shiftMaxDays) ? d.shiftMaxDays : prev.shiftMaxDays,
      }));
      setConfidence(d.confidence);
      setExtractedSaved(Boolean(res.isSaved));
      setHasExtracted(true);
    } finally {
      setExtracting(false);
      extractInFlightRef.current = false;
    }
  };

  const validateAndSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.id.trim()) errs.id = 'Change ID is required.';
    if (dataset.changes.some((c) => c.id === form.id.trim().toUpperCase())) {
      errs.id = `Change ID ${form.id} already exists.`;
    }
    if (!form.title.trim()) errs.title = 'Please enter a short description.';
    if (form.oldPartId === form.newPartId) {
      errs.newPartId = 'New part must differ from old part.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.proposedEffectiveDate)) {
      errs.proposedEffectiveDate = 'Use YYYY-MM-DD format.';
    }
    if (!form.owner.trim()) errs.owner = 'Owner is required.';
    if (!form.reason.trim()) errs.reason = 'Reason is required.';
    if (form.shiftMinDays > form.shiftMaxDays) {
      errs.shiftMaxDays = 'Max shift must be greater than or equal to min shift.';
    }

    setFormErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const draftChange: EngineeringChange = {
      id: form.id.trim().toUpperCase(),
      title: form.title.trim(),
      oldPartId: form.oldPartId,
      newPartId: form.newPartId,
      targetProductId: form.targetProductId,
      reason: form.reason.trim(),
      mandatory: form.mandatory,
      proposedEffectiveDate: form.proposedEffectiveDate,
      shiftMinDays: form.mandatory ? 0 : form.shiftMinDays,
      shiftMaxDays: form.mandatory ? 0 : form.shiftMaxDays,
      owner: form.owner.trim(),
      status: 'Under Analysis',
      effectivityMode: 'HardDate',
      createdAt: new Date().toISOString(),
      approvals: [],
    };
    draftChange.approvals = buildSequentialApprovals(draftChange);
    onCreateChange(draftChange);
  };

  const isLowConfidence = (field: string) => {
    const score = confidence?.[field];
    return score !== undefined && score < 0.7;
  };

  const inputClass = (field?: string) =>
    `mt-1.5 w-full rounded-lg border px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none ${
      field && isLowConfidence(field)
        ? 'border-[var(--accent)] bg-[var(--accent-tint)]'
        : 'border-[var(--border)] bg-[var(--surface-raised)]'
    }`;

  const renderCheckNote = (field: string) => {
    if (!isLowConfidence(field)) return null;
    return (
      <span className="ml-2 font-medium text-xs text-[var(--caution-text)]">
        Please check this
      </span>
    );
  };

  const highlightedNotice = useMemo(() => {
    const terms = [
      form.oldPartId,
      form.newPartId,
      form.targetProductId,
      form.proposedEffectiveDate,
      form.owner,
    ].filter((t) => t && t.length >= 3);
    if (terms.length === 0) return noticeText;

    const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
    const parts = noticeText.split(regex);
    return parts.map((chunk, i) =>
      terms.some((t) => t.toLowerCase() === chunk.toLowerCase()) ? (
        <mark
          key={i}
          className="rounded px-1 py-0.5 font-semibold text-[var(--text)] bg-[var(--accent-tint)]"
        >
          {chunk}
        </mark>
      ) : (
        <React.Fragment key={i}>{chunk}</React.Fragment>
      )
    );
  }, [
    noticeText,
    form.oldPartId,
    form.newPartId,
    form.targetProductId,
    form.proposedEffectiveDate,
    form.owner,
  ]);

  return (
    <div>
      {/* Hero Band */}
      <HeroBand>
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8">
            <div className="font-mono text-xs uppercase tracking-wider text-[var(--accent-text)]">
              Step 1 · Describe the change
            </div>
            <HeroHeadline
              text="What change are we planning?"
              emphasizeWord="planning?"
              secondaryWords={['change']}
            />
            <p className="max-w-2xl text-[15px] leading-relaxed text-[var(--hero-text-2)]">
              Paste an engineering notice so AI fills in the details for side-by-side verification, or enter the change directly.
            </p>
          </div>

          <div className="lg:col-span-4">
            <div className="ct-hero-card p-4 space-y-2 text-xs">
              <div className="text-[var(--hero-text-2)]">Active draft</div>
              <div className="font-mono text-sm font-semibold text-[var(--accent-text)]">
                {form.id}
              </div>
              <div className="font-mono text-xs text-[var(--hero-text)]">
                {form.oldPartId} → {form.newPartId}
              </div>
              <div className="text-[11px] text-[var(--hero-text-2)]">
                Target product: {form.targetProductId} · {form.proposedEffectiveDate}
              </div>
            </div>
          </div>
        </div>
      </HeroBand>

      {/* Overlapping Workspace */}
      <div className="relative z-10 mx-auto -mt-10 max-w-[1200px] space-y-6 px-4 pb-12 sm:px-6">
        {!createPerm.allowed && (
          <div className="ct-card flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--text)]">
                Read-only for your role
              </p>
              <p className="text-xs text-[var(--text-2)]">{createPerm.reason}</p>
            </div>
            <LockWobbleHint label="Create change locked" reason={createPerm.reason} />
          </div>
        )}

        {/* Initial Two Choice Cards */}
        {entryMode === 'choose' && createPerm.allowed && (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                setEntryMode('paste');
                setHasExtracted(false);
              }}
              className="ct-card-lift flex flex-col justify-between p-7 text-left"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-fg)]">
                    <FileText className="h-5 w-5" strokeWidth={1.75} />
                  </span>
                  <AiBadge />
                </div>
                <h2 className="mt-5 font-display text-2xl font-bold text-[var(--text)]">
                  Paste a change notice
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-2)]">
                  AI reads an email or engineering bulletin and fills in the fields so you can verify them side by side.
                </p>
              </div>
              <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
                <span>Choose this option</span>
                <ArrowRight className="h-4 w-4 text-[var(--accent-text)]" strokeWidth={2} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEntryMode('manual');
                setConfidence(null);
              }}
              className="ct-card-lift flex flex-col justify-between p-7 text-left"
            >
              <div>
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text)]">
                  <PenLine className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <h2 className="mt-5 font-display text-2xl font-bold text-[var(--text)]">
                  Fill in the form yourself
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-2)]">
                  Enter the old part, replacement part, target product, and proposed switch date directly.
                </p>
              </div>
              <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
                <span>Open blank form</span>
                <ArrowRight className="h-4 w-4 text-[var(--text-2)]" strokeWidth={2} />
              </span>
            </button>
          </div>
        )}

        {/* Paste Step before Extraction */}
        {entryMode === 'paste' && !hasExtracted && (
          <section className="ct-card max-w-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-xl font-bold text-[var(--text)]">
                  Paste your change notice
                </h2>
                <AiBadge />
              </div>
              <button
                type="button"
                onClick={() => setEntryMode('manual')}
                className="text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] underline-offset-4 hover:underline"
              >
                Fill in manually instead
              </button>
            </div>

            {!aiAvailable && (
              <InlineNotice
                variant="info"
                message="Live AI is unavailable right now. You can load a sample notice or switch to the manual form."
                actionLabel="Open settings"
                onAction={onOpenSettings}
              />
            )}

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <button
                type="button"
                onClick={() => {
                  setNoticeText(SAMPLE_CLEAN_ECN);
                  setNoticeWarning(null);
                  setAiError(null);
                }}
                className="font-semibold text-[var(--accent-text)] hover:underline"
              >
                Try clean notice
              </button>
              <button
                type="button"
                onClick={() => {
                  setNoticeText(SAMPLE_MESSY_ECN);
                  setNoticeWarning(null);
                  setAiError(null);
                }}
                className="font-semibold text-[var(--accent-text)] hover:underline"
              >
                Try messy email
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-[var(--text-2)] hover:text-[var(--text)]">
                <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Upload .txt or .pdf</span>
                <input type="file" accept=".txt,.pdf" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>

            <textarea
              rows={8}
              value={noticeText}
              onChange={(e) => {
                setNoticeText(e.target.value);
                if (noticeWarning) setNoticeWarning(null);
              }}
              placeholder="Paste an engineering notice, email, or bulletin here..."
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3.5 font-mono text-xs leading-relaxed text-[var(--text)] placeholder-[var(--text-3)] focus:border-[var(--accent)] focus:outline-none"
            />

            {noticeWarning && <InlineNotice variant="warning" message={noticeWarning} />}

            {aiError && (
              <AiNotice
                error={aiError}
                onRetry={() => void handleExtract()}
                onOpenSettings={onOpenSettings}
              />
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setEntryMode('choose')}
                className="text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => void handleExtract()}
                disabled={extracting}
                className="ct-btn-primary"
              >
                {extracting ? (
                  <AiThinkingDots label="Reading notice" />
                ) : (
                  <>
                    <span>Read notice into form</span>
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </>
                )}
              </button>
            </div>
          </section>
        )}

        {/* Review & Confirm Form */}
        {(entryMode === 'manual' || (entryMode === 'paste' && hasExtracted)) && (
          <div className="space-y-5">
            {/* Part Identity Preview Pair */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <PartIdentityCard part={oldPart} role="old" onHandQty={oldOnHand} />
              <PartIdentityCard part={newPart} role="new" onHandQty={newOnHand} />
            </div>

            <div
              className={`grid grid-cols-1 gap-6 ${
                entryMode === 'paste' ? 'lg:grid-cols-12' : 'max-w-2xl'
              }`}
            >
              <form
                onSubmit={validateAndSubmit}
                className={`ct-card min-w-0 p-6 space-y-5 ${
                  entryMode === 'paste' ? 'lg:col-span-7' : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-4">
                  <div className="min-w-0">
                    <h2 className="font-display text-xl font-bold text-[var(--text)]">
                      Change details
                    </h2>
                    <p className="text-xs text-[var(--text-2)]">
                      {confidence
                        ? 'Review the extracted fields below. Highlighted fields need a quick check.'
                        : 'Enter the parts, product, and target date for this change.'}
                    </p>
                  </div>
                  {confidence && (
                    <AiBadge label={extractedSaved ? 'AI-assisted (saved)' : 'AI-assisted'} />
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-2)]">
                      Change ID
                    </label>
                    <input
                      type="text"
                      value={form.id}
                      onChange={(e) => setForm({ ...form, id: e.target.value })}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 font-mono text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    {formErrors.id && (
                      <p className="mt-1 text-xs text-[var(--risk-text)]">
                        {formErrors.id}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-2)]">
                      Owner {renderCheckNote('owner')}
                    </label>
                    <input
                      type="text"
                      value={form.owner}
                      onChange={(e) => setForm({ ...form, owner: e.target.value })}
                      className={inputClass('owner')}
                    />
                    {formErrors.owner && (
                      <p className="mt-1 text-xs text-[var(--risk-text)]">
                        {formErrors.owner}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-2)]">
                    Summary {renderCheckNote('title')}
                  </label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Upgrade housing fastener on Assembly X"
                    className={inputClass('title')}
                  />
                  {formErrors.title && (
                    <p className="mt-1 text-xs text-[var(--risk-text)]">
                      {formErrors.title}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-2)]">
                      Old part {renderCheckNote('oldPartId')}
                    </label>
                    <select
                      value={form.oldPartId}
                      onChange={(e) => setForm({ ...form, oldPartId: e.target.value })}
                      className={`${inputClass('oldPartId')} font-mono text-xs`}
                    >
                      {dataset.parts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.id} — {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-2)]">
                      New part {renderCheckNote('newPartId')}
                    </label>
                    <select
                      value={form.newPartId}
                      onChange={(e) => setForm({ ...form, newPartId: e.target.value })}
                      className={`${inputClass('newPartId')} font-mono text-xs`}
                    >
                      {dataset.parts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.id} — {p.name}
                        </option>
                      ))}
                    </select>
                    {formErrors.newPartId && (
                      <p className="mt-1 text-xs text-[var(--risk-text)]">
                        {formErrors.newPartId}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-2)]">
                      Product {renderCheckNote('targetProductId')}
                    </label>
                    <select
                      value={form.targetProductId}
                      onChange={(e) => setForm({ ...form, targetProductId: e.target.value })}
                      className={`${inputClass('targetProductId')} font-mono text-xs`}
                    >
                      {dataset.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.id} — {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-2)]">
                      Proposed date {renderCheckNote('proposedEffectiveDate')}
                    </label>
                    <input
                      type="date"
                      value={form.proposedEffectiveDate}
                      onChange={(e) => setForm({ ...form, proposedEffectiveDate: e.target.value })}
                      className={`${inputClass('proposedEffectiveDate')} font-mono text-xs`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-2)]">
                      Earliest shift (days)
                    </label>
                    <input
                      type="number"
                      value={form.mandatory ? 0 : form.shiftMinDays}
                      disabled={form.mandatory}
                      onChange={(e) => setForm({ ...form, shiftMinDays: Number(e.target.value) })}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 font-mono text-xs text-[var(--text)] disabled:opacity-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-2)]">
                      Latest shift (days)
                    </label>
                    <input
                      type="number"
                      value={form.mandatory ? 0 : form.shiftMaxDays}
                      disabled={form.mandatory}
                      onChange={(e) => setForm({ ...form, shiftMaxDays: Number(e.target.value) })}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 font-mono text-xs text-[var(--text)] disabled:opacity-50"
                    />
                    {formErrors.shiftMaxDays && (
                      <p className="mt-1 text-xs text-[var(--risk-text)]">
                        {formErrors.shiftMaxDays}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-2)]">
                    Reason for change {renderCheckNote('reason')}
                  </label>
                  <input
                    type="text"
                    value={form.reason}
                    onChange={(e) => setForm({ ...form, reason: e.target.value })}
                    placeholder="e.g. Vibration resistance improvement"
                    className={inputClass('reason')}
                  />
                  {formErrors.reason && (
                    <p className="mt-1 text-xs text-[var(--risk-text)]">
                      {formErrors.reason}
                    </p>
                  )}
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-[var(--text)]">
                  <input
                    type="checkbox"
                    checked={form.mandatory}
                    onChange={(e) => setForm({ ...form, mandatory: e.target.checked })}
                    className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                  />
                  <span>Mandatory date (cannot be moved earlier or later)</span>
                  {renderCheckNote('mandatory')}
                </label>

                <div className="flex items-center justify-between border-t border-[var(--border)] pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      if (entryMode === 'paste') {
                        setHasExtracted(false);
                      } else {
                        setEntryMode('choose');
                      }
                    }}
                    className="text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                  >
                    Back
                  </button>

                  <button type="submit" className="ct-btn-primary">
                    <span>Confirm and analyse</span>
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </button>
                </div>
              </form>

              {entryMode === 'paste' && (
                <aside className="ct-card min-w-0 p-6 lg:col-span-5">
                  <h3 className="font-display text-lg font-bold text-[var(--text)]">
                    Original notice
                  </h3>
                  <p className="mt-1 text-xs text-[var(--text-2)]">
                    Highlighted phrases show values matched into the form.
                  </p>
                  <div className="ct-wrap-text mt-4 whitespace-pre-wrap rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-4 font-mono text-xs leading-relaxed text-[var(--text-2)]">
                    {highlightedNotice}
                  </div>
                </aside>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
