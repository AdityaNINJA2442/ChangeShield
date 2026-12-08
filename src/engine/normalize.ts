import type {
  BOMLine,
  Demand,
  EngineeringChange,
  Inventory,
  Part,
  Product,
  PurchaseOrder,
  Supplier,
  SupplierPart,
  WorkspaceDataset,
} from '../types';

function cleanStr(val: unknown): string {
  return String(val ?? '').trim();
}

function cleanId(val: unknown): string {
  return cleanStr(val).toUpperCase();
}

function cleanNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeDateString(raw: unknown): string {
  const s = cleanStr(raw);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return s;
}

export function normalizePart(p: Part): Part {
  return {
    ...p,
    id: cleanId(p.id),
    name: cleanStr(p.name),
    uom: cleanStr(p.uom || 'EA').toUpperCase(),
    unitCost: cleanNum(p.unitCost, 0),
    category: cleanStr(p.category || 'General'),
    isServiceSpareEligible: Boolean(p.isServiceSpareEligible),
  };
}

export function normalizeProduct(p: Product): Product {
  return {
    ...p,
    id: cleanId(p.id),
    name: cleanStr(p.name),
    family: cleanStr(p.family || 'Standard'),
    plant: cleanStr(p.plant || 'Plant-1'),
  };
}

export function normalizeBOMLine(b: BOMLine): BOMLine {
  return {
    ...b,
    id: cleanId(b.id),
    parentProductId: cleanId(b.parentProductId),
    parentAssemblyName: cleanStr(b.parentAssemblyName),
    level: Math.max(1, Math.round(cleanNum(b.level, 1))),
    partId: cleanId(b.partId),
    qtyPer: cleanNum(b.qtyPer, 1),
  };
}

export function normalizeInventory(inv: Inventory): Inventory {
  return {
    ...inv,
    id: cleanId(inv.id),
    partId: cleanId(inv.partId),
    location: cleanStr(inv.location || 'Plant-1'),
    qty: cleanNum(inv.qty, 0),
    asOfDate: normalizeDateString(inv.asOfDate),
  };
}

export function normalizeDemand(d: Demand): Demand {
  return {
    ...d,
    id: cleanId(d.id),
    productId: cleanId(d.productId),
    partId: d.partId ? cleanId(d.partId) : undefined,
    dailyQty: cleanNum(d.dailyQty, 0),
    isServiceSpare: Boolean(d.isServiceSpare),
    description: cleanStr(d.description),
  };
}

export function normalizePurchaseOrder(po: PurchaseOrder): PurchaseOrder {
  return {
    ...po,
    id: cleanId(po.id),
    partId: cleanId(po.partId),
    supplierId: cleanId(po.supplierId),
    qty: cleanNum(po.qty, 0),
    dueDate: normalizeDateString(po.dueDate),
    cancellable: Boolean(po.cancellable),
    cancellationNoticeDays: cleanNum(po.cancellationNoticeDays, 0),
    cancellationFeePct: cleanNum(po.cancellationFeePct, 0),
    unitPrice: cleanNum(po.unitPrice, 0),
  };
}

export function normalizeSupplier(s: Supplier): Supplier {
  return {
    ...s,
    id: cleanId(s.id),
    name: cleanStr(s.name),
    region: cleanStr(s.region),
    tier: cleanStr(s.tier || 'Tier 1'),
    onTimeScore: cleanNum(s.onTimeScore, 80),
  };
}

export function normalizeSupplierPart(sp: SupplierPart): SupplierPart {
  return {
    ...sp,
    id: cleanId(sp.id),
    supplierId: cleanId(sp.supplierId),
    partId: cleanId(sp.partId),
    leadTimeMinDays: cleanNum(sp.leadTimeMinDays, 1),
    leadTimeModeDays: cleanNum(sp.leadTimeModeDays, 1),
    leadTimeMaxDays: cleanNum(sp.leadTimeMaxDays, 1),
    weeklyCapacity: cleanNum(sp.weeklyCapacity, 0),
    unitPrice: cleanNum(sp.unitPrice, 0),
    priceDeltaPct: cleanNum(sp.priceDeltaPct, 0),
  };
}

export function normalizeChange(c: EngineeringChange): EngineeringChange {
  return {
    ...c,
    id: cleanId(c.id),
    title: cleanStr(c.title),
    oldPartId: cleanId(c.oldPartId),
    newPartId: cleanId(c.newPartId),
    targetProductId: cleanId(c.targetProductId),
    reason: cleanStr(c.reason),
    mandatory: Boolean(c.mandatory),
    proposedEffectiveDate: normalizeDateString(c.proposedEffectiveDate),
    shiftMinDays: cleanNum(c.shiftMinDays, 0),
    shiftMaxDays: cleanNum(c.shiftMaxDays, 0),
    owner: cleanStr(c.owner),
  };
}

export function normalizeDataset(dataset: WorkspaceDataset): WorkspaceDataset {
  return {
    ...dataset,
    changes: dataset.changes.map(normalizeChange),
    parts: dataset.parts.map(normalizePart),
    products: dataset.products.map(normalizeProduct),
    bomLines: dataset.bomLines.map(normalizeBOMLine),
    inventory: dataset.inventory.map(normalizeInventory),
    demands: dataset.demands.map(normalizeDemand),
    purchaseOrders: dataset.purchaseOrders.map(normalizePurchaseOrder),
    suppliers: dataset.suppliers.map(normalizeSupplier),
    supplierParts: dataset.supplierParts.map(normalizeSupplierPart),
  };
}
