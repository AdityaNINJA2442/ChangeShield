import { SEED_DATA } from '../../data/seed';
import { optimizeChange, buildBaselineConfig } from '../optimizer';
import { simulateScenario } from '../simulate';
import { runSupplierMonteCarlo } from '../monteCarlo';
import { validateDataset } from '../validate';

export interface SelfTestCheckResult {
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

export function runEngineSelfTests(): SelfTestCheckResult[] {
  const results: SelfTestCheckResult[] = [];
  const ec1 = SEED_DATA.changes.find((c) => c.id === 'EC-2026-001')!;
  const ec2 = SEED_DATA.changes.find((c) => c.id === 'EC-2026-002')!;

  // 1. Stock conservation & shortage formula invariants
  const baseline1 = simulateScenario(
    SEED_DATA,
    ec1,
    buildBaselineConfig(ec1),
    SEED_DATA.assumptions,
    'TEST-CONSERVE',
    'Test Conservation'
  );

  let conservationOk = true;
  let shortageFormulaOk = true;
  for (const row of baseline1.dailyRows) {
    const expectedOldConsumed = Math.min(
      row.oldOpening + row.oldReceipts,
      row.oldTargetConsumption + row.oldReuseConsumption
    );
    const expectedOldEnd = row.oldOpening + row.oldReceipts - expectedOldConsumed;
    const expectedOldShort = Math.max(
      0,
      row.oldTargetConsumption + row.oldReuseConsumption - (row.oldOpening + row.oldReceipts)
    );
    const expectedNewConsumed = Math.min(row.newOpening + row.newReceipts, row.newConsumption + row.newShortage);
    const expectedNewEnd = row.newOpening + row.newReceipts - expectedNewConsumed;
    const expectedNewShort = Math.max(
      0,
      row.newConsumption + row.newShortage - (row.newOpening + row.newReceipts)
    );

    if (row.oldEnding !== expectedOldEnd || row.newEnding !== expectedNewEnd) {
      conservationOk = false;
    }
    if (row.oldShortage !== expectedOldShort || row.newShortage !== expectedNewShort) {
      shortageFormulaOk = false;
    }
  }

  results.push({
    id: 'TEST-01',
    name: 'Daily Stock Conservation Invariant',
    passed: conservationOk && baseline1.dailyRows.length === SEED_DATA.assumptions.horizonDays,
    details: conservationOk
      ? `Verified across all ${baseline1.dailyRows.length} days: opening + receipts - consumed == ending.`
      : 'Stock conservation balance mismatch detected.',
  });

  results.push({
    id: 'TEST-02',
    name: 'Daily Shortage Formula Invariant',
    passed: shortageFormulaOk,
    details: shortageFormulaOk
      ? 'Verified shortage(t) === max(0, required(t) - available(t)) on every day.'
      : 'Shortage invariant violated.',
  });

  // 2. No double-counting of POs or demands
  const totalOldReceipts = baseline1.dailyRows.reduce((s, r) => s + r.oldReceipts, 0);
  const expectedOldPoTotal = SEED_DATA.purchaseOrders
    .filter((p) => p.partId === ec1.oldPartId)
    .reduce((s, p) => s + p.qty, 0);
  const noDoubleCount = totalOldReceipts === expectedOldPoTotal;

  results.push({
    id: 'TEST-03',
    name: 'No PO Receipt Double-Counting',
    passed: noDoubleCount,
    details: `Simulated old-part receipts (${totalOldReceipts}) == sum of open POs (${expectedOldPoTotal}).`,
  });

  // 3. Hero Scenario EC-2026-001 expectations
  const opt1 = optimizeChange(SEED_DATA, ec1, SEED_DATA.assumptions);
  const rec1 = opt1.recommendation.recommended;
  const heroBaselineOk =
    baseline1.totalNewShortage === 1100 &&
    baseline1.reuse.trulyStrandedQty >= 1500 &&
    !baseline1.feasible;
  const heroOptOk =
    rec1 !== null &&
    rec1.feasible &&
    rec1.totalShortageUnits === 0 &&
    rec1.config.effectiveDate >= '2026-12-15' &&
    rec1.config.effectiveDate <= '2026-12-17' &&
    rec1.config.poActions['PO-7003'] === 'cancel' &&
    rec1.reuse.trulyStrandedQty === 0;

  results.push({
    id: 'TEST-04',
    name: 'Hero Scenario Baseline (8 Dec) Deficit',
    passed: heroBaselineOk,
    details: `Baseline 8 Dec computes ${baseline1.totalNewShortage} units shortage & ${baseline1.reuse.trulyStrandedQty} truly stranded units (expected ~1,100 shortage).`,
  });

  results.push({
    id: 'TEST-05',
    name: 'Hero Scenario Optimizer Recommendation',
    passed: heroOptOk,
    details: rec1
      ? `Recommended ${rec1.config.effectiveDate} cancels PO-7003, achieves 0 shortage & ${rec1.reuse.trulyStrandedQty} truly stranded units.`
      : 'No recommendation produced.',
  });

  // 4. Hard constraints never violated by ranked plan
  const hardConstraintSafe = rec1 !== null && rec1.violatedConstraints.length === 0;
  results.push({
    id: 'TEST-06',
    name: 'Hard Constraint Enforcement',
    passed: hardConstraintSafe,
    details: hardConstraintSafe
      ? `Evaluated ${opt1.evaluatedCount} plans; ${opt1.allFeasibleCount} feasible; 0 hard constraints violated.`
      : 'Hard constraint violated in ranked plan.',
  });

  // 5. Escalation Scenario EC-2026-002
  const opt2 = optimizeChange(SEED_DATA, ec2, SEED_DATA.assumptions);
  const escalationOk =
    opt2.recommendation.recommended === null &&
    opt2.recommendation.escalation !== null &&
    opt2.recommendation.escalation.required &&
    opt2.recommendation.escalation.conflictingConstraints.length >= 2;

  results.push({
    id: 'TEST-07',
    name: 'Mandatory Conflict Escalation (EC-2026-002)',
    passed: escalationOk,
    details: opt2.recommendation.escalation
      ? `Triggered escalation with ${opt2.recommendation.escalation.conflictingConstraints.length} named conflicting constraints.`
      : 'Failed to escalate infeasible mandatory change.',
  });

  // 6. Seeded Monte Carlo Reproducibility + What-If Slip sensitivity
  const supB = SEED_DATA.suppliers.find((s) => s.id === 'SUP-B')!;
  const spB = SEED_DATA.supplierParts.find((sp) => sp.id === 'SP-A102-B')!;
  const allSpA102 = SEED_DATA.supplierParts.filter((sp) => sp.partId === 'SCREW-A102');

  const mc1 = runSupplierMonteCarlo({
    planningDate: SEED_DATA.assumptions.planningDate,
    neededByDate: '2026-12-17',
    supplier: supB,
    supplierPart: spB,
    allSupplierPartsForPart: allSpA102,
    slipDays: 0,
  });
  const mc2 = runSupplierMonteCarlo({
    planningDate: SEED_DATA.assumptions.planningDate,
    neededByDate: '2026-12-17',
    supplier: supB,
    supplierPart: spB,
    allSupplierPartsForPart: allSpA102,
    slipDays: 0,
  });
  const mcSlipped = runSupplierMonteCarlo({
    planningDate: SEED_DATA.assumptions.planningDate,
    neededByDate: '2026-12-17',
    supplier: supB,
    supplierPart: spB,
    allSupplierPartsForPart: allSpA102,
    slipDays: 10,
  });

  const mcDeterministic =
    mc1.onTimeProbability === mc2.onTimeProbability &&
    mc1.p50ArrivalDate === mc2.p50ArrivalDate &&
    mcSlipped.onTimeProbability < mc1.onTimeProbability;

  results.push({
    id: 'TEST-08',
    name: 'Seeded Monte Carlo & Slip Sensitivity',
    passed: mcDeterministic,
    details: `Baseline P(on-time)=${Math.round(mc1.onTimeProbability * 100)}%, deterministic repeat=${Math.round(mc2.onTimeProbability * 100)}%, +10d slip=${Math.round(mcSlipped.onTimeProbability * 100)}%.`,
  });

  // 7. Data Quality validation check
  const dq = validateDataset(SEED_DATA);
  results.push({
    id: 'TEST-09',
    name: 'Seed Data Integrity & Quality Score',
    passed: dq.score === 100 && dq.issues.length === 0,
    details: `Score ${dq.score}/100 across ${dq.checkedRecords} validated records (${dq.issues.length} issues).`,
  });

  return results;
}
