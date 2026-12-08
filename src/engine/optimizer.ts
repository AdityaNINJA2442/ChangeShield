import { addDaysISO, diffDaysISO, formatShortDate } from '../lib/dates';
import type {
  Assumptions,
  DelayCurvePoint,
  DispositionOption,
  EngineeringChange,
  EscalationReport,
  POActionType,
  Recommendation,
  ScenarioConfig,
  ScenarioResult,
  UserRole,
  WhatIfOverrides,
  WorkspaceDataset,
} from '../types';
import { validateDataset } from './validate';
import { simulateScenario } from './simulate';

export interface ZeroObsolescenceResult {
  found: boolean;
  date: string | null;
  reason: string;
  bestCompromise: ScenarioResult;
}

export function buildBaselineConfig(
  change: EngineeringChange,
  whatIfOverrides?: WhatIfOverrides
): ScenarioConfig {
  return {
    effectiveDate: change.proposedEffectiveDate,
    effectivityMode: change.effectivityMode,
    poActions: {},
    expediteNewPoDays: 0,
    altSupplierOrderQty: 0,
    dispositionOption: 'return_to_vendor',
    whatIfOverrides,
  };
}

function getBestDispositionOption(
  dataset: WorkspaceDataset,
  change: EngineeringChange,
  assumptions: Assumptions
): DispositionOption {
  const oldPart = dataset.parts.find((p) => p.id === change.oldPartId);
  const candidates: DispositionOption[] = oldPart?.isServiceSpareEligible
    ? ['service_spares', 'return_to_vendor', 'rework', 'scrap']
    : ['return_to_vendor', 'rework', 'scrap'];

  return candidates.sort(
    (a, b) => assumptions.dispositionRecoveryPct[b] - assumptions.dispositionRecoveryPct[a]
  )[0];
}

function buildPoActionCombinations(
  dataset: WorkspaceDataset,
  change: EngineeringChange,
  assumptions: Assumptions
): Record<string, POActionType>[] {
  const cancellableOldPos = dataset.purchaseOrders.filter(
    (p) =>
      p.partId === change.oldPartId &&
      p.cancellable &&
      p.status !== 'InTransit' &&
      diffDaysISO(assumptions.planningDate, p.dueDate) >= p.cancellationNoticeDays
  );

  let combos: Record<string, POActionType>[] = [{}];
  for (const po of cancellableOldPos) {
    const actionsForPo: POActionType[] =
      po.status === 'Open'
        ? ['keep', 'cancel']
        : ['keep', 'cancel', 'push_out_14d', 'reduce_50pct'];
    const next: Record<string, POActionType>[] = [];
    for (const c of combos) {
      for (const act of actionsForPo) {
        next.push({ ...c, [po.id]: act });
      }
    }
    combos = next;
  }
  return combos;
}

export function optimizeChange(
  dataset: WorkspaceDataset,
  change: EngineeringChange,
  assumptions: Assumptions = dataset.assumptions,
  whatIfOverrides?: WhatIfOverrides
): {
  recommendation: Recommendation;
  delayCurve: DelayCurvePoint[];
  allFeasibleCount: number;
  evaluatedCount: number;
} {
  const dq = validateDataset(dataset);
  const baselineConfig = buildBaselineConfig(change, whatIfOverrides);
  const baseline = simulateScenario(
    dataset,
    change,
    baselineConfig,
    assumptions,
    `${change.id}-BASELINE`,
    'Baseline (Original Date)'
  );

  const bestDisp = getBestDispositionOption(dataset, change, assumptions);
  const poCombos = buildPoActionCombinations(dataset, change, assumptions);

  // Alternate non-restricted suppliers for new part
  const altSuppliers = dataset.supplierParts.filter(
    (sp) => sp.partId === change.newPartId && sp.approvalStatus === 'Conditional'
  );
  const primaryAlt = altSuppliers[0];

  const expediteOptions = [0, 3, 5];
  const altQtyOptions = primaryAlt ? [0, 600, 1200] : [0];

  const candidateDates: string[] = [];
  for (let offset = change.shiftMinDays; offset <= change.shiftMaxDays; offset++) {
    candidateDates.push(addDaysISO(change.proposedEffectiveDate, offset));
  }

  let evaluatedCount = 0;
  const feasibleResults: ScenarioResult[] = [];
  const allResults: ScenarioResult[] = [];
  const bestPerDate = new Map<string, ScenarioResult>();

  for (const date of candidateDates) {
    for (const poActions of poCombos) {
      for (const exp of expediteOptions) {
        for (const altQty of altQtyOptions) {
          const cfg: ScenarioConfig = {
            effectiveDate: date,
            effectivityMode: 'HardDate',
            poActions,
            expediteNewPoDays: exp,
            altSupplierOrderQty: altQty,
            altSupplierId: altQty > 0 ? primaryAlt?.supplierId : undefined,
            dispositionOption: bestDisp,
            whatIfOverrides,
          };
          evaluatedCount++;
          const res = simulateScenario(
            dataset,
            change,
            cfg,
            assumptions,
            `${change.id}-OPT-${evaluatedCount}`,
            `Candidate ${formatShortDate(date)}`
          );
          allResults.push(res);

          if (res.feasible) {
            feasibleResults.push(res);
          }

          const existingBest = bestPerDate.get(date);
          if (!existingBest) {
            bestPerDate.set(date, res);
          } else if (res.feasible && !existingBest.feasible) {
            bestPerDate.set(date, res);
          } else if (res.feasible === existingBest.feasible && res.totalCost < existingBest.totalCost) {
            bestPerDate.set(date, res);
          }
        }
      }
    }
  }

  // Also test Use-Up mode if change is non-mandatory
  if (!change.mandatory) {
    for (const poActions of poCombos) {
      const cfg: ScenarioConfig = {
        effectiveDate: change.proposedEffectiveDate,
        effectivityMode: 'UseUp',
        poActions,
        expediteNewPoDays: 0,
        altSupplierOrderQty: 0,
        dispositionOption: bestDisp,
        whatIfOverrides,
      };
      evaluatedCount++;
      const res = simulateScenario(
        dataset,
        change,
        cfg,
        assumptions,
        `${change.id}-USEUP-${evaluatedCount}`,
        'Use-Up Strategy'
      );
      allResults.push(res);
      if (res.feasible) feasibleResults.push(res);
    }
  }

  feasibleResults.sort((a, b) => {
    if (a.totalCost !== b.totalCost) return a.totalCost - b.totalCost;
    if (a.reuse.trulyStrandedQty !== b.reuse.trulyStrandedQty) {
      return a.reuse.trulyStrandedQty - b.reuse.trulyStrandedQty;
    }
    return a.config.effectiveDate.localeCompare(b.config.effectiveDate);
  });

  const recommended = feasibleResults[0]
    ? { ...feasibleResults[0], name: 'Recommended Feasible Plan' }
    : null;

  let escalation: EscalationReport | null = null;
  if (!recommended) {
    const sortedInfeasible = [...allResults].sort((a, b) => {
      if (a.totalShortageUnits !== b.totalShortageUnits) {
        return a.totalShortageUnits - b.totalShortageUnits;
      }
      return a.totalCost - b.totalCost;
    });
    const nearest = sortedInfeasible[0] ?? baseline;
    const nearestLabeled: ScenarioResult = {
      ...nearest,
      name: 'Nearest Compromise (NOT FEASIBLE)',
    };

    const conflictMap = new Map(
      nearestLabeled.violatedConstraints.map((v) => [v.ruleId, v])
    );
    // Include structural blocker context from R-CON-02 if restricted supplier exists
    const restrictedRule = nearestLabeled.firedRules.find(
      (r) => r.ruleId === 'R-CON-02' && r.inputsSummary.includes('restrictedOptions=1')
    );
    if (restrictedRule && !conflictMap.has(restrictedRule.ruleId)) {
      conflictMap.set(restrictedRule.ruleId, {
        ...restrictedRule,
        triggered: true,
        inputsSummary: `${restrictedRule.inputsSummary} (fast-turn supplier is Restricted)`,
      });
    }

    const conflictingConstraints = Array.from(conflictMap.values());
    const requiredOwners: UserRole[] = ['Engineering Approver', 'Procurement Approver'];

    escalation = {
      required: true,
      conflictingConstraints,
      nearestFeasiblePlan: nearestLabeled,
      requiredOwners,
      summary: `No feasible plan exists within the allowed window (${change.shiftMinDays}d to +${change.shiftMaxDays}d). Mandatory cutover (${change.proposedEffectiveDate}) conflicts with supplier lead times and approved capacity, leaving ${nearestLabeled.totalShortageUnits} units of shortage.`,
    };
  }

  // Build Delay-vs-Excess curve points across all candidate dates
  const delayCurve: DelayCurvePoint[] = candidateDates.map((date) => {
    const best = bestPerDate.get(date)!;
    return {
      date,
      shortLabel: formatShortDate(date),
      offsetDays: diffDaysISO(change.proposedEffectiveDate, date),
      strandedCostRs: best.costBreakdown.strandedCarryingCostRs,
      shortageCostRs: best.costBreakdown.shortagePenaltyRs,
      netActionCostRs:
        best.costBreakdown.cancellationFeesRs +
        best.costBreakdown.expediteCostRs +
        best.costBreakdown.procurementPremiumRs -
        best.costBreakdown.dispositionRecoveryRs,
      totalCostRs: best.totalCost,
      shortageUnits: best.totalShortageUnits,
      trulyStrandedQty: best.reuse.trulyStrandedQty,
      feasible: best.feasible,
      isOriginal: date === change.proposedEffectiveDate,
      isOptimum: recommended !== null && date === recommended.config.effectiveDate,
    };
  });

  const referenceTarget = recommended ?? escalation!.nearestFeasiblePlan;
  const deltas = {
    shortageUnitsAvoided: baseline.totalShortageUnits - referenceTarget.totalShortageUnits,
    exposureReducedRs: Math.round(
      baseline.reuse.trulyStrandedExposureRs - referenceTarget.reuse.trulyStrandedExposureRs
    ),
    totalCostSavedRs: Math.round(baseline.totalCost - referenceTarget.totalCost),
  };

  const reasons: string[] = [];
  if (recommended) {
    if (recommended.config.effectiveDate !== change.proposedEffectiveDate) {
      const shift = diffDaysISO(change.proposedEffectiveDate, recommended.config.effectiveDate);
      reasons.push(
        `Shifting effective date by ${shift > 0 ? `+${shift}` : shift} days to ${formatShortDate(recommended.config.effectiveDate)} aligns cutover with incoming ${change.newPartId} supply and eliminates ${deltas.shortageUnitsAvoided} units of line shortage.`
      );
    }
    const cancelledPos = Object.entries(recommended.config.poActions)
      .filter(([, act]) => act === 'cancel')
      .map(([id]) => id);
    if (cancelledPos.length > 0) {
      reasons.push(
        `Cancelling ${cancelledPos.join(', ')} prevents unnecessary inbound ${change.oldPartId} stock from adding to post-cutover excess.`
      );
    }
    if (recommended.config.altSupplierOrderQty > 0 && recommended.config.altSupplierId) {
      reasons.push(
        `Ordering ${recommended.config.altSupplierOrderQty} emergency units from ${recommended.config.altSupplierId} bridges supply gap during primary supplier slip.`
      );
    }
    const totalReused =
      recommended.reuse.reusableOtherProductsInHorizon +
      recommended.reuse.reusableSparesInHorizon +
      recommended.reuse.eligiblePostHorizonReuse;
    if (totalReused > 0) {
      reasons.push(
        `Downstream demand across other assemblies and service spares absorbs ${totalReused} units of ${change.oldPartId}, reducing truly stranded stock to ${recommended.reuse.trulyStrandedQty} units.`
      );
    }
  } else if (escalation) {
    reasons.push(escalation.summary);
  }

  const requiredOwner: UserRole = escalation
    ? 'Engineering Approver'
    : deltas.totalCostSavedRs > 10000 || (recommended?.reuse.trulyStrandedExposureRs ?? 0) > 10000
      ? 'Finance Approver'
      : 'Engineering Approver';

  const recommendation: Recommendation = {
    changeId: change.id,
    baseline,
    recommended,
    escalation,
    deltas,
    firedRules: referenceTarget.firedRules.filter((r) => r.triggered),
    reasons,
    requiredOwner,
    riskLevel: referenceTarget.riskLevel,
    dataQualityScore: dq.score,
    dataQualityIssues: dq.issues,
    generatedAt: new Date().toISOString(),
  };

  return {
    recommendation,
    delayCurve,
    allFeasibleCount: feasibleResults.length,
    evaluatedCount,
  };
}

export function findZeroObsolescenceDate(
  dataset: WorkspaceDataset,
  change: EngineeringChange,
  assumptions: Assumptions = dataset.assumptions,
  whatIfOverrides?: WhatIfOverrides
): ZeroObsolescenceResult {
  const bestDisp = getBestDispositionOption(dataset, change, assumptions);
  const poCombos = buildPoActionCombinations(dataset, change, assumptions);
  const altSuppliers = dataset.supplierParts.filter(
    (sp) => sp.partId === change.newPartId && sp.approvalStatus === 'Conditional'
  );
  const primaryAlt = altSuppliers[0];

  const candidates: ScenarioResult[] = [];
  for (let offset = change.shiftMinDays; offset <= change.shiftMaxDays; offset++) {
    const date = addDaysISO(change.proposedEffectiveDate, offset);
    for (const poActions of poCombos) {
      for (const exp of [0, 3, 5]) {
        for (const altQty of primaryAlt ? [0, 600] : [0]) {
          const res = simulateScenario(
            dataset,
            change,
            {
              effectiveDate: date,
              effectivityMode: 'HardDate',
              poActions,
              expediteNewPoDays: exp,
              altSupplierOrderQty: altQty,
              altSupplierId: altQty > 0 ? primaryAlt?.supplierId : undefined,
              dispositionOption: bestDisp,
              whatIfOverrides,
            },
            assumptions,
            `ZO-${date}`,
            `Zero-Obs Check ${formatShortDate(date)}`
          );
          candidates.push(res);
          if (res.feasible && res.totalShortageUnits === 0 && res.reuse.trulyStrandedQty === 0) {
            return {
              found: true,
              date,
              reason: `Earliest date achieving zero production shortage and zero truly stranded ${change.oldPartId} stock (after cross-product reuse & PO optimization).`,
              bestCompromise: res,
            };
          }
        }
      }
    }
  }

  const sorted = [...candidates].sort((a, b) => {
    if (a.feasible !== b.feasible) return a.feasible ? -1 : 1;
    if (a.totalShortageUnits !== b.totalShortageUnits) {
      return a.totalShortageUnits - b.totalShortageUnits;
    }
    if (a.reuse.trulyStrandedQty !== b.reuse.trulyStrandedQty) {
      return a.reuse.trulyStrandedQty - b.reuse.trulyStrandedQty;
    }
    return a.totalCost - b.totalCost;
  });

  const best = sorted[0];
  return {
    found: false,
    date: null,
    reason: best.feasible
      ? `No discrete cutover date in [${change.shiftMinDays}d..+${change.shiftMaxDays}d] reaches exact zero stranded stock because daily build steps (${best.reuse.trulyStrandedQty} residual units) do not align exactly with existing firm inventory. Closest feasible compromise is ${formatShortDate(best.config.effectiveDate)}.`
      : `Mandatory constraints and supplier lead times prevent a zero-shortage zero-obsolescence date within the allowed shift window.`,
    bestCompromise: best,
  };
}
