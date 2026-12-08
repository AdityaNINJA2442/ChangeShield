import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Download, FileSpreadsheet, RotateCcw, Upload, X } from 'lucide-react';
import { PROVENANCE_CITATIONS, type ProvenanceCitationId } from '../data/provenance';
import { runEngineSelfTests } from '../engine/__tests__/engine.test';
import { normalizeDataset } from '../engine/normalize';
import {
  CSV_DATASET_LABELS,
  CSV_TEMPLATE_HEADERS,
  detectCsvDatasetKey,
  downloadCsvFile,
  exportDatasetCsvTemplate,
  normalizeImportedChangeRows,
  parseCsvRows,
  type CsvDatasetKey,
} from '../lib/csv';
import { usePermission } from '../lib/roles';
import type {
  Assumptions,
  DataQualityReport,
  UploadedMendeleyBomMeta,
  WorkspaceDataset,
} from '../types';
import { ProvenanceChip } from './Provenance';
import { InlineNotice, LockWobbleHint } from './ui';

export function AssumptionsModal({
  open,
  assumptions,
  isCustomData = false,
  onOpenCitation,
  onUpdateAssumptions,
  onClose,
}: {
  open: boolean;
  assumptions: Assumptions;
  isCustomData?: boolean;
  onOpenCitation?: (citationId: ProvenanceCitationId) => void;
  onUpdateAssumptions: (next: Assumptions) => void;
  onClose: () => void;
}) {
  const perm = usePermission('edit_assumptions');

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Planning Assumptions"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop)] p-4 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-raised)] px-6 py-4 text-[var(--text)]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-bold text-[var(--text)]">
                    Planning assumptions
                  </h2>
                  {onOpenCitation && (
                    <ProvenanceChip
                      citationId={isCustomData ? 'custom_user_data' : 'illustrative_scenario'}
                      onOpenCitation={onOpenCitation}
                    />
                  )}
                </div>
                <p className="text-xs text-[var(--text-2)]">
                  Updating these changes cost trade-offs and recommended dates right away.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Assumptions"
                className="rounded-lg p-1.5 text-[var(--text-2)] hover:bg-[var(--neutral-tint)] hover:text-[var(--text)]"
              >
                <X className="h-[18px] w-[18px]" strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-4 p-6">
              {!perm.allowed && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2.5 text-xs text-[var(--text-2)]">
                  <span>Read-only view · {perm.reason}</span>
                  <LockWobbleHint label="Locked" reason={perm.reason} />
                </div>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                <label className="block">
                  <span className="font-medium text-[var(--text-2)]">Carrying cost factor</span>
                  <input
                    type="number"
                    step="0.05"
                    disabled={!perm.allowed}
                    value={assumptions.carryingCostFactor}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v)) return;
                      onUpdateAssumptions({
                        ...assumptions,
                        carryingCostFactor: Math.max(0.1, v),
                      });
                    }}
                    className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 font-mono text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-60"
                  />
                </label>

                <label className="block">
                  <span className="font-medium text-[var(--text-2)]">
                    Shortage penalty (Rs per unit)
                  </span>
                  <input
                    type="number"
                    step="10"
                    disabled={!perm.allowed}
                    value={assumptions.shortagePenaltyPerUnit}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v)) return;
                      onUpdateAssumptions({
                        ...assumptions,
                        shortagePenaltyPerUnit: Math.max(0, v),
                      });
                    }}
                    className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 font-mono text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-60"
                  />
                </label>

                <label className="block">
                  <span className="font-medium text-[var(--text-2)]">
                    Post-horizon reuse (working days)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    disabled={!perm.allowed}
                    value={assumptions.postHorizonReuseWorkingDays}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v)) return;
                      onUpdateAssumptions({
                        ...assumptions,
                        postHorizonReuseWorkingDays: Math.max(0, Math.min(30, Math.round(v))),
                      });
                    }}
                    className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 font-mono text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-60"
                  />
                </label>

                <label className="block">
                  <span className="font-medium text-[var(--text-2)]">
                    Expedite cost (Rs per day)
                  </span>
                  <input
                    type="number"
                    step="500"
                    min={0}
                    disabled={!perm.allowed}
                    value={assumptions.expediteCostPerDay}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v)) return;
                      onUpdateAssumptions({
                        ...assumptions,
                        expediteCostPerDay: Math.max(0, v),
                      });
                    }}
                    className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 font-mono text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-60"
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end border-t border-[var(--border)] bg-[var(--surface-raised)] px-6 py-3.5">
              <button type="button" onClick={onClose} className="ct-btn-primary !h-9 text-xs">
                Done
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function CsvDataModal({
  open,
  dataset,
  dataQuality,
  isCustomData = false,
  onImportDatasetRows,
  onReplaceScenarioData,
  onRestoreDemo,
  onClose,
}: {
  open: boolean;
  dataset: WorkspaceDataset;
  dataQuality: DataQualityReport;
  isCustomData?: boolean;
  onImportDatasetRows: (key: CsvDatasetKey, rows: unknown[], replaceMode?: boolean) => void;
  onReplaceScenarioData: (tables: Partial<Record<CsvDatasetKey, unknown[]>>) => void;
  onRestoreDemo: () => void;
  onClose: () => void;
}) {
  const [csvKey, setCsvKey] = useState<CsvDatasetKey>('changes');
  const [stagedTables, setStagedTables] = useState<
    Partial<Record<CsvDatasetKey, { fileName: string; rows: unknown[] }>>
  >({});
  const [csvMessage, setCsvMessage] = useState<{
    type: 'ok' | 'err';
    text: string;
    technical?: string;
  } | null>(null);
  const importPerm = usePermission('import_data');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bundleInputRef = useRef<HTMLInputElement>(null);

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { rows, errors } = parseCsvRows<Record<string, unknown>>(text);
      if (errors.length > 0 && rows.length === 0) {
        setCsvMessage({
          type: 'err',
          text: 'The selected CSV file could not be read. Check formatting and try again.',
          technical: errors.join('\n'),
        });
        return;
      }
      if (rows.length === 0) {
        setCsvMessage({ type: 'err', text: 'CSV file has no data rows.' });
        return;
      }
      const requiredCols = CSV_TEMPLATE_HEADERS[csvKey];
      const missing = requiredCols.filter((col) => !(col in rows[0]));
      if (missing.length > 0) {
        setCsvMessage({
          type: 'err',
          text: `Missing required columns for ${CSV_DATASET_LABELS[csvKey]}: ${missing.join(', ')}.`,
        });
        return;
      }
      const preparedRows =
        csvKey === 'changes'
          ? normalizeImportedChangeRows(rows, dataset.assumptions.planningDate)
          : rows;
      normalizeDataset({ ...dataset, [csvKey]: preparedRows });
      onImportDatasetRows(csvKey, preparedRows, true);
      setCsvMessage({
        type: 'ok',
        text: `Replaced ${CSV_DATASET_LABELS[csvKey]} with ${preparedRows.length} uploaded rows and re-checked data quality.`,
      });
    } catch (err) {
      setCsvMessage({
        type: 'err',
        text: 'Could not import this CSV file. Check the column template and try again.',
        technical: err instanceof Error ? err.message : String(err),
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleMultiCsvSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const nextStaged: Partial<Record<CsvDatasetKey, { fileName: string; rows: unknown[] }>> = {
      ...stagedTables,
    };
    const warnings: string[] = [];

    for (const file of files) {
      try {
        const text = await file.text();
        const { rows, headers, errors } = parseCsvRows<Record<string, unknown>>(text);
        if (errors.length > 0 && rows.length === 0) {
          warnings.push(`${file.name}: could not parse CSV.`);
          continue;
        }
        if (rows.length === 0) {
          warnings.push(`${file.name}: contains 0 rows.`);
          continue;
        }
        const detected = detectCsvDatasetKey(headers);
        if (!detected) {
          warnings.push(
            `${file.name}: columns did not match any ChangeShield CSV template (download templates below).`
          );
          continue;
        }
        const prepared =
          detected === 'changes'
            ? normalizeImportedChangeRows(rows, dataset.assumptions.planningDate)
            : rows;
        nextStaged[detected] = { fileName: file.name, rows: prepared };
      } catch (err) {
        warnings.push(`${file.name}: ${err instanceof Error ? err.message : 'parse error'}`);
      }
    }

    setStagedTables(nextStaged);
    const loadedKeys = Object.keys(nextStaged) as CsvDatasetKey[];
    if (warnings.length > 0) {
      setCsvMessage({
        type: 'err',
        text: warnings.join(' '),
      });
    } else if (loadedKeys.length > 0) {
      setCsvMessage({
        type: 'ok',
        text: `Staged ${loadedKeys.length} table(s): ${loadedKeys
          .map((k) => `${CSV_DATASET_LABELS[k]} (${nextStaged[k]?.rows.length})`)
          .join(', ')}. Click "Replace illustrative scenario" to load them.`,
      });
    }
    if (bundleInputRef.current) bundleInputRef.current.value = '';
  };

  const handleApplyStagedBundle = () => {
    const payload: Partial<Record<CsvDatasetKey, unknown[]>> = {};
    for (const [k, entry] of Object.entries(stagedTables)) {
      if (entry) payload[k as CsvDatasetKey] = entry.rows;
    }
    if (Object.keys(payload).length === 0) return;
    onReplaceScenarioData(payload);
    setStagedTables({});
    setCsvMessage({
      type: 'ok',
      text: 'Replaced the illustrative scenario with your uploaded CSV data.',
    });
  };

  const stagedCount = Object.keys(stagedTables).length;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Use your own data and ERP CSV import"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop)] p-4 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-raised)] px-6 py-4 text-[var(--text)]">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text)]">
                  Use your own data · CSV import
                </h2>
                <p className="text-xs text-[var(--text-2)]">
                  Replace the illustrative scenario with real plant CSV tables without code changes.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close CSV Data"
                className="rounded-lg p-1.5 text-[var(--text-2)] hover:bg-[var(--neutral-tint)] hover:text-[var(--text)]"
              >
                <X className="h-[18px] w-[18px]" strokeWidth={1.5} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-5 p-6 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3">
                <div>
                  <div className="text-xs font-medium text-[var(--text-2)]">
                    Active source: {isCustomData ? 'Your uploaded data' : 'Illustrative scenario'} · Data quality {dataQuality.score}/100
                  </div>
                  <div className="text-xs text-[var(--text-3)]">
                    {dataQuality.checkedRecords} records verified · {dataQuality.issues.length} issues
                  </div>
                </div>
                {isCustomData && (
                  <button
                    type="button"
                    onClick={() => {
                      onRestoreDemo();
                      setStagedTables({});
                      setCsvMessage({
                        type: 'ok',
                        text: 'Restored the illustrative demo scenario.',
                      });
                    }}
                    className="ct-btn-ghost h-8 px-2.5 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Restore demo</span>
                  </button>
                )}
              </div>

              {/* Multi-CSV "Use your own data" full scenario replacement */}
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="h-4 w-4 text-[var(--accent-text)]" strokeWidth={1.75} />
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text)]">
                        Replace illustrative scenario (multi-CSV upload)
                      </h3>
                    </div>
                    <p className="text-xs text-[var(--text-2)]">
                      Select one or more CSV files (changes, parts, products, BOM, inventory, demands, POs, suppliers). Tables are matched automatically by header columns.
                    </p>
                  </div>
                </div>

                <input
                  ref={bundleInputRef}
                  type="file"
                  accept=".csv"
                  multiple
                  onChange={handleMultiCsvSelect}
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-2.5">
                  {importPerm.allowed ? (
                    <>
                      <button
                        type="button"
                        onClick={() => bundleInputRef.current?.click()}
                        className="ct-btn-secondary !h-9 px-3.5 text-xs"
                      >
                        <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Use your own data (select CSV files)</span>
                      </button>

                      {stagedCount > 0 && (
                        <button
                          type="button"
                          onClick={handleApplyStagedBundle}
                          className="ct-btn-primary !h-9 px-4 text-xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                          <span>Replace illustrative scenario ({stagedCount} tables)</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <LockWobbleHint label="Use your own data" reason={importPerm.reason} />
                  )}
                </div>

                {stagedCount > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {(Object.entries(stagedTables) as Array<
                      [CsvDatasetKey, { fileName: string; rows: unknown[] }]
                    >).map(([k, entry]) => (
                      <span
                        key={k}
                        className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-[11px] text-[var(--text)]"
                      >
                        <span>{CSV_DATASET_LABELS[k]}:</span>
                        <span className="font-semibold text-[var(--success-text)]">
                          {entry.rows.length} rows
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Single-table template download & upload */}
              <div className="space-y-2.5 border-t border-[var(--border)] pt-4">
                <div className="text-xs font-medium text-[var(--text-2)]">
                  Or import / download template for a single table
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    aria-label="Select ERP table"
                    value={csvKey}
                    onChange={(e) => setCsvKey(e.target.value as CsvDatasetKey)}
                    className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    {(Object.keys(CSV_DATASET_LABELS) as CsvDatasetKey[]).map((key) => (
                      <option key={key} value={key}>
                        {CSV_DATASET_LABELS[key]}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => {
                      const csv = exportDatasetCsvTemplate(csvKey, dataset);
                      downloadCsvFile(`changeshield_${csvKey}_template.csv`, csv);
                    }}
                    className="ct-btn-secondary !h-10 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Download template</span>
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv"
                    onChange={handleCsvUpload}
                    className="hidden"
                  />
                  {importPerm.allowed ? (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="ct-btn-primary !h-10 text-xs"
                    >
                      <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Replace table CSV</span>
                    </button>
                  ) : (
                    <LockWobbleHint label="Replace table CSV" reason={importPerm.reason} />
                  )}
                </div>
              </div>

              {csvMessage && (
                <InlineNotice
                  variant={csvMessage.type === 'ok' ? 'info' : 'error'}
                  message={csvMessage.text}
                  technical={csvMessage.technical}
                />
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function CalculationCheckModal({
  open,
  dataset,
  isCustomData = false,
  uploadedMendeleyBom = null,
  onOpenCitation,
  onOpenDataSources,
  onClose,
}: {
  open: boolean;
  dataset: WorkspaceDataset;
  isCustomData?: boolean;
  uploadedMendeleyBom?: UploadedMendeleyBomMeta | null;
  onOpenCitation?: (citationId: ProvenanceCitationId) => void;
  onOpenDataSources?: () => void;
  onClose: () => void;
}) {
  const selfTests = useMemo(() => runEngineSelfTests(), [dataset]);
  const passedCount = selfTests.filter((t) => t.passed).length;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Calculation Check Proof"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop)] p-4 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-raised)] px-6 py-4 text-[var(--text)]">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-bold text-[var(--text)]">
                    Calculation check · Proof
                  </h2>
                  {onOpenCitation && (
                    <>
                      <ProvenanceChip
                        citationId={isCustomData ? 'custom_user_data' : 'illustrative_scenario'}
                        onOpenCitation={onOpenCitation}
                      />
                      <ProvenanceChip citationId="usaid_scms" onOpenCitation={onOpenCitation} />
                      {uploadedMendeleyBom && (
                        <ProvenanceChip citationId="mendeley_bom" onOpenCitation={onOpenCitation} />
                      )}
                    </>
                  )}
                </div>
                <p className="text-xs text-[var(--text-2)]">
                  Automated math checks verifying stock conservation, shortage formulas, and rule triggers on illustrative scenarios.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className="inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 font-mono text-xs font-semibold"
                  style={{
                    backgroundColor:
                      passedCount === selfTests.length ? 'var(--success-tint)' : 'var(--risk-tint)',
                    color:
                      passedCount === selfTests.length ? 'var(--success-text)' : 'var(--risk-text)',
                  }}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>
                    {passedCount}/{selfTests.length} passed
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Calculation Check"
                  className="rounded-lg p-1.5 text-[var(--text-2)] hover:bg-[var(--neutral-tint)] hover:text-[var(--text)]"
                >
                  <X className="h-[18px] w-[18px]" strokeWidth={1.5} />
                </button>
              </div>
            </div>

            <div className="flex-1 divide-y divide-[var(--border)] overflow-y-auto px-6 py-2">
              {selfTests.map((test) => {
                const citationId: ProvenanceCitationId =
                  test.id === 'TEST-08'
                    ? 'usaid_scms'
                    : test.id === 'TEST-04' && uploadedMendeleyBom
                      ? 'mendeley_bom'
                      : isCustomData
                        ? 'custom_user_data'
                        : 'illustrative_scenario';

                return (
                  <div key={test.id} className="flex items-start justify-between gap-4 py-3.5 text-xs">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[var(--text-3)]">{test.id}</span>
                        <span className="font-semibold text-[var(--text)]">{test.name}</span>
                        {onOpenCitation && (
                          <ProvenanceChip citationId={citationId} onOpenCitation={onOpenCitation} />
                        )}
                      </div>
                      <p className="text-[var(--text-2)]">{test.details}</p>
                    </div>
                    <span
                      className="font-mono font-semibold shrink-0"
                      style={{
                        color: test.passed ? 'var(--success-text)' : 'var(--risk-text)',
                      }}
                    >
                      {test.passed ? 'PASS' : 'FAIL'}
                    </span>
                  </div>
                );
              })}

              {onOpenCitation && (
                <div className="py-4 space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-3)]">
                    Published research context (not simulated outputs)
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[var(--text-2)]">
                      {PROVENANCE_CITATIONS.terwiesch_loch_1999.shortLabel}
                    </span>
                    <ProvenanceChip citationId="terwiesch_loch_1999" onOpenCitation={onOpenCitation} />
                    <span className="text-xs text-[var(--text-2)]">
                      {PROVENANCE_CITATIONS.langer_fricke.shortLabel}
                    </span>
                    <ProvenanceChip citationId="langer_fricke" onOpenCitation={onOpenCitation} />
                    <span className="text-xs text-[var(--text-2)]">
                      {PROVENANCE_CITATIONS.miller_2022.shortLabel}
                    </span>
                    <ProvenanceChip citationId="miller_2022" onOpenCitation={onOpenCitation} />
                  </div>
                </div>
              )}
            </div>

            {onOpenDataSources && (
              <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface-raised)] px-6 py-3 text-xs">
                <span className="text-[var(--text-2)]">
                  Click any provenance badge to inspect what was and wasn&apos;t taken from that source.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDataSources();
                  }}
                  className="font-semibold text-[var(--accent-text)] hover:underline shrink-0"
                >
                  Open Data &amp; Sources
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
