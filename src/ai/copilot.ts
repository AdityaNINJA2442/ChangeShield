import {
  buildBaselineConfig,
  optimizeChange,
  runSupplierMonteCarlo,
  simulateScenario,
} from '../engine';
import { getWhereUsedTree } from '../engine/simulate';
import { diffDaysISO, formatDisplayDate } from '../lib/dates';
import { formatPct, formatQty, formatRs } from '../lib/format';
import type {
  EngineeringChange,
  Recommendation,
  ScenarioConfig,
  ScenarioResult,
  Supplier,
  WhatIfOverrides,
  WorkspaceDataset,
} from '../types';
import {
  buildAiCacheKey,
  callCopilotApi,
  getAiSettings,
  getCachedAiValue,
  normalizeAiError,
  setCachedAiValue,
  type AiAuditCallback,
  type AiError,
} from './client';
import { getDemoSafeCopilotReply } from './demoSafe';
import { verifyCopilotGrounding } from './grounding';

export interface CopilotTurnContext {
  lastIntent?:
    | 'baseline'
    | 'po_list'
    | 'rule_explain'
    | 'supplier_slip'
    | 'demand_change'
    | 'recommendation'
    | 'stranded_reuse'
    | 'unmatched';
  lastSupplierId?: string;
  lastSlipDays?: number;
  lastDemandPct?: number;
}

export interface CopilotHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

export interface CopilotResponse {
  reply: string;
  badge: 'AI + engine' | 'AI + saved' | 'Engine';
  toolsUsed: string[];
  nextContext: CopilotTurnContext;
  whatIfPreview?: WhatIfOverrides;
  suggestionChips?: string[];
  aiError?: AiError;
}

interface CopilotEngineContext {
  dataset: WorkspaceDataset;
  change: EngineeringChange;
  activeConfig: ScenarioConfig;
  activeResult: ScenarioResult;
  recommendation: Recommendation;
}

function resolveSupplierFromText(
  text: string,
  dataset: WorkspaceDataset
): Supplier | null {
  const lower = text.toLowerCase();
  // Match "SUP-B" or "SUP B"
  const supCodeMatch = text.match(/\bSUP[-_\s]?([A-Z])\b/i);
  if (supCodeMatch) {
    const id = `SUP-${supCodeMatch[1].toUpperCase()}`;
    const found = dataset.suppliers.find((s) => s.id === id);
    if (found) return found;
  }
  // Match "supplier B" / "vendor B"
  const letterMatch = text.match(/\b(?:supplier|vendor)\s+([a-z])\b/i);
  if (letterMatch) {
    const id = `SUP-${letterMatch[1].toUpperCase()}`;
    const found = dataset.suppliers.find((s) => s.id === id);
    if (found) return found;
  }
  // Match supplier name fragment
  for (const s of dataset.suppliers) {
    const firstWord = s.name.split(' ')[0].toLowerCase();
    if (lower.includes(s.name.toLowerCase()) || (firstWord.length > 3 && lower.includes(firstWord))) {
      return s;
    }
  }
  return null;
}

function executeLocalTool(
  name: string,
  args: Record<string, unknown>,
  ctx: CopilotEngineContext
): unknown {
  const { dataset, change, activeConfig, activeResult, recommendation } = ctx;

  if (name === 'getImpact') {
    const targetDate =
      typeof args.effectiveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.effectiveDate)
        ? args.effectiveDate
        : activeConfig.effectiveDate;
    const sim =
      targetDate === activeConfig.effectiveDate
        ? activeResult
        : simulateScenario(
            dataset,
            change,
            { ...activeConfig, effectiveDate: targetDate },
            dataset.assumptions
          );
    return {
      changeId: change.id,
      effectiveDate: sim.config.effectiveDate,
      feasible: sim.feasible,
      riskLevel: sim.riskLevel,
      totalShortageUnits: sim.totalShortageUnits,
      newPartShortage: sim.totalNewShortage,
      oldPartShortage: sim.totalOldShortage,
      oldEndingAtHorizon: sim.reuse.oldEndingAtHorizon,
      grossExposureRs: Math.round(sim.reuse.grossExposureRs),
      reusableOtherProductsInHorizon: sim.reuse.reusableOtherProductsInHorizon,
      reusableSparesInHorizon: sim.reuse.reusableSparesInHorizon,
      eligiblePostHorizonReuse: sim.reuse.eligiblePostHorizonReuse,
      trulyStrandedQty: sim.reuse.trulyStrandedQty,
      trulyStrandedExposureRs: Math.round(sim.reuse.trulyStrandedExposureRs),
      totalCostRs: sim.totalCost,
      onTimeProbabilityPct: Math.round(sim.monteCarlo.onTimeProbability * 100),
      whereUsed: getWhereUsedTree(dataset, change.oldPartId, change.targetProductId),
    };
  }

  if (name === 'runScenario') {
    const targetDate =
      typeof args.effectiveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.effectiveDate)
        ? args.effectiveDate
        : activeConfig.effectiveDate;
    const poActions = { ...activeConfig.poActions };
    if (Array.isArray(args.cancelPoIds)) {
      for (const id of args.cancelPoIds) {
        if (typeof id === 'string') poActions[id] = 'cancel';
      }
    }
    const sim = simulateScenario(
      dataset,
      change,
      { ...activeConfig, effectiveDate: targetDate, poActions },
      dataset.assumptions
    );
    return {
      effectiveDate: sim.config.effectiveDate,
      feasible: sim.feasible,
      totalShortageUnits: sim.totalShortageUnits,
      trulyStrandedQty: sim.reuse.trulyStrandedQty,
      trulyStrandedExposureRs: Math.round(sim.reuse.trulyStrandedExposureRs),
      totalCostRs: sim.totalCost,
      riskLevel: sim.riskLevel,
    };
  }

  if (name === 'applyWhatIf') {
    const slipDays = typeof args.slipDays === 'number' ? args.slipDays : undefined;
    const supplierId = typeof args.supplierId === 'string' ? args.supplierId : undefined;
    const demandMultiplierPct =
      typeof args.demandMultiplierPct === 'number' ? args.demandMultiplierPct : undefined;
    const cancelPoIds = Array.isArray(args.cancelPoIds)
      ? (args.cancelPoIds as string[])
      : undefined;

    const overrides: WhatIfOverrides = {
      supplierSlipDays: supplierId && slipDays !== undefined ? { [supplierId]: slipDays } : undefined,
      demandMultiplierPct,
      forcedCancelledPoIds: cancelPoIds,
    };
    const beforeOpt = recommendation;
    const afterOpt = optimizeChange(dataset, change, dataset.assumptions, overrides);
    const beforePlan =
      beforeOpt.recommended ?? beforeOpt.escalation?.nearestFeasiblePlan ?? beforeOpt.baseline;
    const afterPlan =
      afterOpt.recommendation.recommended ??
      afterOpt.recommendation.escalation?.nearestFeasiblePlan ??
      afterOpt.recommendation.baseline;

    return {
      before: {
        recommendedDate: beforeOpt.recommended?.config.effectiveDate ?? null,
        shortageUnits: beforePlan.totalShortageUnits,
        trulyStrandedQty: beforePlan.reuse.trulyStrandedQty,
        trulyStrandedExposureRs: Math.round(beforePlan.reuse.trulyStrandedExposureRs),
        onTimeProbabilityPct: Math.round(beforePlan.monteCarlo.onTimeProbability * 100),
        p50ArrivalDate: beforePlan.monteCarlo.p50ArrivalDate,
        p90ArrivalDate: beforePlan.monteCarlo.p90ArrivalDate,
      },
      after: {
        recommendedDate: afterOpt.recommendation.recommended?.config.effectiveDate ?? null,
        escalationRequired: Boolean(afterOpt.recommendation.escalation?.required),
        shortageUnits: afterPlan.totalShortageUnits,
        trulyStrandedQty: afterPlan.reuse.trulyStrandedQty,
        trulyStrandedExposureRs: Math.round(afterPlan.reuse.trulyStrandedExposureRs),
        onTimeProbabilityPct: Math.round(afterPlan.monteCarlo.onTimeProbability * 100),
        p50ArrivalDate: afterPlan.monteCarlo.p50ArrivalDate,
        p90ArrivalDate: afterPlan.monteCarlo.p90ArrivalDate,
      },
    };
  }

  if (name === 'listPOs') {
    const partFilter = String(args.partFilter ?? 'all').toLowerCase();
    const freeOnly = Boolean(args.freeCancelOnly);
    return dataset.purchaseOrders
      .filter((po) => {
        if (partFilter === 'old') return po.partId === change.oldPartId;
        if (partFilter === 'new') return po.partId === change.newPartId;
        return po.partId === change.oldPartId || po.partId === change.newPartId;
      })
      .map((po) => {
        const daysUntilDue = diffDaysISO(dataset.assumptions.planningDate, po.dueDate);
        const noticeOk = daysUntilDue >= po.cancellationNoticeDays;
        const qualifiesFreeCancel =
          po.cancellable &&
          po.status !== 'InTransit' &&
          po.status !== 'Cancelled' &&
          po.cancellationFeePct === 0 &&
          noticeOk;
        return {
          id: po.id,
          partId: po.partId,
          supplierId: po.supplierId,
          qty: po.qty,
          dueDate: po.dueDate,
          status: po.status,
          cancellable: po.cancellable,
          noticeDays: po.cancellationNoticeDays,
          daysUntilDue,
          feePct: po.cancellationFeePct,
          qualifiesFreeCancel,
        };
      })
      .filter((item) => (freeOnly ? item.qualifiesFreeCancel : true));
  }

  if (name === 'explainRule') {
    const rawIds = Array.isArray(args.ruleIds)
      ? args.ruleIds
      : typeof args.ruleId === 'string'
        ? [args.ruleId]
        : [];
    const ids = rawIds.map((r) => String(r).toUpperCase());
    const matches = activeResult.firedRules.filter((r) => ids.includes(r.ruleId));
    return matches.length > 0
      ? matches
      : { error: `No matching rules found for ${ids.join(', ')}` };
  }

  if (name === 'runMonteCarlo') {
    const supId = typeof args.supplierId === 'string' ? args.supplierId : undefined;
    const slipDays = typeof args.slipDays === 'number' ? args.slipDays : 0;
    const newSpList = dataset.supplierParts.filter((sp) => sp.partId === change.newPartId);
    const sp =
      (supId ? newSpList.find((s) => s.supplierId === supId) : undefined) ??
      newSpList.find((s) => s.approvalStatus === 'Approved') ??
      newSpList[0];
    const sup = dataset.suppliers.find((s) => s.id === sp?.supplierId);
    if (!sp || !sup) return { error: 'Supplier not found for active new part.' };
    const mc = runSupplierMonteCarlo({
      planningDate: dataset.assumptions.planningDate,
      neededByDate: activeResult.monteCarlo.neededByDate,
      supplier: sup,
      supplierPart: sp,
      allSupplierPartsForPart: newSpList,
      slipDays,
    });
    return {
      supplierId: mc.supplierId,
      supplierName: mc.supplierName,
      slipDays,
      runs: mc.runs,
      neededByDate: mc.neededByDate,
      p50ArrivalDate: mc.p50ArrivalDate,
      p90ArrivalDate: mc.p90ArrivalDate,
      meanLeadTimeDays: mc.meanLeadTimeDays,
      onTimeProbabilityPct: Math.round(mc.onTimeProbability * 100),
      singleSourceExposure: mc.singleSourceExposure,
    };
  }

  return { error: `Unknown tool: ${name}` };
}

/**
 * Deterministic Intent Router — works 100% offline with zero API key,
 * and serves as the strict grounding fallback when Gemini is online.
 */
export function routeCopilotIntent(
  userMessage: string,
  turnContext: CopilotTurnContext,
  ctx: CopilotEngineContext
): Omit<CopilotResponse, 'badge'> {
  const { dataset, change, activeConfig, activeResult, recommendation } = ctx;
  const text = userMessage.trim();
  const lower = text.toLowerCase();

  // 1. Rule lookup ("R-INV-01", "R-REUSE-01", "explain rule ...")
  const ruleMatches = Array.from(
    new Set((text.match(/\bR-[A-Z]+-\d+\b/gi) ?? []).map((m) => m.toUpperCase()))
  );
  if (ruleMatches.length > 0 || /\bexplain\s+rule/i.test(text) || /\brules?\b/i.test(lower)) {
    const targetRules =
      ruleMatches.length > 0
        ? ruleMatches
            .map((id) => activeResult.firedRules.find((r) => r.ruleId === id))
            .filter((r): r is NonNullable<typeof r> => Boolean(r))
        : activeResult.firedRules.filter((r) => r.triggered);

    if (ruleMatches.length > 0 && targetRules.length === 0) {
      return {
        reply: `No rules matched ${ruleMatches.join(', ')} on ${change.id}. Active rules include: ${activeResult.firedRules.map((r) => r.ruleId).join(', ')}.`,
        toolsUsed: ['explainRule'],
        nextContext: { ...turnContext, lastIntent: 'rule_explain' },
      };
    }

    const blocks = targetRules.map((r) => {
      const statusLabel = r.triggered ? 'FIRED' : 'Not Fired';
      const constraintType = r.hardConstraint ? 'Hard Constraint' : 'Advisory Rule';
      return `${r.ruleId} — ${r.name} [${statusLabel} · ${constraintType} · ${r.severity}]\n• Condition: ${r.condition}\n• Active Inputs (${change.id}): ${r.inputsSummary}`;
    });

    return {
      reply: `Rule evaluation for ${change.id} (effective ${formatDisplayDate(activeConfig.effectiveDate)}):\n\n${blocks.join('\n\n')}`,
      toolsUsed: ['explainRule'],
      nextContext: { ...turnContext, lastIntent: 'rule_explain' },
    };
  }

  // 2. Supplier slip / delay (including follow-ups like "and 15 days?" or "and if it slips 15 days?")
  const mentionedSupplier = resolveSupplierFromText(text, dataset);
  const daysMatch = text.match(/(-?\d+)\s*(?:day|days|d)\b/i);
  const slipVerb = /\b(slip|slips|slipped|delay|delays|delayed|late|push)\b/i.test(lower);
  const followUpCue = /\b(and|what about|how about|if it|make it|now|try)\b/i.test(lower);

  if (
    (mentionedSupplier && (daysMatch || slipVerb)) ||
    (slipVerb && daysMatch) ||
    (followUpCue && daysMatch && turnContext.lastIntent === 'supplier_slip' && turnContext.lastSupplierId)
  ) {
    const prevSupplier = turnContext.lastSupplierId
      ? dataset.suppliers.find((s) => s.id === turnContext.lastSupplierId)
      : undefined;
    const supplier =
      mentionedSupplier ??
      prevSupplier ??
      dataset.suppliers.find((s) => s.id === activeResult.monteCarlo.supplierId) ??
      dataset.suppliers[0];

    const slipDays = daysMatch ? Math.max(0, Number(daysMatch[1])) : 10;
    const overrides: WhatIfOverrides = {
      supplierSlipDays: { [supplier.id]: slipDays },
      label: `${supplier.name} (${supplier.id}) slips +${slipDays} days`,
    };

    const beforePlan =
      recommendation.recommended ??
      recommendation.escalation?.nearestFeasiblePlan ??
      recommendation.baseline;
    const afterOpt = optimizeChange(dataset, change, dataset.assumptions, overrides);
    const afterPlan =
      afterOpt.recommendation.recommended ??
      afterOpt.recommendation.escalation?.nearestFeasiblePlan ??
      afterOpt.recommendation.baseline;

    const newSpList = dataset.supplierParts.filter((sp) => sp.partId === change.newPartId);
    const spTarget =
      newSpList.find((sp) => sp.supplierId === supplier.id) ??
      newSpList.find((sp) => sp.approvalStatus === 'Approved') ??
      newSpList[0];

    const mcBefore = spTarget
      ? runSupplierMonteCarlo({
          planningDate: dataset.assumptions.planningDate,
          neededByDate: beforePlan.monteCarlo.neededByDate,
          supplier,
          supplierPart: spTarget,
          allSupplierPartsForPart: newSpList,
          slipDays: 0,
        })
      : beforePlan.monteCarlo;

    const mcAfter = spTarget
      ? runSupplierMonteCarlo({
          planningDate: dataset.assumptions.planningDate,
          neededByDate: afterPlan.monteCarlo.neededByDate,
          supplier,
          supplierPart: spTarget,
          allSupplierPartsForPart: newSpList,
          slipDays,
        })
      : afterPlan.monteCarlo;

    const recSummary = afterOpt.recommendation.recommended
      ? `Recommended cutover shifts to ${formatDisplayDate(afterOpt.recommendation.recommended.config.effectiveDate)}` +
        (afterOpt.recommendation.recommended.config.altSupplierOrderQty > 0
          ? ` with ${formatQty(afterOpt.recommendation.recommended.config.altSupplierOrderQty)} emergency units from ${afterOpt.recommendation.recommended.config.altSupplierId}`
          : '')
      : `Escalation required (${afterOpt.recommendation.escalation?.conflictingConstraints.map((c) => c.ruleId).join(', ')})`;

    const lines = [
      `What-If Impact: ${supplier.name} (${supplier.id}) slips +${slipDays} days on ${change.id}`,
      `• Shortage (optimal plan): ${formatQty(beforePlan.totalShortageUnits)} u -> ${formatQty(afterPlan.totalShortageUnits)} u`,
      `• On-Time Arrival Prob.: ${formatPct(mcBefore.onTimeProbability)} -> ${formatPct(mcAfter.onTimeProbability)} (needed by ${formatDisplayDate(mcAfter.neededByDate)})`,
      `• P50 / P90 Arrival: ${formatDisplayDate(mcBefore.p50ArrivalDate)} / ${formatDisplayDate(mcBefore.p90ArrivalDate)} -> ${formatDisplayDate(mcAfter.p50ArrivalDate)} / ${formatDisplayDate(mcAfter.p90ArrivalDate)}`,
      `• Net Total Cost: ${formatRs(beforePlan.totalCost)} -> ${formatRs(afterPlan.totalCost)}`,
      `• Plan Action: ${recSummary}.`,
    ];

    return {
      reply: lines.join('\n'),
      toolsUsed: ['applyWhatIf', 'runMonteCarlo'],
      whatIfPreview: overrides,
      nextContext: {
        lastIntent: 'supplier_slip',
        lastSupplierId: supplier.id,
        lastSlipDays: slipDays,
      },
    };
  }

  // 3. Demand rises/falls N% (and follow-ups like "and 25%?")
  const pctMatch = text.match(/([+-]?\d+(?:\.\d+)?)\s*%/);
  const demandCue = /\b(demand|build|volume|forecast|orders)\b/i.test(lower);
  if (
    (demandCue && pctMatch) ||
    (followUpCue && pctMatch && turnContext.lastIntent === 'demand_change')
  ) {
    const rawPct = Number(pctMatch![1]);
    const isDrop = /\b(fall|falls|drop|drops|decrease|decreases|down|lower)\b/i.test(lower);
    const signedPct = isDrop && rawPct > 0 ? -rawPct : rawPct;
    const overrides: WhatIfOverrides = {
      demandMultiplierPct: signedPct,
      label: `Demand ${signedPct >= 0 ? `+${signedPct}` : signedPct}%`,
    };
    const beforePlan =
      recommendation.recommended ??
      recommendation.escalation?.nearestFeasiblePlan ??
      recommendation.baseline;
    const afterOpt = optimizeChange(dataset, change, dataset.assumptions, overrides);
    const afterPlan =
      afterOpt.recommendation.recommended ??
      afterOpt.recommendation.escalation?.nearestFeasiblePlan ??
      afterOpt.recommendation.baseline;

    const lines = [
      `What-If Impact: Daily demand ${signedPct >= 0 ? `+${signedPct}` : signedPct}% on ${change.id}`,
      `• Shortage: ${formatQty(beforePlan.totalShortageUnits)} u -> ${formatQty(afterPlan.totalShortageUnits)} u`,
      `• Truly Stranded (${change.oldPartId}): ${formatQty(beforePlan.reuse.trulyStrandedQty)} u -> ${formatQty(afterPlan.reuse.trulyStrandedQty)} u`,
      `• Net Total Cost: ${formatRs(beforePlan.totalCost)} -> ${formatRs(afterPlan.totalCost)}`,
      `• Optimal Date: ${afterOpt.recommendation.recommended ? formatDisplayDate(afterOpt.recommendation.recommended.config.effectiveDate) : 'Escalation required'}`,
    ];

    return {
      reply: lines.join('\n'),
      toolsUsed: ['applyWhatIf'],
      whatIfPreview: overrides,
      nextContext: {
        lastIntent: 'demand_change',
        lastDemandPct: signedPct,
      },
    };
  }

  // 4. Purchase Orders & Free Cancellation
  if (
    /\b(po|purchase\s+order|purchase\s+orders|cancel|cancelled|cancellable|free\s+of\s+charge)\b/i.test(
      lower
    ) ||
    /\bPO-\d+\b/i.test(text)
  ) {
    const asksFree = /\b(free|no\s+fee|zero\s+fee|without\s+fee|free\s+of\s+charge)\b/i.test(lower);
    const allPos = executeLocalTool('listPOs', { partFilter: 'all', freeCancelOnly: false }, ctx) as Array<{
      id: string;
      partId: string;
      supplierId: string;
      qty: number;
      dueDate: string;
      status: string;
      cancellable: boolean;
      noticeDays: number;
      daysUntilDue: number;
      feePct: number;
      qualifiesFreeCancel: boolean;
    }>;

    if (asksFree) {
      const freePos = allPos.filter((p) => p.qualifiesFreeCancel);
      const blockedPos = allPos.filter((p) => !p.qualifiesFreeCancel && p.partId === change.oldPartId);
      const freeLines =
        freePos.length > 0
          ? freePos.map(
              (p) =>
                `• ${p.id} (${p.partId}): ${formatQty(p.qty)} units, status ${p.status}, due ${formatDisplayDate(p.dueDate)}, 0% fee (${p.noticeDays}d notice vs ${p.daysUntilDue}d remaining).`
            )
          : ['• None of the open POs qualify for 0% fee cancellation.'];
      const excludedNote =
        blockedPos.length > 0
          ? `\n\nExcluded ${change.oldPartId} POs:\n` +
            blockedPos
              .map(
                (p) =>
                  `• ${p.id}: ${p.status}, ${p.cancellable ? `${p.feePct}% cancellation fee` : 'non-cancellable'}`
              )
              .join('\n')
          : '';
      return {
        reply: `Purchase orders eligible for free cancellation (0% fee, valid notice) on ${change.id}:\n${freeLines.join('\n')}${excludedNote}`,
        toolsUsed: ['listPOs'],
        nextContext: { ...turnContext, lastIntent: 'po_list' },
      };
    }

    const lines = allPos.map(
      (p) =>
        `• ${p.id} (${p.partId}, ${p.supplierId}): ${formatQty(p.qty)} u due ${formatDisplayDate(p.dueDate)} · ${p.status} · ${p.cancellable ? `cancellable (${p.noticeDays}d notice, ${p.feePct}% fee)` : 'non-cancellable'}`
    );
    return {
      reply: `Relevant Purchase Orders for ${change.id} (${change.oldPartId} / ${change.newPartId}):\n${lines.join('\n')}`,
      toolsUsed: ['listPOs'],
      nextContext: { ...turnContext, lastIntent: 'po_list' },
    };
  }

  // 5. Original Date / Baseline impact
  if (
    /\b(original\s+date|proposed\s+date|baseline|stay\s+on|keep\s+the\s+original|8\s+dec|dec\s+8)\b/i.test(
      lower
    )
  ) {
    const baseline = simulateScenario(
      dataset,
      change,
      buildBaselineConfig(change, activeConfig.whatIfOverrides),
      dataset.assumptions
    );
    const lines = [
      `Baseline Impact at original proposed date (${formatDisplayDate(change.proposedEffectiveDate)}) for ${change.id}:`,
      `• Line Shortage: ${formatQty(baseline.totalShortageUnits)} units (${formatQty(baseline.totalNewShortage)} ${change.newPartId}, ${formatQty(baseline.totalOldShortage)} ${change.oldPartId})`,
      `• Truly Stranded Stock: ${formatQty(baseline.reuse.trulyStrandedQty)} units (${formatRs(baseline.reuse.trulyStrandedExposureRs)} exposure, not realized loss)`,
      `• Horizon-End Gross Stock: ${formatQty(baseline.reuse.oldEndingAtHorizon)} units (${formatRs(baseline.reuse.grossExposureRs)})`,
      `• Net Total Cost: ${formatRs(baseline.totalCost)}`,
      `• Risk & Feasibility: ${baseline.riskLevel} (${baseline.feasible ? 'Feasible' : `Infeasible — violates ${baseline.violatedConstraints.map((v) => v.ruleId).join(', ')}`})`,
    ];
    return {
      reply: lines.join('\n'),
      toolsUsed: ['getImpact'],
      nextContext: { ...turnContext, lastIntent: 'baseline' },
    };
  }

  // 6. Stranded / Reuse / Obsolete breakdown
  if (/\b(stranded|reuse|reusable|obsolete|excess|where[- ]used)\b/i.test(lower)) {
    const r = activeResult.reuse;
    const whereUsed = getWhereUsedTree(dataset, change.oldPartId, change.targetProductId);
    const otherNodes = whereUsed.filter((n) => !n.isTargetProduct);
    const lines = [
      `Reuse & Stranded Exposure Breakdown for ${change.oldPartId} at ${formatDisplayDate(activeConfig.effectiveDate)}:`,
      `• Gross Horizon-End Stock: ${formatQty(r.oldEndingAtHorizon)} units (${formatRs(r.grossExposureRs)} exposure, not realized loss)`,
      `• Reusable in Other Products (in horizon): ${formatQty(r.reusableOtherProductsInHorizon)} units${otherNodes.length ? ` (${otherNodes.map((n) => n.productName).join(', ')})` : ''}`,
      `• Reusable in Service Spares (in horizon): ${formatQty(r.reusableSparesInHorizon)} units`,
      `• Post-Horizon Reuse Window: ${formatQty(r.eligiblePostHorizonReuse)} units`,
      `• Truly Stranded (Net): ${formatQty(r.trulyStrandedQty)} units (${formatRs(r.trulyStrandedExposureRs)} exposure, not realized loss)`,
    ];
    return {
      reply: lines.join('\n'),
      toolsUsed: ['getImpact'],
      nextContext: { ...turnContext, lastIntent: 'stranded_reuse' },
    };
  }

  // 7. Recommendation / Best plan
  if (/\b(recommend|recommendation|best\s+plan|optimal|optimum|what\s+should|plan)\b/i.test(lower)) {
    if (recommendation.escalation?.required) {
      const esc = recommendation.escalation;
      return {
        reply: `Formal Escalation Required for ${change.id}:\n• ${esc.summary}\n• Conflicting Rules: ${esc.conflictingConstraints.map((c) => `${c.ruleId} (${c.name})`).join(', ')}\n• Nearest Compromise (NOT FEASIBLE): ${formatQty(esc.nearestFeasiblePlan.totalShortageUnits)} shortage units.\n• Required Owners: ${esc.requiredOwners.join(' & ')}.`,
        toolsUsed: ['runScenario'],
        nextContext: { ...turnContext, lastIntent: 'recommendation' },
      };
    }

    const rec = recommendation.recommended!;
    const cancelled = Object.entries(rec.config.poActions)
      .filter(([, a]) => a === 'cancel')
      .map(([id]) => id);
    const lines = [
      `Engine Recommendation for ${change.id}:`,
      `• Optimal Effective Date: ${formatDisplayDate(rec.config.effectiveDate)} (vs ${formatDisplayDate(change.proposedEffectiveDate)} proposed)`,
      `• PO Actions: ${cancelled.length ? `Cancel ${cancelled.join(', ')}` : 'Keep existing POs'}`,
      `• Shortage Avoided: ${formatQty(recommendation.deltas.shortageUnitsAvoided)} units (0 residual shortage)`,
      `• Stranded Exposure Reduced: ${formatRs(recommendation.deltas.exposureReducedRs)} (to ${formatRs(rec.reuse.trulyStrandedExposureRs)})`,
      `• Net Cost Saved: ${formatRs(recommendation.deltas.totalCostSavedRs)} · Fired Rules: ${recommendation.firedRules.map((r) => r.ruleId).join(', ')}`,
    ];
    return {
      reply: lines.join('\n'),
      toolsUsed: ['runScenario'],
      nextContext: { ...turnContext, lastIntent: 'recommendation' },
    };
  }

  // 8. Unmatched Fallback (distinct, never repeats a previous answer, includes 3 clickable chips)
  return {
    reply: `I couldn't map "${text}" to a deterministic engine query for ${change.id}. I can calculate baseline impacts, PO cancellation eligibility, rule definitions, supplier slip What-Ifs, demand shifts, or reuse breakdowns. Try one of these:`,
    toolsUsed: [],
    suggestionChips: [
      `What happens if we stay on the original ${formatDisplayDate(change.proposedEffectiveDate)} date?`,
      'Which purchase orders can be cancelled free of charge?',
      'What if Supplier B slips 10 days?',
    ],
    nextContext: { ...turnContext, lastIntent: 'unmatched' },
  };
}

/**
 * Main Copilot entry point:
 * 1. Runs the deterministic Intent Router FIRST (zero Gemini API calls for all matched intents).
 * 2. Only calls Gemini via the centralized AI client for unmatched questions, checking 24h cache
 *    and Demo-Safe saved outputs, and normalizing any failure into `AiError`.
 */
export async function runCopilotTurn(params: {
  userMessage: string;
  history: CopilotHistoryItem[];
  turnContext: CopilotTurnContext;
  dataset: WorkspaceDataset;
  change: EngineeringChange;
  activeConfig: ScenarioConfig;
  activeResult: ScenarioResult;
  recommendation: Recommendation;
  onAudit: AiAuditCallback;
}): Promise<CopilotResponse> {
  const {
    userMessage,
    history,
    turnContext,
    dataset,
    change,
    activeConfig,
    activeResult,
    recommendation,
    onAudit,
  } = params;

  const engineCtx: CopilotEngineContext = {
    dataset,
    change,
    activeConfig,
    activeResult,
    recommendation,
  };

  // 1. Deterministic-first router — handles baseline, POs, rules, supplier slips, demand %,
  //    stranded reuse, and recommendations with ZERO Gemini API calls.
  const deterministic = routeCopilotIntent(userMessage, turnContext, engineCtx);
  if (deterministic.nextContext.lastIntent !== 'unmatched') {
    onAudit({
      purpose: 'Copilot Query (Engine Router)',
      success: true,
      promptSummary: userMessage.slice(0, 80),
      fallbackUsed: false,
      outcome: `Matched intent "${deterministic.nextContext.lastIntent}" locally (0 API calls)`,
    });
    return {
      ...deterministic,
      badge: 'Engine',
    };
  }

  // 2. Check 24h cache for unmatched qualitative questions
  const cacheKey = buildAiCacheKey('copilot', userMessage.trim().toLowerCase(), {
    changeId: change.id,
    effectiveDate: activeConfig.effectiveDate,
    shortage: activeResult.totalShortageUnits,
    stranded: activeResult.reuse.trulyStrandedQty,
  });
  const cached = getCachedAiValue<{ reply: string; toolsUsed: string[] }>(cacheKey);
  if (cached) {
    onAudit({
      purpose: 'Copilot Query (Saved)',
      success: true,
      groundingPassed: true,
      promptSummary: userMessage.slice(0, 80),
      fallbackUsed: false,
      outcome: 'Served cached Copilot response',
    });
    return {
      reply: cached.reply,
      badge: 'AI + saved',
      toolsUsed: cached.toolsUsed,
      nextContext: deterministic.nextContext,
    };
  }

  const changeSummary = `${change.id} (${change.title}): ${change.oldPartId} -> ${change.newPartId} on ${change.targetProductId}, proposed ${change.proposedEffectiveDate}, active slider ${activeConfig.effectiveDate}, planningDate ${dataset.assumptions.planningDate}.`;

  const contents: Array<Record<string, unknown>> = [
    ...history.slice(-8).map((h) => ({
      role: h.role === 'user' ? 'user' : 'model',
      parts: [{ text: h.text }],
    })),
    { role: 'user', parts: [{ text: userMessage }] },
  ];

  // 3. Call Gemini via centralized client (honors global cooldown, fallback model, network retry)
  const firstCall = await callCopilotApi(contents, changeSummary);
  if (!firstCall.ok) {
    if (getAiSettings().demoSafeMode) {
      const savedReply = getDemoSafeCopilotReply({
        userMessage,
        dataset,
        change,
        activeResult,
        recommendation,
      });
      if (savedReply) {
        onAudit({
          purpose: 'Copilot Query (Demo-Safe Saved)',
          success: true,
          groundingPassed: true,
          promptSummary: userMessage.slice(0, 80),
          fallbackUsed: true,
          outcome: 'Served verified demo-safe answer while AI unavailable',
        });
        return {
          reply: savedReply,
          badge: 'AI + saved',
          toolsUsed: ['getImpact'],
          nextContext: deterministic.nextContext,
          aiError: firstCall.error,
        };
      }
    }

    onAudit({
      purpose: 'Copilot Query (Engine Fallback)',
      success: true,
      promptSummary: userMessage.slice(0, 80),
      fallbackUsed: true,
      outcome: `${firstCall.error.kind.toUpperCase()}: ${firstCall.error.userMessage}`,
    });
    return {
      ...deterministic,
      badge: 'Engine',
      aiError: firstCall.error,
    };
  }

  // Multi-step tool execution loop (up to 2 tool rounds)
  let currentContents = [...contents];
  let currentRes = firstCall.data;
  const executedTools: string[] = [];
  const collectedOutputs: unknown[] = [];

  for (let round = 0; round < 2; round++) {
    if (
      currentRes.status === 'tool_calls' &&
      currentRes.functionCalls &&
      currentRes.functionCalls.length > 0 &&
      currentRes.assistantContent
    ) {
      const toolParts = currentRes.functionCalls.map((fc) => {
        executedTools.push(fc.name);
        const result = executeLocalTool(fc.name, fc.args ?? {}, engineCtx);
        collectedOutputs.push(result);
        return {
          functionResponse: {
            id: fc.id,
            name: fc.name,
            response: { result },
          },
        };
      });

      currentContents = [
        ...currentContents,
        currentRes.assistantContent,
        { role: 'user', parts: toolParts },
      ];

      const nextCall = await callCopilotApi(currentContents, changeSummary);
      if (!nextCall.ok) {
        onAudit({
          purpose: 'Copilot Query (Engine Fallback)',
          success: false,
          promptSummary: userMessage.slice(0, 80),
          fallbackUsed: true,
          outcome: `${nextCall.error.kind.toUpperCase()}: ${nextCall.error.userMessage}`,
        });
        return {
          ...deterministic,
          badge: 'Engine',
          aiError: nextCall.error,
        };
      }
      currentRes = nextCall.data;
    } else {
      break;
    }
  }

  if (currentRes.ok && currentRes.status === 'done' && currentRes.reply) {
    const groundingPool =
      collectedOutputs.length > 0
        ? collectedOutputs
        : [
            executeLocalTool('getImpact', {}, engineCtx),
            executeLocalTool('listPOs', {}, engineCtx),
          ];

    const allowedIds = [
      change.id,
      change.oldPartId,
      change.newPartId,
      change.targetProductId,
      ...dataset.purchaseOrders.map((p) => p.id),
      ...dataset.suppliers.map((s) => s.id),
      ...activeResult.firedRules.map((r) => r.ruleId),
    ];

    const check = verifyCopilotGrounding(currentRes.reply, groundingPool, allowedIds);
    if (check.passed) {
      const toolsUsed =
        executedTools.length > 0 ? Array.from(new Set(executedTools)) : deterministic.toolsUsed;
      setCachedAiValue(cacheKey, { reply: currentRes.reply, toolsUsed });
      onAudit({
        purpose: 'Copilot Function-Calling Query',
        success: true,
        groundingPassed: true,
        promptSummary: `${userMessage.slice(0, 60)} [tools: ${executedTools.join(', ') || 'context'}]`,
        fallbackUsed: false,
        outcome: 'Grounding verified against engine tool results',
      });
      return {
        reply: currentRes.reply,
        badge: 'AI + engine',
        toolsUsed,
        nextContext: deterministic.nextContext,
        whatIfPreview: deterministic.whatIfPreview,
        suggestionChips: deterministic.suggestionChips,
      };
    }

    const groundingError = normalizeAiError({
      errorType: 'PARSE_ERROR',
      error: `Grounding check rejected unverified tokens (${check.ungroundedTokens.join(', ')})`,
    });
    onAudit({
      purpose: 'Copilot Grounding Check',
      success: false,
      groundingPassed: false,
      promptSummary: userMessage.slice(0, 80),
      fallbackUsed: true,
      outcome: `Rejected ungrounded tokens (${check.ungroundedTokens.join(', ')}); fell back to deterministic router`,
    });
    return {
      ...deterministic,
      badge: 'Engine',
      aiError: groundingError,
    };
  }

  return {
    ...deterministic,
    badge: 'Engine',
    aiError: normalizeAiError({
      errorType: currentRes.errorType ?? 'UPSTREAM_ERROR',
      error: currentRes.error ?? 'Incomplete Copilot response',
      httpStatus: currentRes.httpStatus,
    }),
  };
}
