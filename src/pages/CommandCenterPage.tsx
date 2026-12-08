import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Clock, Database, Upload } from 'lucide-react';
import { ProvenanceChip } from '../components/Provenance';
import type { ProvenanceCitationId } from '../data/provenance';
import { diffDaysISO, formatWeekdayDisplayDate } from '../lib/dates';
import { formatQty, formatRs } from '../lib/format';
import { usePermission } from '../lib/roles';
import {
  AnimatedNumber,
  EmptyState,
  FormulaTooltip,
  HeroBand,
  HeroHeadline,
  LockWobbleHint,
  RiskBadge,
  StatusTag,
} from '../components/ui';
import { TransitionTimeline } from '../components/visuals/TransitionTimeline';
import type {
  AppRouteTab,
  EngineeringChange,
  Recommendation,
  ScenarioResult,
  UserRole,
  WorkspaceDataset,
} from '../types';

export type NavTab = AppRouteTab;

export function CommandCenterPage({
  dataset,
  recommendations,
  activeRole,
  selectedChangeId,
  activeScenario,
  isCustomData = false,
  onSelectChange,
  onNavigate,
  onStartDemo,
  onOpenCitation,
  onOpenUseOwnData,
}: {
  dataset: WorkspaceDataset;
  recommendations: Record<string, Recommendation>;
  activeRole: UserRole;
  selectedChangeId: string;
  activeScenario: ScenarioResult;
  isCustomData?: boolean;
  onSelectChange: (id: string) => void;
  onNavigate: (tab: NavTab) => void;
  onStartDemo: () => void;
  onOpenCitation: (citationId: ProvenanceCitationId) => void;
  onOpenUseOwnData: () => void;
}) {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const createPerm = usePermission('create');
  const importPerm = usePermission('import_data');

  const openChanges = dataset.changes.filter(
    (c) => c.status !== 'Approved' && c.status !== 'Rejected'
  );

  const summary = useMemo(() => {
    let shortageUnits = 0;
    let moneyTiedUpRs = 0;

    for (const c of openChanges) {
      const rec = recommendations[c.id];
      if (!rec) continue;
      shortageUnits += rec.baseline.totalShortageUnits;
      moneyTiedUpRs += rec.baseline.reuse.trulyStrandedExposureRs;
    }

    return {
      openCount: openChanges.length,
      shortageUnits,
      moneyTiedUpRs,
    };
  }, [openChanges, recommendations]);

  const filteredChanges = dataset.changes.filter((c) =>
    statusFilter === 'ALL' ? true : c.status === statusFilter
  );

  const featuredChange =
    dataset.changes.find((c) => c.id === selectedChangeId) ?? openChanges[0] ?? dataset.changes[0];

  const headline =
    summary.openCount === 0
      ? 'All engineering changes are resolved'
      : summary.openCount === 1
        ? '1 engineering change needs you this week'
        : `${summary.openCount} engineering changes need you this week`;

  return (
    <div>
      {/* Full-Width Hero Band */}
      <HeroBand>
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--accent-text)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              <span>Active change control · {activeRole}</span>
            </div>
            <HeroHeadline
              text={headline}
              emphasizeWord="needs"
              secondaryWords={['engineering', 'changes', 'resolved']}
            />
            <p className="max-w-2xl text-[15px] leading-relaxed text-[var(--hero-text-2)]">
              {summary.openCount === 0 ? (
                'Every planned part replacement has been signed off or closed.'
              ) : summary.shortageUnits > 0 ? (
                <>
                  At the currently proposed dates,{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">
                    {formatQty(summary.shortageUnits)} units
                  </strong>{' '}
                  are missing and{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">
                    {formatRs(summary.moneyTiedUpRs)}
                  </strong>{' '}
                  is tied up in old stock we can&apos;t use elsewhere.
                </>
              ) : (
                <>
                  Open changes are running with zero expected shortages and{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">
                    {formatRs(summary.moneyTiedUpRs)}
                  </strong>{' '}
                  tied up in old stock.
                </>
              )}
            </p>
          </div>

          {featuredChange && (
            <div className="lg:col-span-5">
              <TransitionTimeline
                compact
                dataset={dataset}
                change={featuredChange}
                scenario={activeScenario}
              />
            </div>
          )}
        </div>
      </HeroBand>

      {/* Overlapping Content Cards (-mt-10 = 40px) */}
      <div className="relative z-10 mx-auto -mt-10 max-w-[1200px] space-y-8 px-4 pb-12 sm:px-6">
        {/* Overview Data Provenance Banner */}
        <section
          aria-label="Data provenance notice"
          className="ct-card flex flex-col gap-3 px-5 py-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <Database className="h-4 w-4 text-[var(--accent-text)] shrink-0" strokeWidth={1.75} />
            <span className="text-[var(--text)] font-medium">
              {isCustomData
                ? 'Workspace is using your uploaded CSV data with parameters calibrated from public sources.'
                : 'Demo uses illustrative scenario data with parameters calibrated from public sources.'}
            </span>
            <ProvenanceChip
              citationId={isCustomData ? 'custom_user_data' : 'illustrative_scenario'}
              onOpenCitation={onOpenCitation}
            />
            <ProvenanceChip citationId="usaid_scms" onOpenCitation={onOpenCitation} />
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('sources')}
              className="font-semibold text-[var(--accent-text)] hover:underline underline-offset-4 whitespace-nowrap"
            >
              Data &amp; Sources
            </button>
            {importPerm.allowed && (
              <button
                type="button"
                onClick={onOpenUseOwnData}
                className="ct-btn-secondary !h-8 px-3 text-xs whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Use your own data</span>
              </button>
            )}
          </div>
        </section>

        {/* 3 Big Summary KPI Cards */}
        <section aria-label="Open change summary" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="ct-card-lift p-6 min-w-0">
            <div className="text-[13px] font-medium text-[var(--text-2)]">
              Changes open
            </div>
            <div className="mt-2 font-display text-3xl md:text-4xl lg:text-5xl font-bold leading-none text-[var(--text)] whitespace-nowrap">
              <AnimatedNumber value={summary.openCount} />
            </div>
            <p className="mt-2 text-xs text-[var(--text-3)]">Active in 45-day plan</p>
          </div>

          <div className="ct-card-lift p-6 min-w-0">
            <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-[var(--text-2)]">
              <span className="truncate">Shortages expected</span>
              <FormulaTooltip
                ruleId="R-INV-01"
                plainText="Total units missing across open changes if we keep each proposed date."
                formula="Sum_t max(0, demand(t) - (opening(t) + receipts(t))) at proposed dates"
              />
            </div>
            <div
              className="mt-2 font-display text-3xl md:text-4xl lg:text-5xl font-bold leading-none whitespace-nowrap"
              style={{
                color: summary.shortageUnits > 0 ? 'var(--risk-text)' : 'var(--success-text)',
              }}
            >
              <AnimatedNumber value={summary.shortageUnits} formatter={formatQty} />
              <span className="ml-1.5 font-sans text-sm font-medium text-[var(--text-3)]">
                u
              </span>
            </div>
            <p className="mt-2 text-xs text-[var(--text-3)]">At proposed switch dates</p>
          </div>

          <div className="ct-card-lift p-6 min-w-0">
            <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-[var(--text-2)]">
              <span className="truncate">Money tied up</span>
              <FormulaTooltip
                ruleId="R-REUSE-01"
                plainText="Value of old stock we can't use elsewhere—this is exposure, not a realized write-off."
                formula="max(0, oldEnding(day 45) - postHorizonReuse) * oldPart.unitCost"
              />
            </div>
            <div className="mt-2 font-display text-3xl md:text-4xl lg:text-5xl font-bold leading-none text-[var(--secondary-accent-text)] whitespace-nowrap">
              <AnimatedNumber value={summary.moneyTiedUpRs} formatter={formatRs} />
            </div>
            <p className="mt-2 text-xs text-[var(--text-3)]">
              Old stock we can&apos;t use elsewhere
            </p>
          </div>
        </section>

        {/* Engineering Changes List */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-lg font-bold text-[var(--text)]">
                All engineering changes
              </h2>
              <ProvenanceChip
                citationId={isCustomData ? 'custom_user_data' : 'illustrative_scenario'}
                onOpenCitation={onOpenCitation}
              />
            </div>
            <div className="flex flex-wrap items-center gap-1 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-1">
              {['ALL', 'Under Analysis', 'Awaiting Approval', 'Escalated', 'Approved'].map((st) => {
                const label =
                  st === 'ALL'
                    ? 'All'
                    : st === 'Under Analysis'
                      ? 'In review'
                      : st === 'Awaiting Approval'
                        ? 'Waiting sign-off'
                        : st;
                const active = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                        : 'text-[var(--text-2)] hover:text-[var(--text)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredChanges.length === 0 ? (
            <EmptyState
              title="No changes match this filter"
              description="Show all changes or start a new engineering change."
              actionLabel="Show all changes"
              onAction={() => setStatusFilter('ALL')}
            />
          ) : (
            <div className="ct-card divide-y divide-[var(--border)] overflow-hidden">
              {filteredChanges.map((change: EngineeringChange, idx: number) => {
                const rec = recommendations[change.id];
                const isSelected = change.id === selectedChangeId;
                const product = dataset.products.find((p) => p.id === change.targetProductId);
                const pendingStep = change.approvals.find((a) => a.status === 'Pending');
                const needsMySignoff =
                  pendingStep?.role === activeRole && change.status === 'Awaiting Approval';
                const daysUntilTarget = diffDaysISO(
                  dataset.assumptions.planningDate,
                  change.proposedEffectiveDate
                );

                let summaryLine = '';
                if (rec?.escalation?.required) {
                  summaryLine = 'Rules conflict — escalation needed';
                } else if (rec?.recommended) {
                  summaryLine = `Recommended switch: ${formatWeekdayDisplayDate(
                    rec.recommended.config.effectiveDate
                  )} (saves ${formatRs(rec.deltas.totalCostSavedRs)} ${
                    isCustomData ? 'on uploaded scenario' : 'on illustrative scenarios'
                  })`;
                } else if (needsMySignoff) {
                  summaryLine = `Waiting for your sign-off (${activeRole})`;
                }

                return (
                  <motion.div
                    key={change.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, delay: Math.min(idx * 0.04, 0.24) }}
                    className={`flex flex-col gap-4 px-6 py-5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                      isSelected
                        ? 'bg-[var(--surface-raised)] ring-1 ring-inset ring-[var(--accent)]'
                        : 'hover:bg-[var(--surface-raised)]'
                    }`}
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2.5 text-xs text-[var(--text-2)]">
                        <span className="rounded bg-[var(--ink)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink-fg)]">
                          {change.id}
                        </span>
                        <span className="font-mono font-medium text-[var(--text)]">
                          {change.oldPartId} → {change.newPartId}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{product?.name ?? change.targetProductId}</span>
                      </div>

                      <p className="font-display text-lg font-semibold text-[var(--text)]">
                        {change.title}
                      </p>

                      <div className="flex flex-wrap items-center gap-2.5 pt-0.5 text-xs text-[var(--text-2)]">
                        <StatusTag status={change.status} />
                        {rec && (
                          <RiskBadge
                            risk={rec.baseline.riskLevel}
                            feasible={!rec.escalation?.required}
                          />
                        )}
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-2)]">
                          <Clock className="h-3.5 w-3.5 text-[var(--text-3)]" strokeWidth={1.5} />
                          {daysUntilTarget >= 0
                            ? `Due in ${daysUntilTarget}d (${formatWeekdayDisplayDate(
                                change.proposedEffectiveDate
                              )})`
                            : `Target ${formatWeekdayDisplayDate(change.proposedEffectiveDate)}`}
                        </span>
                        {summaryLine && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[var(--text)]">
                              {summaryLine}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectChange(change.id);
                        onNavigate('impact');
                      }}
                      className="ct-btn-secondary !h-10 !px-3.5 text-xs self-start sm:self-center shrink-0"
                    >
                      <span>Open</span>
                      <span className="ct-sec-arrow-box">
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                      </span>
                    </button>
                  </motion.div>
                );
              })}
            </div>
          )}
        </section>

        {/* Single Primary CTA + Text Link */}
        <footer className="flex flex-wrap items-center gap-6 pt-2">
          {createPerm.allowed ? (
            <button type="button" onClick={() => onNavigate('intake')} className="ct-btn-primary">
              <span>Start a new change</span>
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
          ) : (
            <LockWobbleHint
              label="Start a new change"
              reason={createPerm.reason}
              className="!h-11 !px-4 !text-sm"
            />
          )}

          <button
            type="button"
            onClick={onStartDemo}
            className="text-sm font-medium text-[var(--text-2)] hover:text-[var(--text)] underline-offset-4 hover:underline transition-colors"
          >
            Try the demo
          </button>
        </footer>
      </div>
    </div>
  );
}
