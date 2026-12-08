import Papa from 'papaparse';
import { buildSequentialApprovals } from './workflow';
import type { BOMLine, EngineeringChange, WorkspaceDataset } from '../types';

export type CsvDatasetKey =
  | 'changes'
  | 'parts'
  | 'products'
  | 'bomLines'
  | 'inventory'
  | 'demands'
  | 'purchaseOrders'
  | 'suppliers'
  | 'supplierParts';

export const CSV_DATASET_LABELS: Record<CsvDatasetKey, string> = {
  changes: 'Engineering Changes',
  parts: 'Parts Master',
  products: 'Products',
  bomLines: 'Multi-Level BOM',
  inventory: 'Inventory',
  demands: 'Demand Plan',
  purchaseOrders: 'Purchase Orders',
  suppliers: 'Suppliers',
  supplierParts: 'Supplier Parts',
};

export const CSV_TEMPLATE_HEADERS: Record<CsvDatasetKey, string[]> = {
  changes: [
    'id',
    'title',
    'oldPartId',
    'newPartId',
    'targetProductId',
    'reason',
    'mandatory',
    'proposedEffectiveDate',
    'shiftMinDays',
    'shiftMaxDays',
    'owner',
    'status',
    'effectivityMode',
  ],
  parts: ['id', 'name', 'uom', 'unitCost', 'category', 'isServiceSpareEligible'],
  products: ['id', 'name', 'family', 'plant'],
  bomLines: ['id', 'parentProductId', 'parentAssemblyName', 'level', 'partId', 'qtyPer'],
  inventory: ['id', 'partId', 'location', 'qty', 'asOfDate'],
  demands: ['id', 'productId', 'partId', 'dailyQty', 'isServiceSpare', 'description'],
  purchaseOrders: [
    'id',
    'partId',
    'supplierId',
    'qty',
    'dueDate',
    'status',
    'cancellable',
    'cancellationNoticeDays',
    'cancellationFeePct',
    'unitPrice',
  ],
  suppliers: ['id', 'name', 'region', 'tier', 'onTimeScore'],
  supplierParts: [
    'id',
    'supplierId',
    'partId',
    'leadTimeMinDays',
    'leadTimeModeDays',
    'leadTimeMaxDays',
    'weeklyCapacity',
    'unitPrice',
    'approvalStatus',
    'priceDeltaPct',
  ],
};

export function exportDatasetCsvTemplate(key: CsvDatasetKey, dataset: WorkspaceDataset): string {
  const rows = dataset[key] as unknown as Record<string, unknown>[];
  return Papa.unparse(rows, { columns: CSV_TEMPLATE_HEADERS[key] });
}

export function downloadCsvFile(filename: string, csvText: string): void {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseCsvRows<T>(csvText: string): { rows: T[]; errors: string[]; headers: string[] } {
  const res = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });
  const errors = res.errors.map((e) => `Row ${e.row ?? '?'}: ${e.message}`);
  const headers = res.meta.fields ?? [];
  const rows = res.data.map((raw) => {
    const obj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (v === 'true' || v === 'TRUE') obj[k] = true;
      else if (v === 'false' || v === 'FALSE') obj[k] = false;
      else if (v !== '' && !Number.isNaN(Number(v)) && !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
        obj[k] = Number(v);
      } else {
        obj[k] = v;
      }
    }
    return obj as T;
  });
  return { rows, errors, headers };
}

export function detectCsvDatasetKey(headers: string[]): CsvDatasetKey | null {
  const headerSet = new Set(headers.map((h) => h.trim()));
  for (const key of Object.keys(CSV_TEMPLATE_HEADERS) as CsvDatasetKey[]) {
    const req = CSV_TEMPLATE_HEADERS[key];
    if (req.every((col) => headerSet.has(col))) {
      return key;
    }
  }
  return null;
}

export function normalizeImportedChangeRows(
  rawRows: Record<string, unknown>[],
  fallbackPlanningDate: string
): EngineeringChange[] {
  return rawRows.map((row, idx) => {
    const base: EngineeringChange = {
      id: String(row.id || `EC-CUSTOM-${idx + 1}`),
      title: String(row.title || `Engineering Change ${idx + 1}`),
      oldPartId: String(row.oldPartId || ''),
      newPartId: String(row.newPartId || ''),
      targetProductId: String(row.targetProductId || ''),
      reason: String(row.reason || 'Imported from user CSV'),
      mandatory: Boolean(row.mandatory),
      proposedEffectiveDate: String(row.proposedEffectiveDate || fallbackPlanningDate),
      shiftMinDays: Number.isFinite(Number(row.shiftMinDays)) ? Number(row.shiftMinDays) : -3,
      shiftMaxDays: Number.isFinite(Number(row.shiftMaxDays)) ? Number(row.shiftMaxDays) : 14,
      owner: String(row.owner || 'Planner'),
      status:
        row.status === 'Draft' ||
        row.status === 'Under Analysis' ||
        row.status === 'Awaiting Approval' ||
        row.status === 'Approved' ||
        row.status === 'Rejected' ||
        row.status === 'Escalated'
          ? row.status
          : 'Under Analysis',
      effectivityMode: row.effectivityMode === 'UseUp' ? 'UseUp' : 'HardDate',
      createdAt: String(row.createdAt || new Date().toISOString()),
      approvals: [],
    };
    return {
      ...base,
      approvals: buildSequentialApprovals(base),
    };
  });
}

/**
 * Parses either ChangeShield BOM CSV format or common Mendeley multi-level BOM CSV/JSON columns
 * (e.g. parent/child/level/qty_per) into BOMLine[] for BOM structure testing.
 */
export function parseMendeleyBomText(text: string, fileName: string): BOMLine[] {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Uploaded file is empty.');
  }

  let rawObjects: Record<string, unknown>[] = [];
  if (fileName.toLowerCase().endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      rawObjects = parsed.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const list = obj.bomLines ?? obj.bom ?? obj.rows ?? obj.data ?? obj.items;
      if (Array.isArray(list)) {
        rawObjects = list.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
      }
    }
  } else {
    const { rows, errors } = parseCsvRows<Record<string, unknown>>(trimmed);
    if (errors.length > 0 && rows.length === 0) {
      throw new Error(errors[0]);
    }
    rawObjects = rows;
  }

  if (rawObjects.length === 0) {
    throw new Error('No BOM rows detected in uploaded file.');
  }

  const lines: BOMLine[] = rawObjects.map((r, idx) => {
    const parentProductId = String(
      r.parentProductId ?? r.parent_product_id ?? r.productId ?? r.product ?? r.parent ?? r.parent_id ?? `PROD-${idx + 1}`
    ).trim();
    const parentAssemblyName = String(
      r.parentAssemblyName ?? r.parent_assembly ?? r.assembly ?? r.parentName ?? r.parent ?? parentProductId
    ).trim();
    const partId = String(
      r.partId ?? r.part_id ?? r.child ?? r.child_id ?? r.component ?? r.item ?? `PART-${idx + 1}`
    ).trim();
    const levelNum = Number(r.level ?? r.bom_level ?? r.tier ?? 1);
    const qtyNum = Number(r.qtyPer ?? r.qty_per ?? r.qty ?? r.quantity ?? 1);

    return {
      id: String(r.id ?? `MEND-BOM-${idx + 1}`),
      parentProductId,
      parentAssemblyName,
      level: Number.isFinite(levelNum) && levelNum >= 1 ? Math.round(levelNum) : 1,
      partId,
      qtyPer: Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 1,
    };
  });

  return lines;
}
