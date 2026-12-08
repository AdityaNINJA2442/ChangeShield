import { formatDisplayDate, formatShortDate } from '../lib/dates';
import type { EngineeringChange, Recommendation, ScenarioResult } from '../types';

export interface GroundingFactsPayload {
  changeId: string;
  oldPartId: string;
  newPartId: string;
  targetProductId: string;
  proposedEffectiveDate: string;
  baselineShortageUnits: number;
  baselineStrandedUnits: number;
  baselineStrandedExposureRs: number;
  recommendedEffectiveDate: string | null;
  recommendedShortageUnits: number;
  recommendedStrandedUnits: number;
  recommendedStrandedExposureRs: number;
  reusableUnitsTotal: number;
  shortageUnitsAvoided: number;
  exposureReducedRs: number;
  totalCostSavedRs: number;
  cancelledPoIds: string[];
  onTimeProbabilityPct: number;
  firedRuleIds: string[];
  escalationRequired: boolean;
  conflictingRuleIds: string[];
}

export function buildFactsPayload(
  change: EngineeringChange,
  rec: Recommendation,
  activeScenario?: ScenarioResult
): GroundingFactsPayload {
  const target = rec.recommended ?? rec.escalation?.nearestFeasiblePlan ?? activeScenario ?? rec.baseline;
  const cancelledPoIds = Object.entries(target.config.poActions)
    .filter(([, a]) => a === 'cancel')
    .map(([id]) => id);

  const reusableUnitsTotal =
    target.reuse.reusableOtherProductsInHorizon +
    target.reuse.reusableSparesInHorizon +
    target.reuse.eligiblePostHorizonReuse;

  return {
    changeId: change.id,
    oldPartId: change.oldPartId,
    newPartId: change.newPartId,
    targetProductId: change.targetProductId,
    proposedEffectiveDate: change.proposedEffectiveDate,
    baselineShortageUnits: rec.baseline.totalShortageUnits,
    baselineStrandedUnits: rec.baseline.reuse.trulyStrandedQty,
    baselineStrandedExposureRs: Math.round(rec.baseline.reuse.trulyStrandedExposureRs),
    recommendedEffectiveDate: rec.recommended ? rec.recommended.config.effectiveDate : null,
    recommendedShortageUnits: target.totalShortageUnits,
    recommendedStrandedUnits: target.reuse.trulyStrandedQty,
    recommendedStrandedExposureRs: Math.round(target.reuse.trulyStrandedExposureRs),
    reusableUnitsTotal,
    shortageUnitsAvoided: rec.deltas.shortageUnitsAvoided,
    exposureReducedRs: rec.deltas.exposureReducedRs,
    totalCostSavedRs: rec.deltas.totalCostSavedRs,
    cancelledPoIds,
    onTimeProbabilityPct: Math.round(target.monteCarlo.onTimeProbability * 100),
    firedRuleIds: rec.firedRules.map((r) => r.ruleId),
    escalationRequired: Boolean(rec.escalation?.required),
    conflictingRuleIds: rec.escalation?.conflictingConstraints.map((c) => c.ruleId) ?? [],
  };
}

export interface GroundingCheckResult {
  passed: boolean;
  ungroundedTokens: string[];
}

/**
 * Verifies that every numeric token (excluding harmless structural numbers like 1/2/3/4
 * in part IDs or rule IDs) and ISO/short date mentioned in the AI narrative exists in
 * the computed facts payload.
 */
export function verifyGrounding(text: string, facts: GroundingFactsPayload): GroundingCheckResult {
  if (!text.trim()) {
    return { passed: false, ungroundedTokens: ['empty response'] };
  }

  const allowedNumbers = new Set<string>();
  const addNum = (n: number) => {
    const abs = Math.abs(Math.round(n));
    allowedNumbers.add(String(abs));
    allowedNumbers.add(abs.toLocaleString('en-IN'));
    allowedNumbers.add(abs.toLocaleString('en-US'));
  };

  addNum(facts.baselineShortageUnits);
  addNum(facts.baselineStrandedUnits);
  addNum(facts.baselineStrandedExposureRs);
  addNum(facts.recommendedShortageUnits);
  addNum(facts.recommendedStrandedUnits);
  addNum(facts.recommendedStrandedExposureRs);
  addNum(facts.reusableUnitsTotal);
  addNum(facts.shortageUnitsAvoided);
  addNum(facts.exposureReducedRs);
  addNum(facts.totalCostSavedRs);
  addNum(facts.onTimeProbabilityPct);
  addNum(0);

  // Allow day numbers and years from dates in facts
  const allowedDates = [facts.proposedEffectiveDate, facts.recommendedEffectiveDate].filter(
    Boolean
  ) as string[];
  for (const d of allowedDates) {
    const [y, m, day] = d.split('-');
    allowedNumbers.add(y);
    allowedNumbers.add(String(Number(m)));
    allowedNumbers.add(String(Number(day)));
    allowedNumbers.add(day);
  }

  // Strip known IDs (like EC-2026-001, SCREW-A101, PO-7003, R-INV-01) before scanning numbers
  let cleaned = text;
  const knownIds = [
    facts.changeId,
    facts.oldPartId,
    facts.newPartId,
    facts.targetProductId,
    ...facts.cancelledPoIds,
    ...facts.firedRuleIds,
    ...facts.conflictingRuleIds,
  ];
  for (const id of knownIds) {
    if (id) {
      cleaned = cleaned.split(id).join(' ');
    }
  }
  // Also strip common IDs like EC-2026-002, PO-8001, R-CON-01, etc.
  cleaned = cleaned.replace(/\b(EC-\d{4}-\d+|PO-\d+|R-[A-Z]+-\d+|SUP-[A-Z]+|[A-Z]+-[A-Z]?\d+)\b/g, ' ');

  const numberMatches = cleaned.match(/\b\d[\d,]*(?:\.\d+)?\b/g) ?? [];
  const ungrounded: string[] = [];

  for (const raw of numberMatches) {
    const normalized = raw.replace(/,/g, '');
    const asInt = String(Math.round(Number(normalized)));
    if (!allowedNumbers.has(raw) && !allowedNumbers.has(normalized) && !allowedNumbers.has(asInt)) {
      ungrounded.push(raw);
    }
  }

  // Also check ISO dates
  const dateMatches = text.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
  for (const d of dateMatches) {
    if (!allowedDates.includes(d)) {
      ungrounded.push(d);
    }
  }

  return {
    passed: ungrounded.length === 0,
    ungroundedTokens: Array.from(new Set(ungrounded)),
  };
}

export function buildTemplateNarrative(
  change: EngineeringChange,
  rec: Recommendation
): string {
  const facts = buildFactsPayload(change, rec);
  if (facts.escalationRequired) {
    return `Escalation required for ${change.id} (${change.oldPartId} to ${change.newPartId}): no feasible cutover date exists within the mandatory ${formatDisplayDate(change.proposedEffectiveDate)} schedule. Hard constraints ${facts.conflictingRuleIds.join(', ')} conflict with supplier lead times, leaving ${facts.recommendedShortageUnits.toLocaleString('en-IN')} shortage units in the nearest compromise plan.`;
  }

  const recDate = facts.recommendedEffectiveDate
    ? formatShortDate(facts.recommendedEffectiveDate)
    : formatShortDate(facts.proposedEffectiveDate);
  const poNote =
    facts.cancelledPoIds.length > 0
      ? ` and cancelling ${facts.cancelledPoIds.join(', ')}`
      : '';

  return `Following the original ${formatShortDate(facts.proposedEffectiveDate)} effective date creates ${facts.baselineShortageUnits.toLocaleString('en-IN')} units of ${facts.newPartId} shortage (${facts.firedRuleIds.join(', ')}). Shifting cutover to ${recDate}${poNote} eliminates ${facts.shortageUnitsAvoided.toLocaleString('en-IN')} shortage units and lowers truly stranded ${facts.oldPartId} exposure by Rs ${facts.exposureReducedRs.toLocaleString('en-IN')} via ${facts.reusableUnitsTotal.toLocaleString('en-IN')} reusable units. Supplier on-time arrival probability is ${facts.onTimeProbabilityPct}%.`;
}

/**
 * Collects all numbers and ISO dates present inside arbitrary tool output JSON objects
 * and ensures every numeric token / ISO date in a Copilot Gemini reply appears in those results.
 */
export function verifyCopilotGrounding(
  replyText: string,
  toolOutputs: unknown[],
  allowedIds: string[] = []
): GroundingCheckResult {
  if (!replyText.trim()) {
    return { passed: false, ungroundedTokens: ['empty response'] };
  }

  const allowedNumbers = new Set<string>(['0', '1', '2']);
  const allowedDates = new Set<string>();

  const walk = (val: unknown) => {
    if (typeof val === 'number' && Number.isFinite(val)) {
      const abs = Math.abs(val);
      const rounded = Math.round(abs);
      allowedNumbers.add(String(abs));
      allowedNumbers.add(String(rounded));
      allowedNumbers.add(rounded.toLocaleString('en-IN'));
      allowedNumbers.add(rounded.toLocaleString('en-US'));
      // Allow percentage representations (e.g. 0.73 -> 73)
      if (abs > 0 && abs <= 1) {
        const pct = Math.round(abs * 100);
        allowedNumbers.add(String(pct));
        allowedNumbers.add((abs * 100).toFixed(1));
      }
      return;
    }
    if (typeof val === 'string') {
      if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
        allowedDates.add(val);
        const [y, m, d] = val.split('-');
        allowedNumbers.add(y);
        allowedNumbers.add(String(Number(m)));
        allowedNumbers.add(String(Number(d)));
        allowedNumbers.add(d);
      }
      const nums = val.match(/\b\d[\d,]*(?:\.\d+)?\b/g) ?? [];
      for (const n of nums) {
        allowedNumbers.add(n);
        allowedNumbers.add(n.replace(/,/g, ''));
      }
      return;
    }
    if (Array.isArray(val)) {
      val.forEach(walk);
      return;
    }
    if (val && typeof val === 'object') {
      Object.values(val as Record<string, unknown>).forEach(walk);
    }
  };

  toolOutputs.forEach(walk);

  let cleaned = replyText;
  for (const id of allowedIds) {
    if (id) cleaned = cleaned.split(id).join(' ');
  }
  cleaned = cleaned.replace(/\b(EC-\d{4}-\d+|PO-\d+|R-[A-Z]+-\d+|SUP-[A-Z]+|[A-Z]+-[A-Z]?\d+)\b/g, ' ');

  const ungrounded: string[] = [];
  const numMatches = cleaned.match(/\b\d[\d,]*(?:\.\d+)?\b/g) ?? [];
  for (const raw of numMatches) {
    const normalized = raw.replace(/,/g, '');
    const asInt = String(Math.round(Number(normalized)));
    if (!allowedNumbers.has(raw) && !allowedNumbers.has(normalized) && !allowedNumbers.has(asInt)) {
      ungrounded.push(raw);
    }
  }

  const dateMatches = replyText.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
  for (const d of dateMatches) {
    if (!allowedDates.has(d)) {
      ungrounded.push(d);
    }
  }

  return {
    passed: ungrounded.length === 0,
    ungroundedTokens: Array.from(new Set(ungrounded)),
  };
}
