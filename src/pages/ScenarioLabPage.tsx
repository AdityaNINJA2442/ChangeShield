import React, { useMemo, useRef, useState } from 'react';
import { ArrowRight, BookmarkPlus, Check, CheckCircle2 } from 'lucide-react';
import { runAiWhatIf, type AiAuditCallback, type AiError } from '../ai/client';
import { findZeroObsolescenceDate } from '../engine/optimizer';
import {
  diffDaysISO,
  formatDisplayDate,
  formatShortDate,
  formatWeekdayDisplayDate,
  formatWeekdayShortDate,
} from '../lib/dates';
import { formatPct, formatQty, formatRs } from '../lib/format';
import { usePermission } from '../lib/roles';
import { EvidenceDrawer, type EvidenceItem } from '../components/EvidenceDrawer';
import { ProvenanceChip } from '../components/Provenance';
import type { ProvenanceCitationId } from '../data/provenance';
import {
  AiBadge,
  AiNotice,
  AiThinkingDots,
  AnimatedCheckmark,
  AnimatedNumber,
  Disclosure,
  HeroBand,
  HeroHeadline,
  InlineNotice,
  LockWobbleHint,
} from '../components/ui';
import { CostHeatTrackSlider } from '../components/visuals/CostHeatTrackSlider';
import { OldStockFlowBand } from '../components/visuals/OldStockFlowBand';
import { TransitionTimeline } from '../components/visuals/TransitionTimeline';
import type { NavTab } from './CommandCenterPage';
import type {
  DelayCurvePoint,
  DispositionOption,
  EngineeringChange,
  POActionType,
  PinnedScenario,
  PurchaseOrder,
  Recommendation,
  ScenarioConfig,
  ScenarioResult,
  WhatIfOverrides,
  WorkspaceDataset,
} from '../types';

export function ScenarioLabPage({
  dataset,
  change,
  activeConfig,
  activeResult,
  recommendation,
  delayCurve,
  pinnedScenarios,
  confirmedPoIds = [],
  aiAvailable,
  isCustomData = false,
  onUpdateConfig,
  onApplyWhatIf,
  onClearWhatIf,
  onPinScenario,
  onConfirmPo,
  onNavigate,
  onOpenSettings,
  onOpenCitation,
  onAudit,
}: {
  dataset: WorkspaceDataset;
  change: EngineeringChange;
  activeConfig: ScenarioConfig;
  activeResult: ScenarioResult;
  recommendation: Recommendation;
  delayCurve: DelayCurvePoint[];
  pinnedScenarios: PinnedScenario[];
  confirmedPoIds?: string[];
  aiAvailable: boolean;
  isCustomData?: boolean;
  onUpdateConfig: (next: ScenarioConfig) => void;
  onApplyWhatIf: (overrides: WhatIfOverrides) => void;
  onClearWhatIf: () => void;
  onPinScenario: (label: string, cfg: ScenarioConfig) => void;
  onConfirmPo?: (po: PurchaseOrder) => void;
  onNavigate: (tab: NavTab) => void;
  onOpenSettings?: () => void;
  onOpenCitation: (citationId: ProvenanceCitationId) => void;
  onAudit: AiAuditCallback;
}) {
  const scenarioPerm = usePermission('run_scenario');
  const confirmPoPerm = usePermission('confirm_po');

  const [whatIfInput, setWhatIfInput] = useState('');
  const [whatIfLoading, setWhatIfLoading] = useState(false);
  const [whatIfFeedback, setWhatIfFeedback] = useState<
    | { kind: 'info' | 'warning'; text: string; badgeLabel?: string }
    | { kind: 'ai_error'; error: AiError }
    | null
  >(null);
  const [zeroObsNotice, setZeroObsNotice] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<EvidenceItem | null>(null);
  const whatIfInFlightRef = useRef(false);

  const relevantOldPos = dataset.purchaseOrders.filter((p) => p.partId === change.oldPartId);
  const altSuppliers = dataset.supplierParts.filter(
    (sp) => sp.partId === change.newPartId && sp.approvalStatus !== 'Restricted'
  );
  const conditionalAlt = altSuppliers.find((sp) => sp.approvalStatus === 'Conditional');

  const handleSelectDate = (nextDate: string) => {
    setZeroObsNotice(null);
    onUpdateConfig({ ...activeConfig, effectiveDate: nextDate, effectivityMode: 'HardDate' });
  };

  const handleZeroObsolescence = () => {
    const zo = findZeroObsolescenceDate(
      dataset,
      change,
      dataset.assumptions,
      activeConfig.whatIfOverrides
    );
    setZeroObsNotice(
      zo.found
        ? `Best date with nothing left over: ${formatWeekdayDisplayDate(zo.date!)} — ${zo.reason}`
        : `Closest option: ${zo.reason}`
    );
    onUpdateConfig(zo.bestCompromise.config);
  };

  const handleWhatIfSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = whatIfInput.trim();
    if (!q || whatIfLoading || whatIfInFlightRef.current) return;
    whatIfInFlightRef.current = true;
    setWhatIfLoading(true);
    setWhatIfFeedback(null);

    try {
      const res = await runAiWhatIf(q, dataset, onAudit);

      if (!res.ok) {
        setWhatIfFeedback({ kind: 'ai_error', error: res.error });
        return;
      }

      const parsed = res.data;
      if (!parsed.mapped) {
        setWhatIfFeedback({
          kind: 'warning',
          text:
            parsed.clarificationMessage ||
            'Could not understand that test. Try "Supplier B slips 10 days" or "Demand rises 14%".',
          badgeLabel: res.source === 'ai' ? 'AI-assisted' : undefined,
        });
        return;
      }

      const overrides: WhatIfOverrides = {
        label: parsed.summary || q,
        supplierSlipDays:
          parsed.supplierId && parsed.slipDays
            ? { [parsed.supplierId]: parsed.slipDays }
            : undefined,
        demandMultiplierPct: parsed.demandMultiplierPct ?? undefined,
        forcedCancelledPoIds: parsed.cancelPoIds?.length ? parsed.cancelPoIds : undefined,
      };
      onApplyWhatIf(overrides);
      setWhatIfInput('');
      setWhatIfFeedback({
        kind: 'info',
        text: `Testing: ${overrides.label}`,
        badgeLabel:
          res.source === 'ai'
            ? 'AI-assisted'
            : res.source === 'saved'
              ? 'AI-assisted (saved)'
              : undefined,
      });
    } finally {
      setWhatIfLoading(false);
      whatIfInFlightRef.current = false;
    }
  };

  const handleUseRecommendedPlan = () => {
    if (recommendation.recommended) {
      onUpdateConfig(recommendation.recommended.config);
    }
    onNavigate('approval');
  };

  const rec = recommendation.recommended;
  const escalation = recommendation.escalation;

  const planChecklist = useMemo(() => {
    if (!rec) return [];
    const items: Array<{
      id: string;
      text: string;
      detail: string;
      evidence: EvidenceItem;
    }> = [];

    items.push({
      id: 'switch-date',
      text: `Switch on ${formatWeekdayDisplayDate(rec.config.effectiveDate)}`,
      detail: `${
        diffDaysISO(change.proposedEffectiveDate, rec.config.effectiveDate) >= 0 ? '+' : ''
      }${diffDaysISO(change.proposedEffectiveDate, rec.config.effectiveDate)} days from proposed date`,
      evidence: {
        title: 'Recommended switch date',
        plainExplanation: `Moving the switch to ${formatWeekdayDisplayDate(
          rec.config.effectiveDate
        )} gives the new part enough time to arrive while letting assembly lines use up old stock.`,
        formula:
          'Minimize totalCost = strandedCarrying + shortagePenalty + procurementPremium + cancelFee + expediteCost - recovery',
        rules: rec.firedRules.filter((r) =>
          ['R-CON-01', 'R-CON-04', 'R-SUP-03'].includes(r.ruleId)
        ),
      },
    });

    const changedPos = relevantOldPos.filter((po) => {
      const act = rec.config.poActions[po.id] ?? 'keep';
      return act !== 'keep';
    });

    if (changedPos.length > 0) {
      for (const po of changedPos) {
        const act = rec.config.poActions[po.id];
        const actWord =
          act === 'cancel'
            ? 'Cancel'
            : act === 'reduce_50pct'
              ? 'Reduce 50%'
              : act === 'push_out_7d'
                ? 'Push out 7 days'
                : 'Push out 14 days';
        items.push({
          id: `po-${po.id}`,
          text: `${actWord} ${po.id} (${formatQty(po.qty)} units)`,
          detail:
            po.cancellationFeePct === 0
              ? 'Free cancellation within notice window'
              : `${po.cancellationFeePct}% fee applies`,
          evidence: {
            title: `Purchase order ${po.id}`,
            plainExplanation: `${po.id} is for the old part (${po.partId}) and arrives after we need it. Adjusting it prevents excess leftover inventory.`,
            rules: rec.firedRules.filter((r) => r.ruleId.startsWith('R-PO') || r.ruleId === 'R-CON-03'),
          },
        });
      }
    } else {
      items.push({
        id: 'po-keep',
        text: 'Keep open purchase orders as scheduled',
        detail: 'No PO cancellations needed',
        evidence: {
          title: 'Open purchase orders',
          plainExplanation:
            'Existing purchase orders align with consumption before and after the switch.',
          rules: rec.firedRules.filter((r) => r.ruleId.startsWith('R-PO')),
        },
      });
    }

    const totalReused =
      rec.reuse.reusableOtherProductsInHorizon +
      rec.reuse.reusableSparesInHorizon +
      rec.reuse.eligiblePostHorizonReuse;

    if (totalReused > 0) {
      items.push({
        id: 'reuse',
        text: `Reuse ${formatQty(totalReused)} old units elsewhere`,
        detail: `${formatQty(rec.reuse.trulyStrandedQty)} units left unused`,
        evidence: {
          title: 'Old stock reuse',
          plainExplanation: `${formatQty(
            rec.reuse.reusableOtherProductsInHorizon
          )} units go to other products, ${formatQty(
            rec.reuse.reusableSparesInHorizon
          )} to service spares, and ${formatQty(
            rec.reuse.eligiblePostHorizonReuse
          )} are used shortly after the 45-day window.`,
          formula: 'netStranded = max(0, oldEnding(day 45) - postHorizonReuse)',
          rules: rec.firedRules.filter(
            (r) => r.ruleId.startsWith('R-REUSE') || r.ruleId === 'R-INV-02'
          ),
        },
      });
    }

    items.push({
      id: 'shortage',
      text:
        rec.totalShortageUnits === 0
          ? 'Zero line shortages across 45 days'
          : `${formatQty(rec.totalShortageUnits)} shortage units`,
      detail: `Supplier on-time chance: ${formatPct(rec.monteCarlo.onTimeProbability)}`,
      evidence: {
        title: 'Production continuity',
        plainExplanation:
          'Every working day across the 45-day plan has enough stock on hand to meet daily assembly build demand.',
        formula: 'dailyShortage(t) = max(0, demand(t) - (opening(t) + receipts(t)))',
        rules: rec.firedRules,
      },
    });

    return items;
  }, [rec, change.proposedEffectiveDate, relevantOldPos]);

  const comparisonRows = [
    { label: 'Original date', res: recommendation.baseline },
    ...(rec
      ? [{ label: 'Recommended plan', res: rec }]
      : escalation
        ? [{ label: 'Closest option (blocked)', res: escalation.nearestFeasiblePlan }]
        : []),
    { label: 'Selected on slider', res: activeResult },
  ];

  return (
    <div>
      {/* Hero Band with 3 Live Animated Numbers */}
      <HeroBand>
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="space-y-3 min-w-0 lg:col-span-5">
            <div className="font-mono text-xs uppercase tracking-wider text-[var(--accent-text)]">
              Step 3 · Plan &amp; switch timing · {change.id}
            </div>
            <HeroHeadline
              text="When should we switch?"
              emphasizeWord="switch?"
              secondaryWords={['When']}
            />
            <p className="text-[15px] leading-relaxed text-[var(--hero-text-2)]">
              {escalation?.required ? (
                <>
                  No date meets every rule we can&apos;t break — this change needs escalation to{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">
                    {escalation.requiredOwners.join(' & ')}
                  </strong>
                  .
                </>
              ) : rec ? (
                <>
                  Switching on{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">
                    {formatWeekdayShortDate(rec.config.effectiveDate)}
                  </strong>{' '}
                  avoids{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">
                    {formatQty(recommendation.deltas.shortageUnitsAvoided)} shortages
                  </strong>{' '}
                  and saves{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">
                    {formatRs(recommendation.deltas.totalCostSavedRs)}
                  </strong>{' '}
                  {isCustomData ? 'on your uploaded scenario' : 'on illustrative scenarios'} compared
                  to {formatShortDate(change.proposedEffectiveDate)}.
                </>
              ) : (
                <>
                  Switching on{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">
                    {formatWeekdayShortDate(activeConfig.effectiveDate)}
                  </strong>{' '}
                  leaves {formatQty(activeResult.totalShortageUnits)} missing units and{' '}
                  {formatRs(activeResult.reuse.trulyStrandedExposureRs)} tied up.
                </>
              )}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
              <span
                className="inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 font-medium"
                style={{
                  backgroundColor: activeResult.feasible
                    ? 'var(--success-tint)'
                    : 'var(--risk-tint)',
                  color: activeResult.feasible ? 'var(--success-text)' : 'var(--risk-text)',
                }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: activeResult.feasible ? 'var(--success)' : 'var(--risk)',
                  }}
                />
                {activeResult.feasible
                  ? 'Passes every rule we can’t break'
                  : 'Breaks one or more rules we can’t break'}
              </span>

              {!activeResult.feasible && (
                <button
                  type="button"
                  onClick={() =>
                    setEvidence({
                      title: `Rules checked for ${formatShortDate(activeConfig.effectiveDate)}`,
                      plainExplanation:
                        'This switch date violates at least one rule we cannot break.',
                      rules: activeResult.violatedConstraints,
                    })
                  }
                  className="font-medium text-[var(--accent-text)] underline underline-offset-4"
                >
                  Why?
                </button>
              )}
            </div>
          </div>

          {/* 3 Live Animated Hero Numbers */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-7 min-w-0">
            <div className="ct-hero-card p-4 min-w-0">
              <div className="text-xs text-[var(--hero-text-2)]">Shortage</div>
              <div
                className="mt-2 font-display text-3xl xl:text-4xl font-bold leading-none whitespace-nowrap"
                style={{
                  color: activeResult.totalShortageUnits > 0 ? 'var(--risk-text)' : 'var(--success-text)',
                }}
              >
                <AnimatedNumber value={activeResult.totalShortageUnits} formatter={formatQty} />
                <span className="ml-1 font-sans text-xs font-normal text-[var(--hero-text-2)]">u</span>
              </div>
              <div className="mt-1.5 text-[11px] text-[var(--hero-text-3)]">
                On-time: {formatPct(activeResult.monteCarlo.onTimeProbability)}
              </div>
            </div>

            <div className="ct-hero-card p-4 min-w-0">
              <div className="text-xs text-[var(--hero-text-2)]">Left over</div>
              <div className="mt-2 font-display text-3xl xl:text-4xl font-bold leading-none text-[var(--hero-text)] whitespace-nowrap">
                <AnimatedNumber
                  value={activeResult.reuse.trulyStrandedQty}
                  formatter={formatQty}
                />
                <span className="ml-1 font-sans text-xs font-normal text-[var(--hero-text-2)]">u</span>
              </div>
              <div className="mt-1.5 text-[11px] text-[var(--hero-text-3)]">
                Old stock unused
              </div>
            </div>

            <div className="ct-hero-card p-4 min-w-0">
              <div className="text-xs text-[var(--hero-text-2)]">Money tied up</div>
              <div className="mt-2 font-display text-2xl sm:text-3xl xl:text-4xl font-bold leading-none text-[var(--hero-accent)] whitespace-nowrap">
                <AnimatedNumber
                  value={activeResult.reuse.trulyStrandedExposureRs}
                  formatter={formatRs}
                />
              </div>
              <div className="mt-1.5 text-[11px] text-[var(--hero-text-3)]">Exposure, not loss</div>
            </div>
          </div>
        </div>
      </HeroBand>

      {/* Overlapping Workspace (-mt-10) */}
      <div className="relative z-10 mx-auto -mt-10 max-w-[1200px] space-y-6 px-4 pb-12 sm:px-6">
        {escalation?.required && (
          <div
            className="ct-card flex flex-wrap items-center justify-between gap-4 p-4"
            style={{
              backgroundColor: 'var(--risk-tint)',
              borderColor: 'var(--risk)',
            }}
          >
            <div className="space-y-1">
              <p className="text-sm font-semibold" style={{ color: 'var(--risk-text)' }}>
                Rules we can&apos;t break conflict on every allowed date
              </p>
              <p className="text-xs text-[var(--text)]">{escalation.summary}</p>
            </div>
            <button
              type="button"
              onClick={() =>
                setEvidence({
                  title: 'Why no date fits the rules',
                  plainExplanation: escalation.summary,
                  rules: escalation.conflictingConstraints,
                })
              }
              className="text-xs font-semibold underline underline-offset-4"
              style={{ color: 'var(--risk-text)' }}
            >
              Why?
            </button>
          </div>
        )}

        {/* Main 2-Column Layout: 8 Cols Left (S1 + S2 + Accordions), 4 Cols Sticky Right */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <div className="min-w-0 space-y-6 lg:col-span-8">
            {/* S1: Cost-by-Date Heat Track Slider + Compact Controls */}
            <section className="ct-card p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-3)]">
                  Scenario inputs &amp; delay risk calibration
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <ProvenanceChip
                    citationId={isCustomData ? 'custom_user_data' : 'illustrative_scenario'}
                    onOpenCitation={onOpenCitation}
                  />
                  <ProvenanceChip citationId="usaid_scms" onOpenCitation={onOpenCitation} />
                </div>
              </div>

              {!scenarioPerm.allowed && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2.5 text-xs text-[var(--text-2)]">
                  <span>View-only mode · {scenarioPerm.reason}</span>
                  <LockWobbleHint label="Scenario controls locked" reason={scenarioPerm.reason} />
                </div>
              )}

              <CostHeatTrackSlider
                change={change}
                delayCurve={delayCurve}
                selectedDate={activeConfig.effectiveDate}
                recommendedDate={rec?.config.effectiveDate}
                disabled={!scenarioPerm.allowed}
                onSelectDate={handleSelectDate}
              />

              <div className="space-y-3 border-t border-[var(--border)] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!scenarioPerm.allowed}
                      onClick={handleZeroObsolescence}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      Find best date with nothing left over
                    </button>

                    <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-0.5">
                      {(['HardDate', 'UseUp'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          disabled={!scenarioPerm.allowed || (change.mandatory && mode === 'UseUp')}
                          onClick={() => onUpdateConfig({ ...activeConfig, effectivityMode: mode })}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-40 ${
                            activeConfig.effectivityMode === mode
                              ? 'bg-[var(--ink)] text-[var(--ink-fg)] dark:bg-[var(--accent)] dark:text-[var(--accent-fg)]'
                              : 'text-[var(--text-2)] hover:text-[var(--text)]'
                          }`}
                        >
                          {mode === 'HardDate' ? 'Hard date' : 'Use-up'}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={!scenarioPerm.allowed}
                      onClick={() =>
                        onPinScenario(
                          `Pinned ${formatShortDate(activeConfig.effectiveDate)}`,
                          activeConfig
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-2)] hover:border-[var(--border-strong)] hover:text-[var(--text)] disabled:opacity-50 transition-colors"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Pin</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      disabled={!scenarioPerm.allowed}
                      onClick={() => {
                        onApplyWhatIf({
                          supplierSlipDays: { 'SUP-B': 10 },
                          label: 'Supplier B slips 10 days',
                        });
                        setWhatIfFeedback({
                          kind: 'info',
                          text: 'Testing: Supplier B delayed by 10 days.',
                        });
                      }}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1 text-xs font-medium text-[var(--text-2)] hover:border-[var(--border-strong)] hover:text-[var(--text)] disabled:opacity-50"
                    >
                      Test: Supplier B +10d
                    </button>
                    <button
                      type="button"
                      disabled={!scenarioPerm.allowed}
                      onClick={() => {
                        onApplyWhatIf({
                          demandMultiplierPct: 15,
                          label: 'Demand rises +15%',
                        });
                        setWhatIfFeedback({
                          kind: 'info',
                          text: 'Testing: Daily demand +15%.',
                        });
                      }}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1 text-xs font-medium text-[var(--text-2)] hover:border-[var(--border-strong)] hover:text-[var(--text)] disabled:opacity-50"
                    >
                      Test: Demand +15%
                    </button>
                    {activeConfig.whatIfOverrides && scenarioPerm.allowed && (
                      <button
                        type="button"
                        onClick={() => {
                          onClearWhatIf();
                          setWhatIfFeedback(null);
                        }}
                        className="text-xs font-semibold underline underline-offset-4"
                        style={{ color: 'var(--risk-text)' }}
                      >
                        Clear stress test
                      </button>
                    )}
                  </div>
                </div>

                <form onSubmit={handleWhatIfSubmit} className="flex flex-wrap items-center gap-2 min-w-0">
                  <input
                    type="text"
                    value={whatIfInput}
                    onChange={(e) => setWhatIfInput(e.target.value)}
                    disabled={!scenarioPerm.allowed || whatIfLoading}
                    placeholder='Test a what-if: "Supplier B slips 10 days" or "Demand rises 14%"'
                    className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5 text-xs text-[var(--text)] placeholder-[var(--text-3)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={!scenarioPerm.allowed || whatIfLoading || !whatIfInput.trim()}
                    className="ct-btn-secondary !h-8 px-3 text-xs"
                  >
                    {whatIfLoading ? <AiThinkingDots label="Testing" /> : 'Test'}
                  </button>
                  {aiAvailable && <AiBadge />}
                </form>

                {whatIfFeedback?.kind === 'ai_error' && (
                  <AiNotice error={whatIfFeedback.error} onOpenSettings={onOpenSettings} />
                )}

                {whatIfFeedback && whatIfFeedback.kind !== 'ai_error' && (
                  <div className="space-y-2 min-w-0">
                    <InlineNotice
                      variant={whatIfFeedback.kind}
                      message={whatIfFeedback.text}
                    />
                    {whatIfFeedback.badgeLabel && (
                      <div>
                        <AiBadge label={whatIfFeedback.badgeLabel} />
                      </div>
                    )}
                  </div>
                )}

                {!whatIfFeedback && zeroObsNotice && (
                  <InlineNotice variant="info" message={zeroObsNotice} />
                )}
              </div>
            </section>

            {/* S2: 4-Lane Transition Timeline */}
            <section className="ct-card p-6">
              <TransitionTimeline dataset={dataset} change={change} scenario={activeResult} />
            </section>

            {/* Collapsed Accordion: PO Actions, Expedite, Alt Supplier, Disposition + S3 Flow Band */}
            <Disclosure
              title="Adjust purchase orders & disposal"
              subtitle="Fine-tune open POs, rush shipping, or leftover stock recovery"
            >
              <div className="space-y-6">
                <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <OldStockFlowBand change={change} scenario={activeResult} />
                </div>

                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">
                    Old-part purchase orders
                  </h4>
                  <div className="mt-2.5 divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
                    {relevantOldPos.map((po) => {
                      const currentAct = activeConfig.poActions[po.id] ?? 'keep';
                      const disabledCancel = !po.cancellable || po.status === 'InTransit';
                      const isConfirmed = confirmedPoIds.includes(po.id);
                      return (
                        <div
                          key={po.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs"
                        >
                          <div>
                            <span className="font-mono font-semibold text-[var(--text)]">
                              {po.id}
                            </span>
                            <span className="mx-2 text-[var(--text-3)]">·</span>
                            <span className="font-mono text-[var(--text-2)]">
                              {formatQty(po.qty)} u
                            </span>
                            <span className="mx-2 text-[var(--text-3)]">·</span>
                            <span className="text-[var(--text-2)]">
                              Due {formatShortDate(po.dueDate)} ({po.status})
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              aria-label={`Action for ${po.id}`}
                              disabled={!scenarioPerm.allowed}
                              value={currentAct}
                              onChange={(e) =>
                                onUpdateConfig({
                                  ...activeConfig,
                                  poActions: {
                                    ...activeConfig.poActions,
                                    [po.id]: e.target.value as POActionType,
                                  },
                                })
                              }
                              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-50"
                            >
                              <option value="keep">Keep as scheduled</option>
                              <option value="cancel" disabled={disabledCancel}>
                                Cancel ({po.cancellationFeePct}% fee{disabledCancel ? ' — locked' : ''})
                              </option>
                              <option value="reduce_50pct" disabled={disabledCancel}>
                                Reduce 50% ({po.cancellationFeePct}% fee)
                              </option>
                              <option value="push_out_7d">Push out +7 days</option>
                              <option value="push_out_14d">Push out +14 days</option>
                            </select>

                            {isConfirmed ? (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--success-tint)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--success-text)]">
                                <AnimatedCheckmark size={12} color="var(--success-text)" />
                                <span>Confirmed</span>
                              </span>
                            ) : confirmPoPerm.allowed && onConfirmPo ? (
                              <button
                                type="button"
                                onClick={() => onConfirmPo(po)}
                                className="ct-btn-ghost px-2.5 py-1.5 text-xs"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" strokeWidth={1.75} />
                                <span>Confirm with supplier</span>
                              </button>
                            ) : (
                              <LockWobbleHint
                                label="Confirm with supplier"
                                reason={confirmPoPerm.reason}
                                className="!py-1.5 !text-[11px]"
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--text)]">
                        Rush new-part delivery
                      </span>
                      <span className="font-mono text-[var(--text-2)]">
                        -{activeConfig.expediteNewPoDays}d (
                        {formatRs(
                          activeConfig.expediteNewPoDays * dataset.assumptions.expediteCostPerDay
                        )}
                        )
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={5}
                      value={activeConfig.expediteNewPoDays}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...activeConfig,
                          expediteNewPoDays: Number(e.target.value),
                        })
                      }
                      className="ct-slider mt-3 w-full"
                    />
                  </div>

                  <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
                    <label className="block font-semibold text-[var(--text)]">
                      Backup supplier order ({conditionalAlt?.supplierId ?? 'None'})
                    </label>
                    <select
                      disabled={!conditionalAlt}
                      value={activeConfig.altSupplierOrderQty}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...activeConfig,
                          altSupplierOrderQty: Number(e.target.value),
                          altSupplierId:
                            Number(e.target.value) > 0 ? conditionalAlt?.supplierId : undefined,
                        })
                      }
                      className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--text)] disabled:opacity-40 focus:border-[var(--accent)] focus:outline-none"
                    >
                      <option value={0}>0 units (primary supplier only)</option>
                      <option value={600}>
                        600 units (+{conditionalAlt?.priceDeltaPct ?? 0}% price)
                      </option>
                      <option value={1200}>
                        1,200 units (+{conditionalAlt?.priceDeltaPct ?? 0}% price)
                      </option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold uppercase tracking-wide text-[var(--text-3)]">
                      What to do with leftover old stock
                    </span>
                    <span className="font-mono text-[var(--text-2)]">
                      Net exposure after recovery:{' '}
                      <strong className="text-[var(--text)]">
                        {formatRs(activeResult.reuse.netExposureAfterDispositionRs)}
                      </strong>
                    </span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {(
                      [
                        ['return_to_vendor', 'Return to vendor'],
                        ['service_spares', 'Service spares'],
                        ['rework', 'Rework / modify'],
                        ['scrap', 'Scrap salvage'],
                      ] as Array<[DispositionOption, string]>
                    ).map(([key, label]) => {
                      const selected = activeConfig.dispositionOption === key;
                      const pct = dataset.assumptions.dispositionRecoveryPct[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => onUpdateConfig({ ...activeConfig, dispositionOption: key })}
                          className={`rounded-lg border p-3 text-left text-xs transition-colors ${
                            selected
                              ? 'border-[var(--accent)] bg-[var(--accent-tint)] text-[var(--text)] ring-1 ring-[var(--accent)]'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div className="font-semibold">{label}</div>
                          <div className="mt-1 font-mono text-[11px] text-[var(--accent-text)]">
                            {pct}% recovery
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </Disclosure>

            {/* Collapsed Compare Plans Accordion */}
            <Disclosure title="Compare plans" subtitle="Original date vs recommended vs selected">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-xs text-[var(--text-3)]">
                      <th className="py-2.5 pr-4 font-medium">Plan</th>
                      <th className="px-4 py-2.5 font-medium">Switch date</th>
                      <th className="px-4 py-2.5 font-medium text-right">Shortage</th>
                      <th className="px-4 py-2.5 font-medium text-right">Money tied up</th>
                      <th className="py-2.5 pl-4 font-medium text-right">Total cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {comparisonRows.map((row) => (
                      <tr key={row.label}>
                        <td className="py-3 pr-4 font-medium text-[var(--text)]">
                          {row.label}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[var(--text-2)]">
                          {formatDisplayDate(row.res.config.effectiveDate)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[var(--text)]">
                          {formatQty(row.res.totalShortageUnits)} u
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[var(--text)]">
                          {formatRs(row.res.reuse.trulyStrandedExposureRs)}
                        </td>
                        <td className="py-3 pl-4 text-right font-mono font-semibold tabular-nums text-[var(--text)]">
                          {formatRs(row.res.totalCost)}
                        </td>
                      </tr>
                    ))}
                    {pinnedScenarios
                      .filter((p) => p.changeId === change.id)
                      .map((pin) => (
                        <tr key={pin.id}>
                          <td className="py-3 pr-4 text-[var(--text-2)]">{pin.label}</td>
                          <td className="px-4 py-3 font-mono text-xs text-[var(--text-2)]">
                            {formatDisplayDate(pin.config.effectiveDate)}
                          </td>
                          <td className="py-3 pl-4 text-right" colSpan={3}>
                            <button
                              type="button"
                              onClick={() => onUpdateConfig(pin.config)}
                              className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
                            >
                              Load pinned plan
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </Disclosure>
          </div>

          {/* Right Sticky Recommended Plan Card */}
          <aside className="ct-card min-w-0 overflow-hidden border-t-[3px] border-t-[var(--accent)] p-6 space-y-5 lg:col-span-4 lg:sticky lg:top-20">
            {rec ? (
              <>
                <div>
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                    Recommended plan
                  </span>
                  <h2 className="mt-1 font-display text-2xl font-bold text-[var(--text)]">
                    {formatWeekdayDisplayDate(rec.config.effectiveDate)}
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-2)]">
                    Modeled savings{' '}
                    <strong className="font-mono text-[var(--text)]">
                      {formatRs(recommendation.deltas.totalCostSavedRs)}
                    </strong>{' '}
                    {isCustomData ? 'on uploaded scenario' : 'on illustrative scenarios'} vs{' '}
                    {formatShortDate(change.proposedEffectiveDate)}
                  </p>
                </div>

                <ul className="space-y-3 border-t border-[var(--border)] pt-4">
                  {planChecklist.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-3 text-xs">
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--success-tint)] text-[var(--success-text)] shrink-0">
                          <Check className="h-3 w-3" strokeWidth={2.5} />
                        </span>
                        <div>
                          <div className="font-semibold text-[var(--text)]">
                            {item.text}
                          </div>
                          <div className="text-[var(--text-2)]">{item.detail}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEvidence(item.evidence)}
                        className="text-[11px] font-medium text-[var(--text-2)] hover:text-[var(--text)] underline underline-offset-4 shrink-0"
                      >
                        Why?
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="space-y-2.5 border-t border-[var(--border)] pt-4">
                  <button
                    type="button"
                    onClick={handleUseRecommendedPlan}
                    className="ct-btn-primary w-full"
                  >
                    <span>Use this plan</span>
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </button>

                  <div className="flex flex-col items-center gap-1.5 pt-1 text-xs">
                    {activeConfig.effectiveDate !== rec.config.effectiveDate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('approval')}
                        className="text-[var(--text-2)] hover:text-[var(--text)] underline-offset-4 hover:underline"
                      >
                        Keep {formatShortDate(activeConfig.effectiveDate)} instead and continue
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigate('suppliers')}
                      className="text-[var(--text-2)] hover:text-[var(--text)] underline-offset-4 hover:underline"
                    >
                      Check supplier delivery risk
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <span
                    className="font-mono text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--risk-text)' }}
                  >
                    Action needed
                  </span>
                  <h2 className="mt-1 font-display text-2xl font-bold text-[var(--text)]">
                    Escalation required
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-2)]">
                    No date satisfies both the fixed target date and zero line shortage. Send this
                    to {escalation?.requiredOwners.join(' & ')} to resolve.
                  </p>
                </div>

                <div className="space-y-2 border-t border-[var(--border)] pt-4 text-xs">
                  {escalation?.conflictingConstraints.map((c) => (
                    <div key={c.ruleId} className="flex items-start justify-between gap-2">
                      <span className="text-[var(--text)]">{c.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setEvidence({
                            title: c.name,
                            plainExplanation: c.inputsSummary,
                            rules: [c],
                          })
                        }
                        className="text-[11px] font-semibold underline underline-offset-4 shrink-0"
                        style={{ color: 'var(--risk-text)' }}
                      >
                        Why?
                      </button>
                    </div>
                  ))}
                </div>

                <div className="border-t border-[var(--border)] pt-4">
                  <button
                    type="button"
                    onClick={() => onNavigate('approval')}
                    className="ct-btn-primary w-full"
                  >
                    <span>Escalate to {escalation?.requiredOwners.join(' & ') ?? 'owners'}</span>
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </button>
                </div>
              </>
            )}
          </aside>
        </div>
      </div>

      <EvidenceDrawer
        open={Boolean(evidence)}
        evidence={evidence}
        onClose={() => setEvidence(null)}
      />
    </div>
  );
}
