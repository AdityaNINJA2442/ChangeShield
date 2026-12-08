import type { ProvenanceLevel, VendorDelayStat } from '../types';

export type ProvenanceCitationId =
  | 'usaid_scms'
  | 'terwiesch_loch_1999'
  | 'langer_fricke'
  | 'miller_2022'
  | 'mendeley_bom'
  | 'illustrative_scenario'
  | 'custom_user_data';

export interface ProvenanceCitation {
  id: ProvenanceCitationId;
  level: ProvenanceLevel;
  dataGroup: string;
  sourceTag: string;
  shortLabel: string;
  summary: string;
  whatWasTaken: string[];
  whatWasNotTaken: string[];
}

export const PROVENANCE_CITATIONS: Record<ProvenanceCitationId, ProvenanceCitation> = {
  usaid_scms: {
    id: 'usaid_scms',
    level: 'Calibrated',
    dataGroup: 'Supplier delay distributions',
    sourceTag: 'Calibrated from USAID SCMS Delivery History (data.gov, public)',
    shortLabel: 'USAID SCMS (data.gov)',
    summary:
      'Public supply-chain delivery history from the USAID Supply Chain Management System (SCMS) dataset on data.gov is used to calibrate realistic vendor lead-time spread and tail delay shapes.',
    whatWasTaken: [
      'Empirical vendor delivery delay percentiles (P50 median and P90 late tail) and sample sizes from /data/supplier_delay_stats.json when provided.',
      'Skewed right-tail shape conventions (min / mode / max triangular distribution ratios) for Monte Carlo arrival risk runs.',
    ],
    whatWasNotTaken: [
      'Pharmaceutical product names, USAID program countries, contract prices, or raw shipment line items.',
      'Any guarantee of future performance for automotive or industrial suppliers in the illustrative scenario.',
    ],
  },
  terwiesch_loch_1999: {
    id: 'terwiesch_loch_1999',
    level: 'Published',
    dataGroup: 'Problem-size statistics',
    sourceTag: 'Terwiesch and Loch (1999), Journal of Product Innovation Management',
    shortLabel: 'Terwiesch & Loch (1999)',
    summary:
      'Peer-reviewed empirical research documenting that engineering change orders (ECOs) consume 1/3 to 1/2 of engineering capacity and 20–50% of tool costs in complex manufacturing.',
    whatWasTaken: [
      'Published macro benchmarks: ECOs consume 1/3 to 1/2 of engineering capacity and 20–50% of tooling costs.',
      'Problem-scale context explaining why cutover timing and cross-team coordination matter.',
    ],
    whatWasNotTaken: [
      'Part numbers, inventory balances, purchase order cancellation terms, or simulated rupee savings in this workspace.',
    ],
  },
  langer_fricke: {
    id: 'langer_fricke',
    level: 'Published',
    dataGroup: 'ECO share of R&D effort (~30%)',
    sourceTag: 'Langer et al. (2012); Fricke et al. (2000)',
    shortLabel: 'Langer et al. (2012); Fricke et al. (2000)',
    summary:
      'Engineering change management studies reporting that engineering changes account for roughly 30% of R&D effort.',
    whatWasTaken: [
      'Published ~30% share of R&D effort consumed by engineering changes.',
      'Motivation for structured role handoffs between Engineering, Planning, Procurement, Quality, and Finance.',
    ],
    whatWasNotTaken: [
      'Specific headcount hours, hourly engineering rates, or plant-specific capacity schedules.',
    ],
  },
  miller_2022: {
    id: 'miller_2022',
    level: 'Published',
    dataGroup: 'Defense ECO percentages',
    sourceTag: 'Miller et al. (2022), Journal of Cost Analysis and Parametrics',
    shortLabel: 'Miller et al. (2022)',
    summary:
      'Cost-analysis research examining engineering change order shares and cost impact patterns across defense manufacturing programs.',
    whatWasTaken: [
      'Published defense ECO percentage benchmarks as external empirical context for change-driven cost growth.',
    ],
    whatWasNotTaken: [
      'Classified program figures, defense contract pricing, or ChangeShield illustrative BOM unit costs.',
    ],
  },
  mendeley_bom: {
    id: 'mendeley_bom',
    level: 'Published',
    dataGroup: 'BOM structure test',
    sourceTag: 'Published multi-level BOM dataset (Mendeley Data)',
    shortLabel: 'Mendeley BOM Dataset',
    summary:
      'User-uploaded published multi-level bill of materials dataset from Mendeley Data used to test multi-level parent/child where-used BOM traversal.',
    whatWasTaken: [
      'Uploaded multi-level assembly hierarchy, parent-child part relationships, and quantities per assembly.',
    ],
    whatWasNotTaken: [
      'Confidential plant inventory counts, vendor pricing, or purchase order commitments (unless separately imported).',
    ],
  },
  illustrative_scenario: {
    id: 'illustrative_scenario',
    level: 'Illustrative',
    dataGroup: 'Change scenario, part numbers, stock, PO terms',
    sourceTag: 'Illustrative scenario (real ECN and plant data is confidential)',
    shortLabel: 'Illustrative scenario',
    summary:
      'Synthetic engineering change requests, part IDs, stock balances, daily demand, and supplier PO cancellation rules created purely to demonstrate the calculation engine.',
    whatWasTaken: [
      'Self-consistent example ECNs (e.g., SCREW-A101 -> SCREW-A102, FUSE-T200 -> FUSE-T210, GSKT-B40 -> GSKT-B45), on-hand quantities, daily build schedules, and PO terms.',
      'Modeled scenario costs and savings computed on these illustrative scenarios.',
    ],
    whatWasNotTaken: [
      'Real factory ERP/PLM records, proprietary supplier contracts, or realized real-world financial savings.',
    ],
  },
  custom_user_data: {
    id: 'custom_user_data',
    level: 'Illustrative',
    dataGroup: 'Your uploaded CSV workspace data',
    sourceTag: 'Replaced via "Use your own data" CSV import',
    shortLabel: 'Your uploaded data',
    summary:
      'The illustrative seed scenario has been replaced with CSV tables uploaded directly in this browser session.',
    whatWasTaken: [
      'Your uploaded parts, BOM, inventory, demand, POs, suppliers, and/or ECN records.',
    ],
    whatWasNotTaken: [
      'Illustrative seed change scenarios (replaced cleanly when your data was imported).',
    ],
  },
};

export interface SupplierDelayStatsLoadResult {
  status: 'loaded' | 'missing' | 'error';
  vendors: VendorDelayStat[];
  sourceOrigin: 'file' | 'uploaded' | null;
  errorMessage?: string;
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function normalizeVendorEntry(raw: unknown, fallbackVendorName?: string): VendorDelayStat | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const vendorRaw =
    obj.vendor ??
    obj.vendorName ??
    obj.supplier ??
    obj.supplierName ??
    obj.name ??
    obj.id ??
    fallbackVendorName;
  const vendor = typeof vendorRaw === 'string' ? vendorRaw.trim() : '';
  if (!vendor) return null;

  const sampleSize = toFiniteNumber(
    obj.sampleSize ??
      obj.sample_size ??
      obj.n ??
      obj.count ??
      obj.deliveries ??
      obj.shipments ??
      obj.records
  );
  const p50 = toFiniteNumber(
    obj.p50 ??
      obj.p50Delay ??
      obj.p50_delay ??
      obj.p50DelayDays ??
      obj.p50_delay_days ??
      obj.medianDelayDays ??
      obj.median_delay_days
  );
  const p90 = toFiniteNumber(
    obj.p90 ??
      obj.p90Delay ??
      obj.p90_delay ??
      obj.p90DelayDays ??
      obj.p90_delay_days
  );

  if (sampleSize === null || p50 === null || p90 === null) {
    return null;
  }

  return {
    vendor,
    sampleSize,
    p50DelayDays: p50,
    p90DelayDays: p90,
  };
}

/**
 * Parses `/data/supplier_delay_stats.json` strictly from the provided payload.
 * Never invents or fabricates numbers.
 */
export function parseSupplierDelayStatsJson(payload: unknown): VendorDelayStat[] {
  if (!payload || typeof payload !== 'object') {
    throw new Error('JSON root must be an array or object.');
  }

  const results: VendorDelayStat[] = [];

  if (Array.isArray(payload)) {
    for (const item of payload) {
      const parsed = normalizeVendorEntry(item);
      if (parsed) results.push(parsed);
    }
    return results;
  }

  const obj = payload as Record<string, unknown>;
  const listCandidate = obj.vendors ?? obj.suppliers ?? obj.stats ?? obj.data ?? obj.rows;
  if (Array.isArray(listCandidate)) {
    for (const item of listCandidate) {
      const parsed = normalizeVendorEntry(item);
      if (parsed) results.push(parsed);
    }
    return results;
  }

  if (listCandidate && typeof listCandidate === 'object' && !Array.isArray(listCandidate)) {
    for (const [key, val] of Object.entries(listCandidate as Record<string, unknown>)) {
      const parsed = normalizeVendorEntry(val, key);
      if (parsed) results.push(parsed);
    }
    return results;
  }

  for (const [key, val] of Object.entries(obj)) {
    const parsed = normalizeVendorEntry(val, key);
    if (parsed) results.push(parsed);
  }

  return results;
}

export async function fetchSupplierDelayStats(): Promise<SupplierDelayStatsLoadResult> {
  try {
    const res = await fetch('/data/supplier_delay_stats.json', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (res.status === 404) {
      return { status: 'missing', vendors: [], sourceOrigin: null };
    }
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json') && !contentType.includes('text/json')) {
      // Avoid misinterpreting SPA HTML fallback as valid JSON
      const text = await res.text();
      if (text.trim().startsWith('<')) {
        return { status: 'missing', vendors: [], sourceOrigin: null };
      }
      const parsed = JSON.parse(text) as unknown;
      const vendors = parseSupplierDelayStatsJson(parsed);
      return { status: 'loaded', vendors, sourceOrigin: 'file' };
    }
    if (!res.ok) {
      return {
        status: 'error',
        vendors: [],
        sourceOrigin: null,
        errorMessage: `HTTP ${res.status} loading /data/supplier_delay_stats.json`,
      };
    }
    const json = (await res.json()) as unknown;
    const vendors = parseSupplierDelayStatsJson(json);
    if (vendors.length === 0) {
      return {
        status: 'error',
        vendors: [],
        sourceOrigin: null,
        errorMessage:
          'Loaded /data/supplier_delay_stats.json, but no vendor rows with sample size, P50, and P90 fields were found.',
      };
    }
    return { status: 'loaded', vendors, sourceOrigin: 'file' };
  } catch (err) {
    return {
      status: 'error',
      vendors: [],
      sourceOrigin: null,
      errorMessage: err instanceof Error ? err.message : 'Unable to parse /data/supplier_delay_stats.json',
    };
  }
}
