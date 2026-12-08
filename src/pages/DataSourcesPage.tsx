import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FileUp,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { ProvenanceChip } from '../components/Provenance';
import { InlineNotice, HeroBand, HeroHeadline, LockWobbleHint } from '../components/ui';
import {
  PROVENANCE_CITATIONS,
  fetchSupplierDelayStats,
  parseSupplierDelayStatsJson,
  type ProvenanceCitationId,
  type SupplierDelayStatsLoadResult,
} from '../data/provenance';
import { parseMendeleyBomText } from '../lib/csv';
import { usePermission } from '../lib/roles';
import type {
  BOMLine,
  UploadedMendeleyBomMeta,
  VendorDelayStat,
  WorkspaceDataset,
} from '../types';

export function DataSourcesPage({
  dataset,
  isCustomData,
  uploadedMendeleyBom,
  uploadedSupplierDelayStats,
  onOpenCitation,
  onOpenUseOwnData,
  onOpenCalcCheck,
  onUploadMendeleyBom,
  onClearMendeleyBom,
  onUploadSupplierDelayStats,
  onRestoreDemo,
}: {
  dataset: WorkspaceDataset;
  isCustomData: boolean;
  uploadedMendeleyBom: UploadedMendeleyBomMeta | null;
  uploadedSupplierDelayStats: VendorDelayStat[] | null;
  onOpenCitation: (citationId: ProvenanceCitationId) => void;
  onOpenUseOwnData: () => void;
  onOpenCalcCheck: () => void;
  onUploadMendeleyBom: (bomLines: BOMLine[], meta: UploadedMendeleyBomMeta) => void;
  onClearMendeleyBom: () => void;
  onUploadSupplierDelayStats: (stats: VendorDelayStat[] | null) => void;
  onRestoreDemo: () => void;
}) {
  const importPerm = usePermission('import_data');
  const [statsLoad, setStatsLoad] = useState<SupplierDelayStatsLoadResult>({
    status: 'missing',
    vendors: [],
    sourceOrigin: null,
  });
  const [statsUploadError, setStatsUploadError] = useState<string | null>(null);
  const [bomUploadError, setBomUploadError] = useState<string | null>(null);

  const statsInputRef = useRef<HTMLInputElement>(null);
  const bomInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void fetchSupplierDelayStats().then((res) => {
      if (!active) return;
      setStatsLoad(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const activeVendorStats: VendorDelayStat[] =
    uploadedSupplierDelayStats && uploadedSupplierDelayStats.length > 0
      ? uploadedSupplierDelayStats
      : statsLoad.vendors;

  const statsOriginLabel =
    uploadedSupplierDelayStats && uploadedSupplierDelayStats.length > 0
      ? 'Uploaded supplier_delay_stats.json'
      : statsLoad.status === 'loaded'
        ? 'Loaded from /data/supplier_delay_stats.json'
        : null;

  const handleUploadStatsJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatsUploadError(null);
    try {
      const text = await file.text();
      const parsedJson = JSON.parse(text) as unknown;
      const vendors = parseSupplierDelayStatsJson(parsedJson);
      if (vendors.length === 0) {
        setStatsUploadError(
          'No vendor entries with sample size, P50 delay, and P90 delay fields were found in that JSON file.'
        );
        return;
      }
      onUploadSupplierDelayStats(vendors);
    } catch (err) {
      setStatsUploadError(
        err instanceof Error ? err.message : 'Unable to read JSON file. Check formatting.'
      );
    } finally {
      if (statsInputRef.current) statsInputRef.current.value = '';
    }
  };

  const handleUploadMendeleyBomFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBomUploadError(null);
    try {
      const text = await file.text();
      const lines = parseMendeleyBomText(text, file.name);
      onUploadMendeleyBom(lines, {
        fileName: file.name,
        rowCount: lines.length,
        uploadedAt: new Date().toISOString(),
      });
    } catch (err) {
      setBomUploadError(
        err instanceof Error ? err.message : 'Unable to parse multi-level BOM file.'
      );
    } finally {
      if (bomInputRef.current) bomInputRef.current.value = '';
    }
  };

  return (
    <div>
      <HeroBand>
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--accent-text)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              <span>Data &amp; Sources</span>
            </div>
            <HeroHeadline
              text="Where do these numbers come from?"
              emphasizeWord="numbers"
              secondaryWords={['come', 'from?']}
            />
            <p className="text-[15px] leading-relaxed text-[var(--hero-text-2)]">
              Every parameter and dataset in ChangeShield is tagged as Published research,
              Calibrated from public delivery history, or Illustrative scenario data. Modeled
              outputs reflect illustrative scenarios rather than real-world plant savings.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {importPerm.allowed ? (
              <button type="button" onClick={onOpenUseOwnData} className="ct-btn-primary">
                <Upload className="h-4 w-4" strokeWidth={2} />
                <span>Use your own data</span>
              </button>
            ) : (
              <LockWobbleHint
                label="Use your own data"
                reason={importPerm.reason}
                className="!h-11 !px-4 !text-sm"
              />
            )}

            <button
              type="button"
              onClick={onOpenCalcCheck}
              className="ct-btn-secondary !h-11 px-4 text-sm"
            >
              <span>Calculation check</span>
            </button>
          </div>
        </div>
      </HeroBand>

      <div className="relative z-10 mx-auto -mt-10 max-w-[1200px] space-y-6 px-4 pb-12 sm:px-6">
        {/* Custom Data vs Illustrative Status Card */}
        <section className="ct-card p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <Database className="h-4 w-4 text-[var(--text-2)]" strokeWidth={1.75} />
              <h2 className="font-display text-lg font-bold text-[var(--text)]">
                Active workspace dataset
              </h2>
              <ProvenanceChip
                citationId={isCustomData ? 'custom_user_data' : 'illustrative_scenario'}
                onOpenCitation={onOpenCitation}
              />
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-2)]">
              {isCustomData
                ? `Running on your uploaded CSV scenario (${dataset.changes.length} changes, ${dataset.parts.length} parts, ${dataset.purchaseOrders.length} POs).`
                : 'Change scenario, part numbers, stock, PO terms: Illustrative scenario (real ECN and plant data is confidential).'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isCustomData && (
              <button
                type="button"
                onClick={onRestoreDemo}
                className="ct-btn-ghost h-9 px-3 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Restore illustrative scenario</span>
              </button>
            )}
            {importPerm.allowed && (
              <button
                type="button"
                onClick={onOpenUseOwnData}
                className="ct-btn-secondary !h-9 px-3.5 text-xs"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Import CSV tables</span>
              </button>
            )}
          </div>
        </section>

        {/* 1. Supplier Delay Distributions (USAID SCMS + /data/supplier_delay_stats.json) */}
        <section className="ct-card overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] px-6 py-5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-xl font-bold text-[var(--text)]">
                  Supplier delay distributions
                </h2>
                <ProvenanceChip citationId="usaid_scms" onOpenCitation={onOpenCitation} />
              </div>
              <p className="text-xs text-[var(--text-2)]">
                Source: {PROVENANCE_CITATIONS.usaid_scms.sourceTag}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={statsInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleUploadStatsJson}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => statsInputRef.current?.click()}
                className="ct-btn-secondary !h-9 px-3 text-xs"
              >
                <FileUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Load supplier_delay_stats.json</span>
              </button>
              {uploadedSupplierDelayStats && (
                <button
                  type="button"
                  onClick={() => onUploadSupplierDelayStats(null)}
                  className="ct-btn-ghost h-9 px-2.5 text-xs text-[var(--text-2)]"
                  title="Clear uploaded JSON override"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              )}
            </div>
          </div>

          <div className="p-6 space-y-4">
            {statsUploadError && <InlineNotice variant="error" message={statsUploadError} />}
            {statsLoad.status === 'error' && !uploadedSupplierDelayStats && statsLoad.errorMessage && (
              <InlineNotice variant="warning" message={statsLoad.errorMessage} />
            )}

            {activeVendorStats.length > 0 ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-2)]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--success-text)]">
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>{statsOriginLabel}</span>
                  </span>
                  <span className="font-mono text-[11px] text-[var(--text-3)]">
                    {activeVendorStats.length} vendors · sample size, P50 &amp; P90 delay
                  </span>
                </div>

                <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-[var(--border)] bg-[var(--surface-raised)] text-xs text-[var(--text-3)]">
                        <th className="px-4 py-2.5 font-medium">Vendor</th>
                        <th className="px-4 py-2.5 font-medium text-right">Sample size (n)</th>
                        <th className="px-4 py-2.5 font-medium text-right">P50 delay (days)</th>
                        <th className="px-4 py-2.5 font-medium text-right">P90 delay (days)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {activeVendorStats.map((row) => (
                        <tr key={row.vendor} className="hover:bg-[var(--surface-raised)]">
                          <td className="px-4 py-2.5 font-medium text-[var(--text)]">
                            {row.vendor}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--text)]">
                            {row.sampleSize.toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--text)]">
                            {row.p50DelayDays}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--text)]">
                            {row.p90DelayDays}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-raised)] p-5 text-xs space-y-1.5">
                <p className="font-semibold text-[var(--text)]">
                  Awaiting <span className="font-mono">/data/supplier_delay_stats.json</span>
                </p>
                <p className="leading-relaxed text-[var(--text-2)]">
                  No vendor delay table is shown until you provide{' '}
                  <span className="font-mono">/data/supplier_delay_stats.json</span> (or load it
                  with the button above). Sample size, P50, and P90 values are never invented.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* 2. Data Groups & Literature Benchmarks */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-[var(--text)]">
              Data groups &amp; empirical sources
            </h2>
            <span className="text-xs text-[var(--text-2)]">
              Click any provenance chip to inspect what was and wasn&apos;t taken from each source
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Problem-size statistics */}
            <article className="ct-card-lift p-6 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-3)]">
                    Problem-size statistics
                  </div>
                  <h3 className="mt-1 font-display text-lg font-bold text-[var(--text)]">
                    ECO capacity &amp; tooling impact
                  </h3>
                </div>
                <ProvenanceChip citationId="terwiesch_loch_1999" onOpenCitation={onOpenCitation} />
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-2)]">
                ECOs consume <strong className="text-[var(--text)]">1/3 to 1/2</strong> of
                engineering capacity and <strong className="text-[var(--text)]">20–50%</strong> of
                tool costs.
              </p>
              <div className="border-t border-[var(--border)] pt-2.5 text-xs font-medium text-[var(--text)]">
                Source: {PROVENANCE_CITATIONS.terwiesch_loch_1999.sourceTag}
              </div>
            </article>

            {/* ECO share of R&D effort */}
            <article className="ct-card-lift p-6 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-3)]">
                    ECO share of R&amp;D effort (~30%)
                  </div>
                  <h3 className="mt-1 font-display text-lg font-bold text-[var(--text)]">
                    Engineering effort allocation
                  </h3>
                </div>
                <ProvenanceChip citationId="langer_fricke" onOpenCitation={onOpenCitation} />
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-2)]">
                Empirical studies show engineering changes absorb approximately{' '}
                <strong className="text-[var(--text)]">~30%</strong> of R&amp;D effort.
              </p>
              <div className="border-t border-[var(--border)] pt-2.5 text-xs font-medium text-[var(--text)]">
                Source: {PROVENANCE_CITATIONS.langer_fricke.sourceTag}
              </div>
            </article>

            {/* Defense ECO percentages */}
            <article className="ct-card-lift p-6 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-3)]">
                    Defense ECO percentages
                  </div>
                  <h3 className="mt-1 font-display text-lg font-bold text-[var(--text)]">
                    Program cost &amp; change growth
                  </h3>
                </div>
                <ProvenanceChip citationId="miller_2022" onOpenCitation={onOpenCitation} />
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-2)]">
                Defense acquisition benchmarks quantifying ECO frequency and cost-growth
                percentages across hardware programs.
              </p>
              <div className="border-t border-[var(--border)] pt-2.5 text-xs font-medium text-[var(--text)]">
                Source: {PROVENANCE_CITATIONS.miller_2022.sourceTag}
              </div>
            </article>

            {/* Change scenario, part numbers, stock, PO terms */}
            <article className="ct-card-lift p-6 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-3)]">
                    Change scenario, part numbers, stock, PO terms
                  </div>
                  <h3 className="mt-1 font-display text-lg font-bold text-[var(--text)]">
                    Synthetic ECN &amp; plant baseline
                  </h3>
                </div>
                <ProvenanceChip
                  citationId={isCustomData ? 'custom_user_data' : 'illustrative_scenario'}
                  onOpenCitation={onOpenCitation}
                />
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-2)]">
                Modeled inventory, shortage, and net cost comparisons are computed on{' '}
                {isCustomData ? 'your uploaded CSV scenario' : 'illustrative scenarios'} — never
                claimed as realized real-world savings.
              </p>
              <div className="border-t border-[var(--border)] pt-2.5 text-xs font-medium text-[var(--text)]">
                Source: {PROVENANCE_CITATIONS.illustrative_scenario.sourceTag}
              </div>
            </article>

            {/* Conditional BOM structure test — ONLY shown if user has uploaded Mendeley BOM dataset */}
            {uploadedMendeleyBom && (
              <article className="ct-card-lift p-6 space-y-3 md:col-span-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-3)]">
                      BOM structure test
                    </div>
                    <h3 className="mt-1 font-display text-lg font-bold text-[var(--text)]">
                      {PROVENANCE_CITATIONS.mendeley_bom.sourceTag}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <ProvenanceChip citationId="mendeley_bom" onOpenCitation={onOpenCitation} />
                    <button
                      type="button"
                      onClick={onClearMendeleyBom}
                      className="ct-btn-ghost h-8 px-2.5 text-xs text-[var(--text-2)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-2)]">
                  Loaded <span className="font-mono text-[var(--text)]">{uploadedMendeleyBom.fileName}</span>{' '}
                  ({uploadedMendeleyBom.rowCount.toLocaleString('en-IN')} multi-level BOM lines) into
                  the workspace BOM structure test.
                </p>
              </article>
            )}
          </div>

          {/* Optional Mendeley BOM Upload Trigger (kept compact; Mendeley source entry omitted until uploaded) */}
          <div className="ct-card p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5 text-xs">
              <div className="font-semibold text-[var(--text)]">
                Optional: Test multi-level BOM structure with your own BOM file
              </div>
              <p className="text-[var(--text-2)]">
                Upload a multi-level BOM CSV or JSON dataset to inspect parent/child where-used expansion.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={bomInputRef}
                type="file"
                accept=".csv,.json"
                onChange={handleUploadMendeleyBomFile}
                className="hidden"
              />
              {importPerm.allowed ? (
                <button
                  type="button"
                  onClick={() => bomInputRef.current?.click()}
                  className="ct-btn-secondary !h-9 px-3.5 text-xs"
                >
                  <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{uploadedMendeleyBom ? 'Replace BOM dataset' : 'Upload BOM dataset'}</span>
                </button>
              ) : (
                <LockWobbleHint label="Upload BOM dataset" reason={importPerm.reason} />
              )}
            </div>
          </div>
          {bomUploadError && <InlineNotice variant="error" message={bomUploadError} />}
        </section>
      </div>
    </div>
  );
}
