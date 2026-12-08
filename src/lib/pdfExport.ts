import { jsPDF } from 'jspdf';
import { formatDisplayDate } from './dates';
import { formatQty, formatRs } from './format';
import type { EngineeringChange, Recommendation, ScenarioResult } from '../types';

export function exportDecisionPackPdf(params: {
  change: EngineeringChange;
  recommendation: Recommendation;
  activeScenario: ScenarioResult;
  narrativeText: string;
  narrativeMode: 'ai_verified' | 'template';
  supplierEmail: string;
}): void {
  const { change, recommendation, activeScenario, narrativeText, narrativeMode, supplierEmail } =
    params;

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 44;
  const maxWidth = 507;
  let y = 48;

  const ensureSpace = (needed: number) => {
    if (y + needed > 780) {
      doc.addPage();
      y = 48;
    }
  };

  const addHeading = (title: string) => {
    ensureSpace(32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, y);
    y += 6;
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, y, margin + maxWidth, y);
    y += 14;
  };

  const addBody = (text: string, mono = false, size = 9.5) => {
    doc.setFont(mono ? 'courier' : 'helvetica', 'normal');
    doc.setFontSize(size);
    doc.setTextColor(30, 41, 59);
    const lines = doc.splitTextToSize(text, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(14);
      doc.text(line, margin, y);
      y += 13;
    }
    y += 4;
  };

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(14, 19, 24);
  doc.text('ChangeShield — Change Decision Record', margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Change ID: ${change.id}  |  Status: ${change.status}  |  Owner: ${change.owner}  |  Data Quality: ${recommendation.dataQualityScore}/100`,
    margin,
    y
  );
  y += 22;

  // 1. Change Summary
  addHeading('1. Engineering Change Summary');
  addBody(`Title: ${change.title}`);
  addBody(
    `Transition: ${change.oldPartId} -> ${change.newPartId} on Product ${change.targetProductId}`
  );
  addBody(
    `Reason: ${change.reason} (${change.mandatory ? 'Mandatory' : 'Optional'}) | Proposed Date: ${formatDisplayDate(change.proposedEffectiveDate)} | Shift Window: ${change.shiftMinDays}d to +${change.shiftMaxDays}d`
  );

  // 2. Chosen Scenario vs Baseline
  addHeading('2. Scenario Comparison (Synthetic ERP/ECM Data)');
  const chosen = recommendation.recommended ?? activeScenario;
  const rows = [
    `Baseline (${formatDisplayDate(recommendation.baseline.config.effectiveDate)}): Shortage ${formatQty(recommendation.baseline.totalShortageUnits)} units | Truly Stranded ${formatQty(recommendation.baseline.reuse.trulyStrandedQty)} units (${formatRs(recommendation.baseline.reuse.trulyStrandedExposureRs)} exposure, not realized loss) | Total Cost ${formatRs(recommendation.baseline.totalCost)}`,
    `Chosen/Recommended (${formatDisplayDate(chosen.config.effectiveDate)}, ${chosen.feasible ? 'FEASIBLE' : 'NOT FEASIBLE'}): Shortage ${formatQty(chosen.totalShortageUnits)} units | Truly Stranded ${formatQty(chosen.reuse.trulyStrandedQty)} units (${formatRs(chosen.reuse.trulyStrandedExposureRs)} exposure) | Total Cost ${formatRs(chosen.totalCost)}`,
    `Deltas vs Baseline: Shortage Avoided = ${formatQty(recommendation.deltas.shortageUnitsAvoided)} units | Exposure Reduced = ${formatRs(recommendation.deltas.exposureReducedRs)} | Net Cost Saved = ${formatRs(recommendation.deltas.totalCostSavedRs)}`,
  ];
  rows.forEach((r) => addBody(r));

  // 3. Executive Narrative
  addHeading(
    `3. Decision Rationale (${narrativeMode === 'ai_verified' ? 'AI Grounding Verified' : 'Deterministic Template'})`
  );
  addBody(narrativeText);

  // 4. Rule Evidence & Supply Risk
  addHeading('4. Rule Engine Evidence & Supplier Resilience');
  addBody(
    `Monte Carlo (${chosen.monteCarlo.runs} runs): Primary Supplier ${chosen.monteCarlo.supplierName} | P50 Arrival ${formatDisplayDate(chosen.monteCarlo.p50ArrivalDate)} | P90 Arrival ${formatDisplayDate(chosen.monteCarlo.p90ArrivalDate)} | On-Time Probability ${Math.round(chosen.monteCarlo.onTimeProbability * 100)}%`
  );
  for (const rule of recommendation.firedRules) {
    addBody(`[${rule.ruleId}] ${rule.name}: ${rule.condition} (${rule.inputsSummary})`, true, 8.5);
  }

  // 5. Approval Chain
  addHeading('5. Approval Governance Chain');
  for (const step of change.approvals) {
    const actorStr = step.actor ? ` by ${step.actor}` : '';
    const reasonStr = step.reason ? ` — "${step.reason}"` : '';
    addBody(`${step.role}: ${step.status}${actorStr}${reasonStr}`);
  }

  // 6. Supplier Communication Draft
  addHeading('6. Supplier Communication Draft');
  addBody(supplierEmail, true, 8.5);

  doc.save(`${change.id}_Decision_Pack.pdf`);
}
