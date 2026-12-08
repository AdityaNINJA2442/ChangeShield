import { formatDisplayDate, formatShortDate } from '../lib/dates';
import { formatPct, formatQty, formatRs } from '../lib/format';
import type {
  EngineeringChange,
  PurchaseOrder,
  Recommendation,
  ScenarioResult,
  WorkspaceDataset,
} from '../types';
import { buildFactsPayload, verifyGrounding } from './grounding';

export interface DemoIntakePreset {
  title: string;
  oldPartId: string;
  newPartId: string;
  targetProductId: string;
  proposedEffectiveDate: string;
  reason: string;
  mandatory: boolean;
  owner: string;
  shiftMinDays: number;
  shiftMaxDays: number;
  confidence: Record<string, number>;
}

export function getDemoSafeIntakeExtraction(
  noticeText: string,
  knownParts: string[],
  knownProducts: string[]
): DemoIntakePreset | null {
  const lower = noticeText.toLowerCase();

  // Sample Clean ECN
  if (lower.includes('ecn-2026-109') || lower.includes('torque-lock dacromet')) {
    return {
      title: 'Upgrade Housing Fastener to Torque-Lock Dacromet',
      oldPartId: knownParts.includes('SCREW-A101') ? 'SCREW-A101' : knownParts[0] ?? 'SCREW-A101',
      newPartId: knownParts.includes('SCREW-A102') ? 'SCREW-A102' : knownParts[1] ?? 'SCREW-A102',
      targetProductId: knownProducts.includes('PROD-X') ? 'PROD-X' : knownProducts[0] ?? 'PROD-X',
      proposedEffectiveDate: '2026-12-10',
      reason: 'Design improvement for vibration resistance',
      mandatory: false,
      owner: 'Priya Nair',
      shiftMinDays: -2,
      shiftMaxDays: 14,
      confidence: {
        title: 0.96,
        oldPartId: 0.99,
        newPartId: 0.99,
        targetProductId: 0.98,
        proposedEffectiveDate: 0.98,
        reason: 0.94,
        mandatory: 0.95,
        owner: 0.97,
      },
    };
  }

  // Sample Messy ECN
  if (lower.includes('urgent screw swap') || lower.includes('zinc a101 screw')) {
    return {
      title: 'Fastener Transition on Automotive Assembly X',
      oldPartId: knownParts.includes('SCREW-A101') ? 'SCREW-A101' : knownParts[0] ?? 'SCREW-A101',
      newPartId: knownParts.includes('SCREW-A102') ? 'SCREW-A102' : knownParts[1] ?? 'SCREW-A102',
      targetProductId: knownProducts.includes('PROD-X') ? 'PROD-X' : knownProducts[0] ?? 'PROD-X',
      proposedEffectiveDate: '2026-12-09',
      reason: 'R&D reliability improvement (non-safety)',
      mandatory: false,
      owner: 'Priya Nair',
      shiftMinDays: -7,
      shiftMaxDays: 14,
      confidence: {
        title: 0.65,
        oldPartId: 0.91,
        newPartId: 0.96,
        targetProductId: 0.88,
        proposedEffectiveDate: 0.58,
        reason: 0.78,
        mandatory: 0.89,
        owner: 0.62,
      },
    };
  }

  return null;
}

/**
 * Returns a saved demo-safe grounded narrative for the hero change ONLY if
 * every number matches the live computed facts payload (verified via verifyGrounding).
 */
export function getDemoSafeNarrative(
  change: EngineeringChange,
  rec: Recommendation
): string | null {
  const facts = buildFactsPayload(change, rec);
  if (facts.escalationRequired) {
    return null;
  }

  if (change.id === 'EC-2026-001' && facts.recommendedEffectiveDate) {
    const recDate = formatShortDate(facts.recommendedEffectiveDate);
    const propDate = formatShortDate(facts.proposedEffectiveDate);
    const poPhrase =
      facts.cancelledPoIds.length > 0
        ? ` together with cancelling ${facts.cancelledPoIds.join(', ')}`
        : '';

    const candidate = `Keeping the original ${propDate} switch date triggers ${facts.baselineShortageUnits.toLocaleString('en-IN')} units of ${facts.newPartId} shortage (${facts.firedRuleIds.join(', ')}). Moving cutover to ${recDate}${poPhrase} avoids all ${facts.shortageUnitsAvoided.toLocaleString('en-IN')} shortage units and lowers tied-up ${facts.oldPartId} exposure by Rs ${facts.exposureReducedRs.toLocaleString('en-IN')} by reusing ${facts.reusableUnitsTotal.toLocaleString('en-IN')} units across other assemblies and spares, with ${facts.onTimeProbabilityPct}% supplier on-time confidence.`;

    const check = verifyGrounding(candidate, facts);
    if (check.passed) {
      return candidate;
    }
  }

  return null;
}

/**
 * Returns a saved demo-safe supplier email draft verified against live change facts.
 */
export function getDemoSafeSupplierEmail(
  dataset: WorkspaceDataset,
  change: EngineeringChange,
  rec: Recommendation
): string | null {
  const target = rec.recommended ?? rec.escalation?.nearestFeasiblePlan ?? rec.baseline;
  const cancelledIds = Object.entries(target.config.poActions)
    .filter(([, act]) => act === 'cancel')
    .map(([id]) => id);
  const relevantNewPo: PurchaseOrder | undefined = dataset.purchaseOrders
    .filter((p) => p.partId === change.newPartId)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

  if (change.id === 'EC-2026-001') {
    const lines = [
      `Subject: Schedule & PO Alignment — ${change.id} (${change.oldPartId} to ${change.newPartId})`,
      '',
      'Hello Procurement & Supplier Planning Team,',
      '',
      `We are scheduling the production switchover for ${change.id} (${change.title}) on ${formatDisplayDate(target.config.effectiveDate)}.`,
    ];
    if (cancelledIds.length > 0) {
      lines.push(
        `Please process free-of-charge cancellation for ${cancelledIds.join(', ')} (${change.oldPartId}) to prevent surplus legacy stock.`
      );
    }
    if (relevantNewPo) {
      lines.push(
        `Please prioritize on-time delivery of ${relevantNewPo.id} (${formatQty(relevantNewPo.qty)} units of ${change.newPartId}, due ${formatDisplayDate(relevantNewPo.dueDate)}).`
      );
    }
    if (target.config.altSupplierOrderQty > 0 && target.config.altSupplierId) {
      lines.push(
        `A backup allocation of ${formatQty(target.config.altSupplierOrderQty)} units is requested from ${target.config.altSupplierId}.`
      );
    }
    lines.push('', 'Thank you,', `${change.owner} · Change Control`);
    return lines.join('\n');
  }

  return null;
}

/**
 * Sample Demo-Safe Copilot answers for 6 common qualitative questions that do not hit
 * the numeric regex router, computed directly from live workspace records so numbers never go stale.
 */
export function getDemoSafeCopilotReply(params: {
  userMessage: string;
  dataset: WorkspaceDataset;
  change: EngineeringChange;
  activeResult: ScenarioResult;
  recommendation: Recommendation;
}): string | null {
  const lower = params.userMessage.trim().toLowerCase();
  const { dataset, change, activeResult, recommendation } = params;
  const recPlan = recommendation.recommended ?? recommendation.escalation?.nearestFeasiblePlan ?? recommendation.baseline;

  // 1. Why is Supplier A restricted / blocked?
  if (/\b(restrict|restricted|blocked|supplier\s+a|sup-a|sup-e)\b/i.test(lower) && /\bwhy|status|qualif/i.test(lower)) {
    const restricted = dataset.supplierParts.filter(
      (sp) => sp.partId === change.newPartId && sp.approvalStatus === 'Restricted'
    );
    if (restricted.length > 0) {
      const names = restricted
        .map((sp) => {
          const s = dataset.suppliers.find((sup) => sup.id === sp.supplierId);
          return `${s?.name ?? sp.supplierId} (${sp.supplierId})`;
        })
        .join(', ');
      return `${names} is marked Restricted for ${change.newPartId} in Supplier Parts master data. Under rule R-SUP-01, restricted vendors cannot receive new production orders regardless of lead time.`;
    }
  }

  // 2. Backup / split order / conditional supplier
  if (/\b(backup|split|conditional|alt|second\s+supplier|dual)\b/i.test(lower)) {
    const cond = dataset.supplierParts.find(
      (sp) => sp.partId === change.newPartId && sp.approvalStatus === 'Conditional'
    );
    if (!cond) {
      return `No conditional backup supplier is qualified for ${change.newPartId} in the current dataset.`;
    }
    const sup = dataset.suppliers.find((s) => s.id === cond.supplierId);
    return `Conditional backup option ${sup?.name ?? cond.supplierId} (${cond.supplierId}) can supply ${change.newPartId} in ${cond.leadTimeMinDays}–${cond.leadTimeMaxDays} days (typ. ${cond.leadTimeModeDays} days) at +${cond.priceDeltaPct}% price (${formatRs(cond.unitPrice)}/u) with ${formatQty(cond.weeklyCapacity)} u/wk capacity. You can test a 600 u or 1,200 u split order in Suppliers or Plan.`;
  }

  // 3. Switch earlier / earliest date
  if (/\b(earlier|sooner|before|rush|expedite)\b/i.test(lower)) {
    const maxExpCost = 5 * dataset.assumptions.expediteCostPerDay;
    return `Switching earlier than ${formatDisplayDate(recPlan.config.effectiveDate)} increases ${change.newPartId} shortage risk unless incoming POs arrive sooner. Rushing the primary new-part PO by up to 5 days costs ${formatRs(dataset.assumptions.expediteCostPerDay)}/day (up to ${formatRs(maxExpCost)}), while current on-time confidence is ${formatPct(activeResult.monteCarlo.onTimeProbability)}.`;
  }

  // 4. Use-Up vs Hard Date
  if (/\b(use[- ]up|hard\s+date|mode)\b/i.test(lower)) {
    return change.mandatory
      ? `${change.id} is marked Mandatory (safety/regulatory), so Use-Up mode is disabled by rule R-CON-01 and the switch must occur on ${formatDisplayDate(change.proposedEffectiveDate)}.`
      : `${change.id} supports both Hard Date and Use-Up modes. On the active slider (${formatDisplayDate(activeResult.config.effectiveDate)}), net leftover stock is ${formatQty(activeResult.reuse.trulyStrandedQty)} units (${formatRs(activeResult.reuse.trulyStrandedExposureRs)} exposure).`;
  }

  // 5. Why escalation / mandatory conflict
  if (/\b(escalat|conflict|mandatory|impossible|infeasible)\b/i.test(lower)) {
    if (recommendation.escalation?.required) {
      return `Escalation is required for ${change.id} because ${recommendation.escalation.summary} Required sign-off owners: ${recommendation.escalation.requiredOwners.join(' & ')}.`;
    }
    return `${change.id} does not require escalation: switching on ${formatDisplayDate(recPlan.config.effectiveDate)} satisfies every mandatory rule with ${formatQty(recPlan.totalShortageUnits)} shortage units.`;
  }

  // 6. Summary / overview / status
  if (/\b(summary|overview|status|who|owner|approve|sign-off)\b/i.test(lower)) {
    const pending = change.approvals.find((a) => a.status === 'Pending')?.role ?? 'None';
    return `${change.id} (${change.title}) is owned by ${change.owner}, status ${change.status}, next pending sign-off: ${pending}. Recommended switch date is ${formatDisplayDate(recPlan.config.effectiveDate)} with total scenario cost ${formatRs(recPlan.totalCost)}.`;
  }

  return null;
}
