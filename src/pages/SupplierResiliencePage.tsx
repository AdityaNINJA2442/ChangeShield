import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { ProvenanceChip } from '../components/Provenance';
import type { ProvenanceCitationId } from '../data/provenance';
import { runSupplierMonteCarlo } from '../engine/monteCarlo';
import { formatShortDate, formatWeekdayDisplayDate } from '../lib/dates';
import { formatPct, formatQty, formatRs } from '../lib/format';
import { usePermission } from '../lib/roles';
import {
  AnimatedCheckmark,
  Disclosure,
  FormulaTooltip,
  HeroBand,
  HeroHeadline,
  LockWobbleHint,
} from '../components/ui';
import { DeliveryRiskGauge } from '../components/visuals/DeliveryRiskGauge';
import type { NavTab } from './CommandCenterPage';
import type {
  EngineeringChange,
  PurchaseOrder,
  ScenarioConfig,
  ScenarioResult,
  WorkspaceDataset,
} from '../types';

export function SupplierResiliencePage({
  dataset,
  change,
  activeConfig,
  activeResult,
  confirmedPoIds = [],
  isCustomData = false,
  onConfirmPo,
  onUpdateConfig,
  onNavigate,
  onOpenCitation,
}: {
  dataset: WorkspaceDataset;
  change: EngineeringChange;
  activeConfig: ScenarioConfig;
  activeResult: ScenarioResult;
  confirmedPoIds?: string[];
  isCustomData?: boolean;
  onConfirmPo?: (po: PurchaseOrder) => void;
  onUpdateConfig: (next: ScenarioConfig) => void;
  onNavigate: (tab: NavTab) => void;
  onOpenCitation: (citationId: ProvenanceCitationId) => void;
}) {
  const scenarioPerm = usePermission('run_scenario');
  const confirmPoPerm = usePermission('confirm_po');
  const relevantPos = dataset.purchaseOrders.filter(
    (p) => (p.partId === change.oldPartId || p.partId === change.newPartId) && p.status !== 'Cancelled'
  );
  const newSupplierParts = dataset.supplierParts.filter(
    (sp) => sp.partId === change.newPartId
  );
  const mc = activeResult.monteCarlo;
  const slips = activeConfig.whatIfOverrides?.supplierSlipDays ?? {};

  const conditionalOption = newSupplierParts.find((sp) => sp.approvalStatus === 'Conditional');

  const altMc = useMemo(() => {
    if (!conditionalOption) return null;
    const sup = dataset.suppliers.find((s) => s.id === conditionalOption.supplierId);
    if (!sup) return null;
    return runSupplierMonteCarlo({
      planningDate: dataset.assumptions.planningDate,
      neededByDate: mc.neededByDate,
      supplier: sup,
      supplierPart: conditionalOption,
      allSupplierPartsForPart: newSupplierParts,
      slipDays: slips[sup.id] ?? 0,
      runs: 2000,
      seed: 20261204,
    });
  }, [conditionalOption, dataset, mc.neededByDate, newSupplierParts, slips]);

  const onTimePct = Math.round(mc.onTimeProbability * 100);
  const meetsThreshold = mc.onTimeProbability >= dataset.assumptions.onTimeProbabilityThreshold;

  return (
    <div>
      {/* Hero Band with S4 Delivery Risk Gauge */}
      <HeroBand>
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--accent-text)]">
              <span>Supplier delivery check · {change.newPartId}</span>
              <FormulaTooltip
                onDark
                ruleId="R-SUP-03"
                plainText="Delivery risk check across 2,000 simulated lead-time runs."
                formula="2,000-run seeded triangular Monte Carlo: P(arrival <= neededByDate)"
              />
              <ProvenanceChip
                citationId="usaid_scms"
                onDark
                onOpenCitation={onOpenCitation}
              />
            </div>

            <HeroHeadline
              text="Can the new supplier deliver in time?"
              emphasizeWord="time?"
              secondaryWords={['supplier', 'deliver']}
            />

            <p className="text-[15px] leading-relaxed text-[var(--hero-text-2)]">
              {meetsThreshold ? (
                <>
                  There is a{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">{onTimePct}% chance</strong>{' '}
                  {mc.supplierName} delivers by{' '}
                  <strong className="font-semibold text-[var(--hero-text)]">
                    {formatWeekdayDisplayDate(mc.neededByDate)}
                  </strong>{' '}
                  — enough to support the switch safely.
                </>
              ) : (
                <>
                  There is only a{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">{onTimePct}% chance</strong>{' '}
                  {mc.supplierName} delivers by{' '}
                  <strong className="font-semibold text-[var(--hero-text)]">
                    {formatWeekdayDisplayDate(mc.neededByDate)}
                  </strong>{' '}
                  — consider moving the switch date later or splitting an order.
                </>
              )}
            </p>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="ct-hero-card p-3.5">
                <div className="text-[11px] text-[var(--hero-text-2)]">Most likely arrival</div>
                <div className="mt-1 font-mono text-sm font-semibold text-[var(--hero-text)]">
                  {formatWeekdayDisplayDate(mc.p50ArrivalDate)}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--hero-text-3)]">
                  Avg {mc.meanLeadTimeDays} days
                </div>
              </div>

              <div className="ct-hero-card p-3.5">
                <div className="text-[11px] text-[var(--hero-text-2)]">Late tail (90%)</div>
                <div className="mt-1 font-mono text-sm font-semibold text-[var(--hero-text)]">
                  {formatWeekdayDisplayDate(mc.p90ArrivalDate)}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--hero-text-3)]">
                  {mc.singleSourceExposure ? 'Single approved source' : 'Dual approved sources'}
                </div>
              </div>
            </div>
          </div>

          {/* S4: Delivery Risk Gauge */}
          <div className="ct-hero-card p-5 lg:col-span-6">
            <DeliveryRiskGauge
              mc={mc}
              planningDate={dataset.assumptions.planningDate}
              threshold={dataset.assumptions.onTimeProbabilityThreshold}
              onDark
            />
          </div>
        </div>
      </HeroBand>

      {/* Overlapping Supplier Cards (-mt-10) */}
      <div className="relative z-10 mx-auto -mt-10 max-w-[1200px] space-y-6 px-4 pb-12 sm:px-6">
        <section className="space-y-3">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {newSupplierParts.slice(0, 3).map((sp) => {
              const sup = dataset.suppliers.find((s) => s.id === sp.supplierId)!;
              const slip = slips[sup.id] ?? 0;
              const isRestricted = sp.approvalStatus === 'Restricted';
              const isConditional = sp.approvalStatus === 'Conditional';
              const isActiveAlt =
                activeConfig.altSupplierId === sup.id && activeConfig.altSupplierOrderQty > 0;

              const statusLabel =
                sp.approvalStatus === 'Approved'
                  ? 'Approved'
                  : sp.approvalStatus === 'Conditional'
                    ? 'Backup (conditional)'
                    : 'Blocked';

              const chipStyle =
                sp.approvalStatus === 'Approved'
                  ? { bg: 'var(--success-tint)', fg: 'var(--success-text)', dot: 'var(--success)' }
                  : sp.approvalStatus === 'Conditional'
                    ? { bg: 'var(--caution-tint)', fg: 'var(--caution-text)', dot: 'var(--caution)' }
                    : { bg: 'var(--risk-tint)', fg: 'var(--risk-text)', dot: 'var(--risk)' };

              return (
                <div key={sp.id} className="ct-card-lift flex flex-col justify-between p-6 min-w-0">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-xs text-[var(--text-3)] truncate">
                          {sup.id} · {sup.region}
                        </div>
                        <h2 className="mt-0.5 font-display text-lg font-bold text-[var(--text)]">
                          {sup.name}
                        </h2>
                      </div>
                      <span
                        className="inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 text-xs font-medium shrink-0 whitespace-nowrap"
                        style={{ backgroundColor: chipStyle.bg, color: chipStyle.fg }}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: chipStyle.dot }}
                        />
                        {statusLabel}
                      </span>
                    </div>

                    <dl className="mt-4 space-y-2 border-t border-[var(--border)] pt-3 text-xs">
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="text-[var(--text-2)] shrink-0">Lead time</dt>
                        <dd className="font-mono tabular-nums text-[var(--text)] text-right">
                          {sp.leadTimeMinDays + slip}–{sp.leadTimeMaxDays + slip} days (typ.{' '}
                          {sp.leadTimeModeDays + slip})
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="text-[var(--text-2)] shrink-0">Weekly capacity</dt>
                        <dd className="font-mono tabular-nums text-[var(--text)] text-right">
                          {formatQty(sp.weeklyCapacity)} u/wk
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="text-[var(--text-2)] shrink-0">Unit price</dt>
                        <dd className="font-mono tabular-nums text-[var(--text)] text-right">
                          {formatRs(sp.unitPrice)} ({sp.priceDeltaPct > 0 ? `+${sp.priceDeltaPct}%` : 'Base'})
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="text-[var(--text-2)] shrink-0">On-time track record</dt>
                        <dd className="font-mono tabular-nums text-[var(--text)] text-right">
                          {sup.onTimeScore}%
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-4 border-t border-[var(--border)] pt-3 text-xs">
                    {isRestricted ? (
                      <p className="font-medium" style={{ color: 'var(--risk-text)' }}>
                        Restricted vendor — cannot be used for new orders.
                      </p>
                    ) : isConditional ? (
                      <div className="space-y-2.5">
                        {altMc && (
                          <p className="text-[var(--text-2)]">
                            Backup on-time chance:{' '}
                            <span className="font-mono font-semibold text-[var(--text)]">
                              {formatPct(altMc.onTimeProbability)}
                            </span>
                          </p>
                        )}
                        {scenarioPerm.allowed ? (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateConfig({
                                ...activeConfig,
                                altSupplierOrderQty: isActiveAlt ? 0 : 600,
                                altSupplierId: isActiveAlt ? undefined : sup.id,
                              })
                            }
                            className={`w-full rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                              isActiveAlt
                                ? 'border-[var(--accent)] bg-[var(--accent-tint)] text-[var(--text)] ring-1 ring-[var(--accent)]'
                                : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {isActiveAlt ? 'Remove 600u backup order' : 'Test 600u backup order'}
                          </button>
                        ) : (
                          <LockWobbleHint
                            label="Test 600u backup order"
                            reason={scenarioPerm.reason}
                            className="w-full justify-center"
                          />
                        )}
                      </div>
                    ) : (
                      <p className="font-medium" style={{ color: 'var(--success-text)' }}>
                        Primary qualified supplier for {change.newPartId}.
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Purchase order supplier confirmation strip */}
        {relevantPos.length > 0 && (
          <section className="ct-card p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-lg font-bold text-[var(--text)]">
                  Open purchase orders for {change.id}
                </h2>
                <ProvenanceChip
                  citationId={isCustomData ? 'custom_user_data' : 'illustrative_scenario'}
                  onOpenCitation={onOpenCitation}
                />
              </div>
              <span className="text-xs text-[var(--text-2)]">
                Procurement confirmation locks supplier cancellation or delivery dates
              </span>
            </div>
            <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
              {relevantPos.map((po) => {
                const sup = dataset.suppliers.find((s) => s.id === po.supplierId);
                const isConfirmed = confirmedPoIds.includes(po.id);
                return (
                  <div
                    key={po.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-[var(--text)]">
                        {po.id}
                      </span>
                      <span className="mx-2 text-[var(--text-3)]">·</span>
                      <span className="font-mono text-[var(--text-2)]">
                        {po.partId} ({formatQty(po.qty)} u)
                      </span>
                      <span className="mx-2 text-[var(--text-3)]">·</span>
                      <span className="text-[var(--text-2)]">
                        {sup?.name ?? po.supplierId} · Due {formatShortDate(po.dueDate)}
                      </span>
                    </div>

                    {isConfirmed ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--success-tint)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--success-text)]">
                        <AnimatedCheckmark size={12} color="var(--success-text)" />
                        <span>Confirmed with supplier</span>
                      </span>
                    ) : confirmPoPerm.allowed && onConfirmPo ? (
                      <button
                        type="button"
                        onClick={() => onConfirmPo(po)}
                        className="ct-btn-ghost h-8 px-3 text-xs"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" strokeWidth={1.75} />
                        <span>Confirm with supplier</span>
                      </button>
                    ) : (
                      <LockWobbleHint
                        label="Confirm with supplier"
                        reason={confirmPoPerm.reason}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Collapsed Delivery Risk Check Histogram Accordion */}
        <Disclosure
          title="How we calculated this"
          subtitle="Monte Carlo delivery-risk simulation (2,000 runs)"
          rightText={`Seed ${mc.seed}`}
        >
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-[var(--text-2)]">
              We ran {mc.runs.toLocaleString()} reproducible triangular lead-time simulations for{' '}
              {mc.supplierName}. Solid bars arrive on or before{' '}
              {formatWeekdayDisplayDate(mc.neededByDate)}; hatched bars arrive late.
            </p>

            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={mc.histogram} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <defs>
                    <pattern
                      id="mcLateHatch"
                      width="8"
                      height="8"
                      patternUnits="userSpaceOnUse"
                      patternTransform="rotate(45)"
                    >
                      <rect width="8" height="8" fill="var(--risk)" fillOpacity="0.35" />
                      <line x1="0" y1="0" x2="0" y2="8" stroke="var(--risk)" strokeWidth="2.5" />
                    </pattern>
                  </defs>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="dateLabel"
                    tick={{ fill: 'var(--text-3)', fontSize: 11 }}
                    axisLine={{ stroke: 'var(--border)' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: 'var(--text-3)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--tooltip-bg)',
                      borderColor: 'var(--tooltip-border)',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: 'var(--tooltip-fg)',
                    }}
                    formatter={(val: unknown, _name, item) => [
                      `${val} runs (${formatPct((item?.payload?.pct as number) ?? 0, 1)})`,
                      'Simulated deliveries',
                    ]}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                    {mc.histogram.map((entry) => (
                      <Cell
                        key={entry.days}
                        fill={entry.isLate ? 'url(#mcLateHatch)' : 'var(--chart-new)'}
                        stroke={entry.isLate ? 'var(--risk)' : 'none'}
                        strokeWidth={entry.isLate ? 1 : 0}
                        fillOpacity={0.9}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Disclosure>

        {/* Single Primary CTA */}
        <footer className="pt-2">
          <button type="button" onClick={() => onNavigate('approval')} className="ct-btn-primary">
            <span>Continue to decision</span>
            <ArrowRight className="h-4 w-4" strokeWidth={2} />
          </button>
        </footer>
      </div>
    </div>
  );
}
