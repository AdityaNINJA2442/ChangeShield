import { addDaysISO, diffDaysISO, isWorkingDayISO, listHorizonDates } from '../lib/dates';
import type {
  Assumptions,
  BOMLine,
  CostBreakdown,
  DailySimRow,
  EngineeringChange,
  POActionType,
  PurchaseOrder,
  ReuseBreakdown,
  RiskLevel,
  RuleTrigger,
  ScenarioConfig,
  ScenarioResult,
  SupplierPart,
  WorkspaceDataset,
} from '../types';
import { runSupplierMonteCarlo } from './monteCarlo';

export interface WhereUsedNode {
  productId: string;
  productName: string;
  assemblyName: string;
  level: number;
  qtyPer: number;
  dailyProductBuild: number;
  dailyPartDemand: number;
  isTargetProduct: boolean;
}

/**
 * Multi-level BOM traversal: aggregates effective qtyPer for a part within a product
 * and returns detailed where-used breakdown across all products and service spares.
 */
export function getWhereUsedTree(
  dataset: WorkspaceDataset,
  partId: string,
  targetProductId: string
): WhereUsedNode[] {
  const nodes: WhereUsedNode[] = [];
  for (const line of dataset.bomLines) {
    if (line.partId !== partId) continue;
    const prod = dataset.products.find((p) => p.id === line.parentProductId);
    const dem = dataset.demands.find(
      (d) => !d.isServiceSpare && d.productId === line.parentProductId
    );
    const build = dem?.dailyQty ?? 0;
    nodes.push({
      productId: line.parentProductId,
      productName: prod?.name ?? line.parentProductId,
      assemblyName: line.parentAssemblyName,
      level: line.level,
      qtyPer: line.qtyPer,
      dailyProductBuild: build,
      dailyPartDemand: build * line.qtyPer,
      isTargetProduct: line.parentProductId === targetProductId,
    });
  }
  return nodes;
}

export function getEffectivePartQtyPer(bomLines: BOMLine[], productId: string, partId: string): number {
  return bomLines
    .filter((b) => b.parentProductId === productId && b.partId === partId)
    .reduce((sum, b) => sum + b.qtyPer, 0);
}

export function getOpeningInventory(dataset: WorkspaceDataset, partId: string): number {
  return dataset.inventory
    .filter((i) => i.partId === partId)
    .reduce((sum, i) => sum + i.qty, 0);
}

function getEffectivePoArrivalAndQty(
  po: PurchaseOrder,
  action: POActionType,
  slipDays: number,
  expediteDays: number,
  isPrimaryExpeditedPo: boolean
): { arrivalDate: string; qty: number; cancelledQty: number; feeRs: number } {
  if (action === 'cancel' || po.status === 'Cancelled') {
    return {
      arrivalDate: po.dueDate,
      qty: 0,
      cancelledQty: po.qty,
      feeRs: po.qty * po.unitPrice * (po.cancellationFeePct / 100),
    };
  }

  let shift = slipDays;
  if (action === 'push_out_7d') shift += 7;
  if (action === 'push_out_14d') shift += 14;
  if (isPrimaryExpeditedPo && expediteDays > 0) shift -= expediteDays;

  const qty = action === 'reduce_50pct' ? Math.round(po.qty * 0.5) : po.qty;
  const cancelledQty = po.qty - qty;
  const feeRs = cancelledQty * po.unitPrice * (po.cancellationFeePct / 100);

  return {
    arrivalDate: addDaysISO(po.dueDate, shift),
    qty,
    cancelledQty,
    feeRs,
  };
}

/**
 * Pure, deterministic daily time-phased material simulation.
 * Formulas:
 * - available(t) = opening(t) + receipts(t)
 * - consumed(t) = min(available(t), demand(t))
 * - shortage(t) = max(0, demand(t) - available(t))
 * - ending(t) = available(t) - consumed(t)
 */
export function simulateScenario(
  dataset: WorkspaceDataset,
  change: EngineeringChange,
  config: ScenarioConfig,
  assumptions: Assumptions = dataset.assumptions,
  scenarioId = 'sim',
  scenarioName = 'Simulated Scenario'
): ScenarioResult {
  const planningDate = assumptions.planningDate;
  const dates = listHorizonDates(planningDate, assumptions.horizonDays);
  const oldPart = dataset.parts.find((p) => p.id === change.oldPartId);
  const newPart = dataset.parts.find((p) => p.id === change.newPartId);
  const oldUnitCost = oldPart?.unitCost ?? 0;
  const newUnitCost = newPart?.unitCost ?? 0;

  const whereUsed = getWhereUsedTree(dataset, change.oldPartId, change.targetProductId);
  const targetNode = whereUsed.find((w) => w.isTargetProduct);
  const baseTargetDaily = targetNode?.dailyPartDemand ?? 0;
  const baseOtherProductsDaily = whereUsed
    .filter((w) => !w.isTargetProduct)
    .reduce((sum, w) => sum + w.dailyPartDemand, 0);
  const baseSparesDaily = dataset.demands
    .filter((d) => d.isServiceSpare && d.partId === change.oldPartId)
    .reduce((sum, d) => sum + d.dailyQty, 0);

  const demandMult = 1 + (config.whatIfOverrides?.demandMultiplierPct ?? 0) / 100;
  const slips = config.whatIfOverrides?.supplierSlipDays ?? {};
  const forcedCancelled = new Set(config.whatIfOverrides?.forcedCancelledPoIds ?? []);

  // Prepare PO receipts map by date
  const oldPoReceipts = new Map<string, number>();
  const newPoReceipts = new Map<string, number>();
  let cancellationFeesRs = 0;

  const relevantOldPos = dataset.purchaseOrders.filter((p) => p.partId === change.oldPartId);
  const relevantNewPos = dataset.purchaseOrders.filter((p) => p.partId === change.newPartId);

  // Earliest firm/open new-part PO eligible for expedite
  const sortedNewPos = [...relevantNewPos].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const primaryNewPo = sortedNewPos[0];

  for (const po of relevantOldPos) {
    const rawAction: POActionType = forcedCancelled.has(po.id)
      ? 'cancel'
      : (config.poActions[po.id] ?? 'keep');
    const slip = slips[po.supplierId] ?? 0;
    const res = getEffectivePoArrivalAndQty(po, rawAction, slip, 0, false);
    cancellationFeesRs += res.feeRs;
    if (res.qty > 0) {
      oldPoReceipts.set(res.arrivalDate, (oldPoReceipts.get(res.arrivalDate) ?? 0) + res.qty);
    }
  }

  for (const po of relevantNewPos) {
    const rawAction: POActionType = forcedCancelled.has(po.id)
      ? 'cancel'
      : (config.poActions[po.id] ?? 'keep');
    const slip = slips[po.supplierId] ?? 0;
    const isPrimary = primaryNewPo?.id === po.id;
    const res = getEffectivePoArrivalAndQty(
      po,
      rawAction,
      slip,
      config.expediteNewPoDays,
      isPrimary
    );
    cancellationFeesRs += res.feeRs;
    if (res.qty > 0) {
      newPoReceipts.set(res.arrivalDate, (newPoReceipts.get(res.arrivalDate) ?? 0) + res.qty);
    }
  }

  // Alternate supplier order (e.g. Supplier C)
  let altSupplierPart: SupplierPart | undefined;
  let procurementPremiumRs = 0;
  if (config.altSupplierOrderQty > 0 && config.altSupplierId) {
    altSupplierPart = dataset.supplierParts.find(
      (sp) => sp.supplierId === config.altSupplierId && sp.partId === change.newPartId
    );
    if (altSupplierPart) {
      const slip = slips[altSupplierPart.supplierId] ?? 0;
      const arrivalIso = addDaysISO(planningDate, altSupplierPart.leadTimeModeDays + slip);
      newPoReceipts.set(
        arrivalIso,
        (newPoReceipts.get(arrivalIso) ?? 0) + config.altSupplierOrderQty
      );
      procurementPremiumRs =
        config.altSupplierOrderQty * Math.max(0, altSupplierPart.unitPrice - newUnitCost);
    }
  }

  let oldStock = getOpeningInventory(dataset, change.oldPartId);
  let newStock = getOpeningInventory(dataset, change.newPartId);

  // Include any receipts scheduled prior to planningDate (normally 0, safe guard)
  let switchedInUseUp = false;
  let realizedEffectiveDate = config.effectiveDate;

  const dailyRows: DailySimRow[] = [];
  let totalNewShortage = 0;
  let totalOldShortage = 0;
  let reusableOtherProductsInHorizon = 0;
  let reusableSparesInHorizon = 0;
  let grossOldPoolFromE = 0;
  let firstNewShortageOrDepletionDate: string | null = null;
  let capturedPoolAtE = false;

  for (let dayIndex = 0; dayIndex < dates.length; dayIndex++) {
    const date = dates[dayIndex];
    const isWorking = isWorkingDayISO(date, assumptions.workingDaysMonSat);
    const oldOpening = oldStock;
    const newOpening = newStock;

    const oldRec = oldPoReceipts.get(date) ?? 0;
    const newRec = newPoReceipts.get(date) ?? 0;

    const targetReq = isWorking ? Math.round(baseTargetDaily * demandMult) : 0;
    const otherReq = isWorking ? Math.round(baseOtherProductsDaily * demandMult) : 0;
    const sparesReq = isWorking ? Math.round(baseSparesDaily * demandMult) : 0;
    const reuseReq = otherReq + sparesReq;

    let targetUsesNew = false;
    if (config.effectivityMode === 'HardDate') {
      targetUsesNew = date >= config.effectiveDate;
    } else {
      // Use-up mode: consume old until old available cannot cover target+reuse or past maxUseUpDate
      if (switchedInUseUp) {
        targetUsesNew = true;
      } else if (change.maxUseUpDate && date > change.maxUseUpDate) {
        switchedInUseUp = true;
        realizedEffectiveDate = date;
        targetUsesNew = true;
      } else if (oldOpening + oldRec < targetReq + reuseReq && isWorking) {
        switchedInUseUp = true;
        realizedEffectiveDate = date;
        targetUsesNew = true;
      }
    }

    if (targetUsesNew && !capturedPoolAtE) {
      grossOldPoolFromE += oldOpening;
      capturedPoolAtE = true;
    }
    if (capturedPoolAtE) {
      grossOldPoolFromE += oldRec;
    }

    const oldTargetConsumption = !targetUsesNew ? targetReq : 0;
    const oldTotalReq = oldTargetConsumption + reuseReq;
    const oldAvailable = oldOpening + oldRec;
    const oldConsumed = Math.min(oldAvailable, oldTotalReq);
    const oldShort = Math.max(0, oldTotalReq - oldAvailable);
    const oldEnding = oldAvailable - oldConsumed;

    // Allocate actual reuse consumption proportionally when old stock covers reuse
    if (targetUsesNew && oldTotalReq > 0) {
      const ratio = oldConsumed / oldTotalReq;
      reusableOtherProductsInHorizon += Math.round(otherReq * ratio);
      reusableSparesInHorizon += Math.round(sparesReq * ratio);
    }

    const newReq = targetUsesNew ? targetReq : 0;
    const newAvailable = newOpening + newRec;
    const newConsumed = Math.min(newAvailable, newReq);
    const newShort = Math.max(0, newReq - newAvailable);
    const newEnding = newAvailable - newConsumed;

    if (newReq > 0 && newEnding === 0 && !firstNewShortageOrDepletionDate) {
      firstNewShortageOrDepletionDate = date;
    }

    totalOldShortage += oldShort;
    totalNewShortage += newShort;

    oldStock = oldEnding;
    newStock = newEnding;

    dailyRows.push({
      dayIndex,
      date,
      isWorkingDay: isWorking,
      oldOpening,
      oldReceipts: oldRec,
      oldTargetConsumption,
      oldReuseConsumption: reuseReq,
      oldShortage: oldShort,
      oldEnding,
      newOpening,
      newReceipts: newRec,
      newConsumption: newConsumed,
      newShortage: newShort,
      newEnding,
      cumulativeExcessOld: targetUsesNew ? oldEnding : 0,
    });
  }

  const effectiveEvalDate =
    config.effectivityMode === 'UseUp' ? realizedEffectiveDate : config.effectiveDate;

  const oldEndingAtHorizon = dailyRows[dailyRows.length - 1]?.oldEnding ?? 0;
  const grossExposureRs = oldEndingAtHorizon * oldUnitCost;
  const postHorizonDailyReuse = Math.round((baseOtherProductsDaily + baseSparesDaily) * demandMult);
  const eligiblePostHorizonReuse = Math.min(
    oldEndingAtHorizon,
    postHorizonDailyReuse * assumptions.postHorizonReuseWorkingDays
  );
  const trulyStrandedQty = Math.max(0, oldEndingAtHorizon - eligiblePostHorizonReuse);
  const trulyStrandedExposureRs = trulyStrandedQty * oldUnitCost;
  const recoveryPct = assumptions.dispositionRecoveryPct[config.dispositionOption] ?? 0;
  const dispositionRecoveryRs = trulyStrandedExposureRs * (recoveryPct / 100);
  const netExposureAfterDispositionRs = Math.max(0, trulyStrandedExposureRs - dispositionRecoveryRs);

  const reuse: ReuseBreakdown = {
    grossOldPoolFromE: capturedPoolAtE ? grossOldPoolFromE : oldEndingAtHorizon,
    oldEndingAtHorizon,
    grossExposureRs,
    reusableOtherProductsInHorizon,
    reusableSparesInHorizon,
    eligiblePostHorizonReuse,
    trulyStrandedQty,
    trulyStrandedExposureRs,
    dispositionRecoveryRs,
    netExposureAfterDispositionRs,
    byConsumer: [
      { label: 'Other Products (in horizon)', qty: reusableOtherProductsInHorizon, type: 'other_product' },
      { label: 'Service Spares (in horizon)', qty: reusableSparesInHorizon, type: 'service_spares' },
      { label: 'Post-Horizon Reuse Window', qty: eligiblePostHorizonReuse, type: 'post_horizon' },
      { label: 'Truly Stranded (net)', qty: trulyStrandedQty, type: 'stranded' },
    ],
  };

  const totalShortageUnits = totalNewShortage + totalOldShortage;
  const strandedCarryingCostRs = trulyStrandedExposureRs * assumptions.carryingCostFactor;
  const shortagePenaltyRs = totalShortageUnits * assumptions.shortagePenaltyPerUnit;
  const expediteCostRs = config.expediteNewPoDays * assumptions.expediteCostPerDay;
  const totalCostRs =
    strandedCarryingCostRs +
    shortagePenaltyRs +
    procurementPremiumRs +
    cancellationFeesRs +
    expediteCostRs -
    dispositionRecoveryRs;

  const costBreakdown: CostBreakdown = {
    strandedCarryingCostRs: Math.round(strandedCarryingCostRs),
    shortagePenaltyRs: Math.round(shortagePenaltyRs),
    procurementPremiumRs: Math.round(procurementPremiumRs),
    cancellationFeesRs: Math.round(cancellationFeesRs),
    expediteCostRs: Math.round(expediteCostRs),
    dispositionRecoveryRs: Math.round(dispositionRecoveryRs),
    totalCostRs: Math.round(totalCostRs),
  };

  // Monte Carlo for primary new-part supplier
  const newSpList = dataset.supplierParts.filter((sp) => sp.partId === change.newPartId);
  const primarySupplierPart =
    newSpList.find((sp) => sp.supplierId === primaryNewPo?.supplierId) ??
    newSpList.find((sp) => sp.approvalStatus === 'Approved') ??
    newSpList[0];
  const primarySupplier =
    dataset.suppliers.find((s) => s.id === primarySupplierPart?.supplierId) ?? dataset.suppliers[0];

  // Needed-by date for incoming PO-8001/PO-8101: first day on-hand new stock depletes from E
  const neededByDate = firstNewShortageOrDepletionDate ?? addDaysISO(effectiveEvalDate, 2);

  const monteCarlo = primarySupplierPart
    ? runSupplierMonteCarlo({
        planningDate,
        neededByDate,
        supplier: primarySupplier,
        supplierPart: primarySupplierPart,
        allSupplierPartsForPart: newSpList,
        slipDays: slips[primarySupplier.id] ?? 0,
        expediteDays: config.expediteNewPoDays,
        runs: 2000,
        seed: 20261203,
      })
    : {
        runs: 2000,
        seed: 20261203,
        supplierId: 'NONE',
        supplierName: 'No Supplier',
        p50ArrivalDate: planningDate,
        p90ArrivalDate: planningDate,
        meanLeadTimeDays: 0,
        onTimeProbability: 0,
        neededByDate,
        histogram: [],
        singleSourceExposure: true,
      };

  // Rule evaluation (hard constraints + advisory rules)
  const firedRules = evaluateRules({
    dataset,
    change,
    config,
    effectiveEvalDate,
    assumptions,
    totalNewShortage,
    totalOldShortage,
    reuse,
    monteCarlo,
    altSupplierPart,
    slips,
    relevantNewPos,
  });

  const violatedConstraints = firedRules.filter((r) => r.hardConstraint && r.triggered);
  const feasible = violatedConstraints.length === 0;

  let riskLevel: RiskLevel = 'Low';
  if (!feasible || totalShortageUnits > 200) riskLevel = 'Critical';
  else if (
    totalShortageUnits > 0 ||
    monteCarlo.onTimeProbability < assumptions.onTimeProbabilityThreshold ||
    trulyStrandedQty > 500
  ) {
    riskLevel = 'High';
  } else if (monteCarlo.singleSourceExposure || trulyStrandedQty > 0) {
    riskLevel = 'Medium';
  }

  return {
    id: scenarioId,
    name: scenarioName,
    config,
    dailyRows,
    totalNewShortage,
    totalOldShortage,
    totalShortageUnits,
    reuse,
    totalCost: costBreakdown.totalCostRs,
    costBreakdown,
    feasible,
    violatedConstraints,
    firedRules,
    riskLevel,
    monteCarlo,
  };
}

function evaluateRules(ctx: {
  dataset: WorkspaceDataset;
  change: EngineeringChange;
  config: ScenarioConfig;
  effectiveEvalDate: string;
  assumptions: Assumptions;
  totalNewShortage: number;
  totalOldShortage: number;
  reuse: ReuseBreakdown;
  monteCarlo: ReturnType<typeof runSupplierMonteCarlo>;
  altSupplierPart?: SupplierPart;
  slips: Record<string, number>;
  relevantNewPos: PurchaseOrder[];
}): RuleTrigger[] {
  const {
    dataset,
    change,
    config,
    effectiveEvalDate,
    assumptions,
    totalNewShortage,
    totalOldShortage,
    reuse,
    monteCarlo,
    altSupplierPart,
    relevantNewPos,
  } = ctx;

  const rules: RuleTrigger[] = [];

  // R-CON-01: Mandatory/safety changes cannot be delayed past proposed effective date
  const delayDays = diffDaysISO(change.proposedEffectiveDate, effectiveEvalDate);
  rules.push({
    ruleId: 'R-CON-01',
    name: 'Mandatory Cutover Lock',
    condition: 'Mandatory/regulatory changes cannot be delayed past the proposed effective date.',
    inputsSummary: `mandatory=${change.mandatory}, proposed=${change.proposedEffectiveDate}, candidate=${effectiveEvalDate} (shift ${delayDays}d)`,
    severity: 'blocker',
    hardConstraint: true,
    triggered: change.mandatory && delayDays > 0,
  });

  // R-CON-02: Restricted suppliers cannot be used
  const restrictedUsed =
    altSupplierPart !== undefined &&
    config.altSupplierOrderQty > 0 &&
    altSupplierPart.approvalStatus === 'Restricted';
  const restrictedSpCount = dataset.supplierParts.filter(
    (sp) => sp.partId === change.newPartId && sp.approvalStatus === 'Restricted'
  ).length;
  rules.push({
    ruleId: 'R-CON-02',
    name: 'Restricted Supplier Ban',
    condition: 'Parts cannot be procured from suppliers marked Restricted.',
    inputsSummary: `altSupplier=${config.altSupplierId ?? 'none'}, status=${altSupplierPart?.approvalStatus ?? 'N/A'}, restrictedOptions=${restrictedSpCount}`,
    severity: 'blocker',
    hardConstraint: true,
    triggered: restrictedUsed,
  });

  // R-CON-03: Effective date within allowed engineering shift window
  const minAllowed = addDaysISO(change.proposedEffectiveDate, change.shiftMinDays);
  const maxAllowed = addDaysISO(change.proposedEffectiveDate, change.shiftMaxDays);
  const outOfWindow = effectiveEvalDate < minAllowed || effectiveEvalDate > maxAllowed;
  rules.push({
    ruleId: 'R-CON-03',
    name: 'Engineering Shift Window',
    condition: 'Effective date must fall within allowed engineering shift window.',
    inputsSummary: `window=[${minAllowed}..${maxAllowed}], candidate=${effectiveEvalDate}`,
    severity: 'blocker',
    hardConstraint: true,
    triggered: outOfWindow,
  });

  // R-CON-04: Production line continuity (zero unmitigated shortage)
  const totalShort = totalNewShortage + totalOldShortage;
  rules.push({
    ruleId: 'R-CON-04',
    name: 'Zero Line-Stoppage Constraint',
    condition: 'Feasible plans must prevent unmitigated production shortage across the 45-day horizon.',
    inputsSummary: `newPartShortage=${totalNewShortage}, oldPartShortage=${totalOldShortage}, total=${totalShort} units`,
    severity: 'blocker',
    hardConstraint: true,
    triggered: totalShort > 0,
  });

  // R-PO-01 & R-PO-02: PO cancellation rules
  let nonCancellableViolated = false;
  let noticeViolated = false;
  const poViolations: string[] = [];

  for (const [poId, action] of Object.entries(config.poActions)) {
    if (action !== 'cancel' && action !== 'reduce_50pct') continue;
    const po = dataset.purchaseOrders.find((p) => p.id === poId);
    if (!po) continue;
    if (!po.cancellable || po.status === 'InTransit') {
      nonCancellableViolated = true;
      poViolations.push(`${po.id} (${po.status}, non-cancellable)`);
    } else {
      const daysUntilDue = diffDaysISO(assumptions.planningDate, po.dueDate);
      if (daysUntilDue < po.cancellationNoticeDays) {
        noticeViolated = true;
        poViolations.push(`${po.id} (notice ${po.cancellationNoticeDays}d > ${daysUntilDue}d remaining)`);
      }
    }
  }

  rules.push({
    ruleId: 'R-PO-01',
    name: 'Non-Cancellable PO Lock',
    condition: 'In-transit or non-cancellable POs cannot be cancelled or reduced.',
    inputsSummary: nonCancellableViolated ? poViolations.join('; ') : 'All PO actions respect cancellability',
    severity: 'blocker',
    hardConstraint: true,
    triggered: nonCancellableViolated,
  });

  rules.push({
    ruleId: 'R-PO-02',
    name: 'PO Cancellation Notice Period',
    condition: 'PO cancellation requires lead notice <= days remaining until due date.',
    inputsSummary: noticeViolated ? poViolations.join('; ') : `planningDate=${assumptions.planningDate}`,
    severity: 'blocker',
    hardConstraint: true,
    triggered: noticeViolated,
  });

  // R-SUP-02: Supplier weekly capacity respected
  let capacityExceeded = false;
  let capDetails = 'Within supplier weekly capacity';
  if (altSupplierPart && config.altSupplierOrderQty > altSupplierPart.weeklyCapacity) {
    capacityExceeded = true;
    capDetails = `${altSupplierPart.supplierId} order ${config.altSupplierOrderQty} > weekly cap ${altSupplierPart.weeklyCapacity}`;
  }
  for (const po of relevantNewPos) {
    const sp = dataset.supplierParts.find(
      (s) => s.supplierId === po.supplierId && s.partId === po.partId
    );
    if (sp && po.qty > sp.weeklyCapacity) {
      capacityExceeded = true;
      capDetails = `${po.id} qty ${po.qty} > ${po.supplierId} weekly cap ${sp.weeklyCapacity}`;
    }
  }
  rules.push({
    ruleId: 'R-SUP-02',
    name: 'Supplier Weekly Capacity',
    condition: 'Order volume in a week cannot exceed qualified supplier weekly capacity.',
    inputsSummary: capDetails,
    severity: 'blocker',
    hardConstraint: true,
    triggered: capacityExceeded,
  });

  // Advisory / Diagnostic Rules
  rules.push({
    ruleId: 'R-INV-01',
    name: 'Material Shortage Detected',
    condition: 'Daily requirement exceeds opening stock + scheduled receipts.',
    inputsSummary: `newShortage=${totalNewShortage}, oldShortage=${totalOldShortage}`,
    severity: 'critical',
    hardConstraint: false,
    triggered: totalShort > 0,
  });

  rules.push({
    ruleId: 'R-INV-02',
    name: 'Stranded Old Stock Exposure',
    condition: 'Old part inventory exceeds horizon consumption and eligible post-horizon reuse.',
    inputsSummary: `oldEnding=${reuse.oldEndingAtHorizon}, trulyStranded=${reuse.trulyStrandedQty} units (Rs ${Math.round(reuse.trulyStrandedExposureRs)})`,
    severity: 'warning',
    hardConstraint: false,
    triggered: reuse.trulyStrandedQty > 0,
  });

  const totalReuse = reuse.reusableOtherProductsInHorizon + reuse.reusableSparesInHorizon + reuse.eligiblePostHorizonReuse;
  rules.push({
    ruleId: 'R-REUSE-01',
    name: 'Cross-Product & Spares Reuse',
    condition: 'Old part remains active in other assemblies or service-spares demand.',
    inputsSummary: `otherProducts=${reuse.reusableOtherProductsInHorizon}, spares=${reuse.reusableSparesInHorizon}, postHorizon=${reuse.eligiblePostHorizonReuse}`,
    severity: 'info',
    hardConstraint: false,
    triggered: totalReuse > 0,
  });

  rules.push({
    ruleId: 'R-SUP-01',
    name: 'Single-Source Exposure',
    condition: 'New part has <= 1 fully Approved supplier.',
    inputsSummary: `supplier=${monteCarlo.supplierName}, singleSource=${monteCarlo.singleSourceExposure}`,
    severity: 'warning',
    hardConstraint: false,
    triggered: monteCarlo.singleSourceExposure,
  });

  rules.push({
    ruleId: 'R-SUP-03',
    name: 'On-Time Delivery Probability Below Threshold',
    condition: `Monte Carlo P(arrival <= needed date) < ${Math.round(assumptions.onTimeProbabilityThreshold * 100)}%.`,
    inputsSummary: `P(onTime)=${Math.round(monteCarlo.onTimeProbability * 100)}%, P50=${monteCarlo.p50ArrivalDate}, P90=${monteCarlo.p90ArrivalDate}, needed=${monteCarlo.neededByDate}`,
    severity: 'warning',
    hardConstraint: false,
    triggered: monteCarlo.onTimeProbability < assumptions.onTimeProbabilityThreshold,
  });

  rules.push({
    ruleId: 'R-DISP-01',
    name: 'Stranded Stock Disposition Available',
    condition: 'Net stranded stock can recover value via RTV, spares allocation, rework, or scrap.',
    inputsSummary: `option=${config.dispositionOption}, recovery=Rs ${Math.round(reuse.dispositionRecoveryRs)}`,
    severity: 'info',
    hardConstraint: false,
    triggered: reuse.trulyStrandedQty > 0,
  });

  return rules;
}
