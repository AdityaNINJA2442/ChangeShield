import { addDaysISO, diffDaysISO, formatShortDate } from '../lib/dates';
import type { MonteCarloBin, MonteCarloResult, Supplier, SupplierPart } from '../types';

/**
 * Deterministic 32-bit PRNG (Mulberry32) so Monte Carlo simulations
 * are 100% reproducible across renders and audit checks.
 */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Inverse CDF sampling for Triangular(min, mode, max) distribution.
 */
export function sampleTriangular(rng: () => number, min: number, mode: number, max: number): number {
  if (max <= min) return min;
  const clampedMode = Math.max(min, Math.min(max, mode));
  const u = rng();
  const fc = (clampedMode - min) / (max - min);
  if (u < fc) {
    return min + Math.sqrt(u * (max - min) * (clampedMode - min));
  }
  return max - Math.sqrt((1 - u) * (max - min) * (max - clampedMode));
}

export function runSupplierMonteCarlo(params: {
  planningDate: string;
  neededByDate: string;
  supplier: Supplier;
  supplierPart: SupplierPart;
  allSupplierPartsForPart: SupplierPart[];
  slipDays?: number;
  expediteDays?: number;
  runs?: number;
  seed?: number;
}): MonteCarloResult {
  const {
    planningDate,
    neededByDate,
    supplier,
    supplierPart,
    allSupplierPartsForPart,
    slipDays = 0,
    expediteDays = 0,
    runs = 2000,
    seed = 20261203,
  } = params;

  const rng = createSeededRng(seed);
  const effectiveShift = slipDays - expediteDays;
  const minD = Math.max(1, supplierPart.leadTimeMinDays + effectiveShift);
  const modeD = Math.max(minD, supplierPart.leadTimeModeDays + effectiveShift);
  const maxD = Math.max(modeD, supplierPart.leadTimeMaxDays + effectiveShift);

  const daysToNeed = diffDaysISO(planningDate, neededByDate);
  const leadTimes: number[] = [];
  const binCounts = new Map<number, number>();
  let onTimeCount = 0;

  for (let i = 0; i < runs; i++) {
    const lt = Math.round(sampleTriangular(rng, minD, modeD, maxD));
    leadTimes.push(lt);
    binCounts.set(lt, (binCounts.get(lt) ?? 0) + 1);
    if (lt <= daysToNeed) {
      onTimeCount++;
    }
  }

  leadTimes.sort((a, b) => a - b);
  const p50Days = leadTimes[Math.floor(runs * 0.5)];
  const p90Days = leadTimes[Math.floor(runs * 0.9)];
  const meanLeadTimeDays = leadTimes.reduce((s, v) => s + v, 0) / runs;

  const minBin = Math.min(...binCounts.keys());
  const maxBin = Math.max(...binCounts.keys());
  const histogram: MonteCarloBin[] = [];

  for (let d = minBin; d <= maxBin; d++) {
    const count = binCounts.get(d) ?? 0;
    const arrivalIso = addDaysISO(planningDate, d);
    histogram.push({
      days: d,
      dateLabel: formatShortDate(arrivalIso),
      count,
      pct: count / runs,
      isLate: d > daysToNeed,
    });
  }

  const approvedCount = allSupplierPartsForPart.filter(
    (sp) => sp.approvalStatus === 'Approved'
  ).length;

  return {
    runs,
    seed,
    supplierId: supplier.id,
    supplierName: supplier.name,
    p50ArrivalDate: addDaysISO(planningDate, p50Days),
    p90ArrivalDate: addDaysISO(planningDate, p90Days),
    meanLeadTimeDays: Number(meanLeadTimeDays.toFixed(1)),
    onTimeProbability: onTimeCount / runs,
    neededByDate,
    histogram,
    singleSourceExposure: approvedCount <= 1,
  };
}
