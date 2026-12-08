import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { getWhereUsedTree } from '../engine/simulate';
import { formatShortDate, formatWeekdayDisplayDate } from '../lib/dates';
import { formatQty, formatRs } from '../lib/format';
import { usePermission } from '../lib/roles';
import { PartIdentityCard } from '../components/PartIdentityCard';
import { ProvenanceChip } from '../components/Provenance';
import type { ProvenanceCitationId } from '../data/provenance';
import {
  AnimatedCheckmark,
  AnimatedNumber,
  FormulaTooltip,
  HeroBand,
  HeroHeadline,
  LockWobbleHint,
} from '../components/ui';
import { OldStockFlowBand } from '../components/visuals/OldStockFlowBand';
import { TransitionTimeline } from '../components/visuals/TransitionTimeline';
import type { NavTab } from './CommandCenterPage';
import type {
  EngineeringChange,
  PurchaseOrder,
  ScenarioResult,
  UploadedMendeleyBomMeta,
  WorkspaceDataset,
} from '../types';

export function ImpactPage({
  dataset,
  change,
  scenario,
  confirmedPoIds = [],
  isCustomData = false,
  uploadedMendeleyBom = null,
  onConfirmPo,
  onNavigate,
  onOpenCitation,
}: {
  dataset: WorkspaceDataset;
  change: EngineeringChange;
  scenario: ScenarioResult;
  confirmedPoIds?: string[];
  isCustomData?: boolean;
  uploadedMendeleyBom?: UploadedMendeleyBomMeta | null;
  onConfirmPo?: (po: PurchaseOrder) => void;
  onNavigate: (tab: NavTab) => void;
  onOpenCitation: (citationId: ProvenanceCitationId) => void;
}) {
  const [activeEvidenceTab, setActiveEvidenceTab] = useState<'pos' | 'products' | 'reuse'>('pos');
  const confirmPoPerm = usePermission('confirm_po');

  const whereUsed = getWhereUsedTree(dataset, change.oldPartId, change.targetProductId);
  const sparesDemand = dataset.demands
    .filter((d) => d.isServiceSpare && d.partId === change.oldPartId)
    .reduce((s, d) => s + d.dailyQty, 0);

  const relevantPos = dataset.purchaseOrders.filter(
    (p) => p.partId === change.oldPartId || p.partId === change.newPartId
  );
  const openPos = relevantPos.filter((p) => p.status !== 'Cancelled');
  const openPoCount = openPos.length;
  const openPoValue = openPos.reduce((s, p) => s + p.qty * p.unitPrice, 0);
  const maxPoQty = useMemo(
    () => Math.max(1, ...relevantPos.map((p) => p.qty)),
    [relevantPos]
  );

  const oldPart = dataset.parts.find((p) => p.id === change.oldPartId);
  const newPart = dataset.parts.find((p) => p.id === change.newPartId);
  const oldOnHand = dataset.inventory
    .filter((i) => i.partId === change.oldPartId)
    .reduce((s, i) => s + i.qty, 0);
  const newOnHand = dataset.inventory
    .filter((i) => i.partId === change.newPartId)
    .reduce((s, i) => s + i.qty, 0);
  const maxRefQty = Math.max(oldOnHand, newOnHand, 1000);

  const switchLabel = formatWeekdayDisplayDate(scenario.config.effectiveDate);

  return (
    <div>
      {/* Hero Band */}
      <HeroBand>
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-6">
            <div className="font-mono text-xs uppercase tracking-wider text-[var(--accent-text)]">
              Step 2 · Impact check · {change.id}
            </div>
            <HeroHeadline
              text="What does this change affect?"
              emphasizeWord="affect?"
              secondaryWords={['change']}
            />
            <p className="text-[15px] leading-relaxed text-[var(--hero-text-2)]">
              Switching from{' '}
              <span className="font-mono text-[var(--hero-text)]">{change.oldPartId}</span> to{' '}
              <span className="font-mono text-[var(--hero-text)]">{change.newPartId}</span> on{' '}
              <strong className="font-semibold text-[var(--hero-text)]">{switchLabel}</strong>{' '}
              {scenario.totalShortageUnits > 0 ? (
                <>
                  creates a shortage of{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">
                    {formatQty(scenario.totalShortageUnits)} units
                  </strong>{' '}
                </>
              ) : (
                <>runs with zero shortages </>
              )}
              and leaves{' '}
              <strong className="font-semibold text-[var(--hero-accent)]">
                {formatRs(scenario.reuse.trulyStrandedExposureRs)}
              </strong>{' '}
              in old stock we can&apos;t use elsewhere.
            </p>
          </div>

          {/* 4 Big Animated Hero Numbers */}
          <div className="grid grid-cols-2 gap-3 lg:col-span-6 min-w-0">
            <div className="ct-hero-card p-4 min-w-0">
              <div className="flex items-center justify-between gap-1 text-xs text-[var(--hero-text-2)]">
                <span className="truncate">New part shortage</span>
                <FormulaTooltip
                  onDark
                  ruleId="R-INV-01"
                  plainText="Total units missing when daily production needs exceed available stock and arrivals."
                  formula="Sum_t max(0, req(t) - (opening(t) + receipts(t)))"
                />
              </div>
              <div
                className="mt-2 font-display text-2xl sm:text-3xl xl:text-4xl font-bold leading-none whitespace-nowrap"
                style={{
                  color: scenario.totalShortageUnits > 0 ? 'var(--risk-text)' : 'var(--success-text)',
                }}
              >
                <AnimatedNumber value={scenario.totalShortageUnits} formatter={formatQty} />
                <span className="ml-1 font-sans text-xs font-normal text-[var(--hero-text-2)]">u</span>
              </div>
              <div className="mt-1.5 text-[11px] text-[var(--hero-text-3)]">
                At {formatShortDate(scenario.config.effectiveDate)}
              </div>
            </div>

            <div className="ct-hero-card p-4 min-w-0">
              <div className="flex items-center justify-between gap-1 text-xs text-[var(--hero-text-2)]">
                <span className="truncate">Old stock left over</span>
                <FormulaTooltip
                  onDark
                  ruleId="R-REUSE-01"
                  plainText="Old parts remaining after counting other products, service spares, and post-horizon demand."
                  formula="max(0, oldEnding(day 45) - eligiblePostHorizonReuse)"
                />
              </div>
              <div className="mt-2 font-display text-2xl sm:text-3xl xl:text-4xl font-bold leading-none text-[var(--hero-text)] whitespace-nowrap">
                <AnimatedNumber value={scenario.reuse.trulyStrandedQty} formatter={formatQty} />
                <span className="ml-1 font-sans text-xs font-normal text-[var(--hero-text-2)]">u</span>
              </div>
              <div className="mt-1.5 text-[11px] text-[var(--hero-text-3)]">
                Gross: {formatQty(scenario.reuse.oldEndingAtHorizon)} u
              </div>
            </div>

            <div className="ct-hero-card p-4 min-w-0">
              <div className="flex items-center justify-between gap-1 text-xs text-[var(--hero-text-2)]">
                <span className="truncate">Money tied up</span>
                <FormulaTooltip
                  onDark
                  ruleId="R-INV-02"
                  plainText="Value of old stock we can't use elsewhere—exposure before recovery, not realized loss."
                  formula="trulyStrandedQty * oldPart.unitCost"
                />
              </div>
              <div className="mt-2 font-display text-2xl sm:text-3xl xl:text-4xl font-bold leading-none text-[var(--hero-accent)] whitespace-nowrap">
                <AnimatedNumber value={scenario.reuse.trulyStrandedExposureRs} formatter={formatRs} />
              </div>
              <div className="mt-1.5 text-[11px] text-[var(--hero-text-3)]">Exposure, not loss</div>
            </div>

            <div className="ct-hero-card p-4 min-w-0">
              <div className="text-xs text-[var(--hero-text-2)] truncate">Open orders affected</div>
              <div className="mt-2 font-display text-2xl sm:text-3xl xl:text-4xl font-bold leading-none text-[var(--hero-text)] whitespace-nowrap">
                <AnimatedNumber value={openPoCount} />
              </div>
              <div className="mt-1.5 font-mono text-[11px] text-[var(--hero-text-3)] truncate">
                {formatRs(openPoValue)} committed
              </div>
            </div>
          </div>
        </div>
      </HeroBand>

      {/* Overlapping Workspace (-mt-10) */}
      <div className="relative z-10 mx-auto -mt-10 max-w-[1200px] space-y-6 px-4 pb-12 sm:px-6">
        {/* Part Identity Pair */}
        <section className="space-y-2.5" aria-label="Parts transitioning">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-3)]">
              Part &amp; stock inputs
            </span>
            <ProvenanceChip
              citationId={isCustomData ? 'custom_user_data' : 'illustrative_scenario'}
              onOpenCitation={onOpenCitation}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <PartIdentityCard
              part={oldPart}
              role="old"
              onHandQty={oldOnHand}
              maxRefQty={maxRefQty}
            />
            <PartIdentityCard
              part={newPart}
              role="new"
              onHandQty={newOnHand}
              maxRefQty={maxRefQty}
            />
          </div>
        </section>

        {/* S2: 4-Lane Transition Timeline */}
        <section className="ct-card p-6">
          <TransitionTimeline dataset={dataset} change={change} scenario={scenario} />
        </section>

        {/* Tabbed Evidence: Purchase orders | Products affected | Reuse (S3) */}
        <section className="ct-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-6">
            <div className="flex items-center gap-6 overflow-x-auto">
              {(
                [
                  ['pos', 'Purchase orders'],
                  ['products', 'Products affected'],
                  ['reuse', 'Reuse'],
                ] as const
              ).map(([key, label]) => {
                const active = activeEvidenceTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveEvidenceTab(key)}
                    className={`border-b-2 py-3.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'border-[var(--accent)] text-[var(--text)]'
                        : 'border-transparent text-[var(--text-2)] hover:text-[var(--text)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="py-2">
              <ProvenanceChip
                citationId={
                  activeEvidenceTab === 'products' && uploadedMendeleyBom
                    ? 'mendeley_bom'
                    : isCustomData
                      ? 'custom_user_data'
                      : 'illustrative_scenario'
                }
                onOpenCitation={onOpenCitation}
              />
            </div>
          </div>

          {activeEvidenceTab === 'pos' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-raised)] text-xs text-[var(--text-3)]">
                    <th className="px-6 py-3 font-medium">Order</th>
                    <th className="px-4 py-3 font-medium">Part &amp; supplier</th>
                    <th className="px-4 py-3 font-medium">Due date &amp; terms</th>
                    <th className="px-4 py-3 font-medium text-right">Qty</th>
                    <th className="px-4 py-3 font-medium text-right">Value</th>
                    <th className="px-6 py-3 font-medium text-right">Supplier confirm</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {relevantPos.map((po) => {
                    const supName =
                      dataset.suppliers.find((s) => s.id === po.supplierId)?.name ?? po.supplierId;
                    const barPct = Math.max(8, Math.round((po.qty / maxPoQty) * 100));
                    const isConfirmed = confirmedPoIds.includes(po.id);
                    return (
                      <tr key={po.id} className="hover:bg-[var(--surface-raised)] transition-colors">
                        <td className="px-6 py-3.5 font-mono font-semibold text-[var(--text)]">
                          {po.id}
                        </td>
                        <td className="px-4 py-3.5 text-[var(--text-2)]">
                          <span className="font-mono font-medium text-[var(--text)]">
                            {po.partId}
                          </span>{' '}
                          · {supName}
                        </td>
                        <td className="px-4 py-3.5 text-[var(--text-2)]">
                          <span className="font-mono">{formatShortDate(po.dueDate)}</span> ·{' '}
                          {po.status} ·{' '}
                          {po.cancellable
                            ? po.cancellationFeePct === 0
                              ? 'Free to cancel'
                              : `${po.cancellationFeePct}% cancel fee`
                            : 'Locked'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[var(--text)]">
                          <div className="inline-flex items-center gap-2.5">
                            <span className="hidden sm:inline-block h-1.5 w-16 overflow-hidden rounded-full bg-[var(--neutral-tint)]">
                              <span
                                className="block h-full rounded-full"
                                style={{
                                  width: `${barPct}%`,
                                  backgroundColor:
                                    po.partId === change.newPartId ? 'var(--chart-new)' : 'var(--chart-old)',
                                }}
                              />
                            </span>
                            <span>{formatQty(po.qty)}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-medium tabular-nums text-[var(--text)]">
                          {formatRs(po.qty * po.unitPrice)}
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          {isConfirmed ? (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[var(--success-text)]">
                              <AnimatedCheckmark size={12} color="var(--success-text)" />
                              <span>Confirmed</span>
                            </span>
                          ) : confirmPoPerm.allowed && onConfirmPo ? (
                            <button
                              type="button"
                              onClick={() => onConfirmPo(po)}
                              className="ct-btn-ghost px-2.5 py-1 text-xs"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" strokeWidth={1.75} />
                              <span>Confirm with supplier</span>
                            </button>
                          ) : (
                            <LockWobbleHint
                              label="Buyer only"
                              reason={confirmPoPerm.reason}
                              className="!py-1 !text-[11px]"
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {activeEvidenceTab === 'products' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-raised)] text-xs text-[var(--text-3)]">
                    <th className="px-6 py-3 font-medium">Product</th>
                    <th className="px-4 py-3 font-medium">Subassembly</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Parts per unit</th>
                    <th className="px-6 py-3 font-medium text-right">Daily use</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {whereUsed.map((node) => (
                    <tr
                      key={`${node.productId}-${node.assemblyName}`}
                      className="hover:bg-[var(--surface-raised)] transition-colors"
                    >
                      <td className="px-6 py-3.5 font-medium text-[var(--text)]">
                        {node.productName}{' '}
                        <span className="font-mono text-xs text-[var(--text-3)]">
                          ({node.productId})
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-[var(--text-2)]">
                        Level {node.level} · {node.assemblyName}
                      </td>
                      <td className="px-4 py-3.5 text-[var(--text-2)]">
                        {node.isTargetProduct ? 'Switching to new part' : 'Keeps using old part'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[var(--text)]">
                        {node.qtyPer}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums text-[var(--text)]">
                        {formatQty(node.dailyPartDemand)} u/day
                      </td>
                    </tr>
                  ))}
                  {sparesDemand > 0 && (
                    <tr className="hover:bg-[var(--surface-raised)] transition-colors">
                      <td className="px-6 py-3.5 font-medium text-[var(--text)]">
                        Service spares
                      </td>
                      <td className="px-4 py-3.5 text-[var(--text-2)]">Aftermarket</td>
                      <td className="px-4 py-3.5 text-[var(--text-2)]">
                        Keeps using old part
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[var(--text-3)]">
                        1
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums text-[var(--text)]">
                        {formatQty(sparesDemand)} u/day
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeEvidenceTab === 'reuse' && (
            <div className="p-6">
              <OldStockFlowBand change={change} scenario={scenario} />
            </div>
          )}
        </section>

        {/* Single Primary CTA */}
        <footer className="pt-2">
          <button type="button" onClick={() => onNavigate('lab')} className="ct-btn-primary">
            <span>Continue to plan</span>
            <ArrowRight className="h-4 w-4" strokeWidth={2} />
          </button>
        </footer>
      </div>
    </div>
  );
}
