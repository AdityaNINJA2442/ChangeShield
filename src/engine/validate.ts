import type { DataQualityIssue, DataQualityReport, WorkspaceDataset } from '../types';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function checkDuplicateIds<T extends { id: string }>(
  items: T[],
  dataset: string,
  issues: DataQualityIssue[]
): Set<string> {
  const seen = new Set<string>();
  for (const item of items) {
    if (!item.id) {
      issues.push({
        id: `DQ-${dataset}-EMPTY-ID-${issues.length}`,
        severity: 'error',
        dataset,
        recordId: '(missing)',
        field: 'id',
        message: `${dataset} record is missing required ID.`,
      });
      continue;
    }
    if (seen.has(item.id)) {
      issues.push({
        id: `DQ-${dataset}-DUP-${item.id}-${issues.length}`,
        severity: 'error',
        dataset,
        recordId: item.id,
        field: 'id',
        message: `Duplicate ${dataset} ID "${item.id}".`,
      });
    }
    seen.add(item.id);
  }
  return seen;
}

export function validateDataset(dataset: WorkspaceDataset): DataQualityReport {
  const issues: DataQualityIssue[] = [];

  const partIds = checkDuplicateIds(dataset.parts, 'Parts', issues);
  const productIds = checkDuplicateIds(dataset.products, 'Products', issues);
  const supplierIds = checkDuplicateIds(dataset.suppliers, 'Suppliers', issues);
  checkDuplicateIds(dataset.changes, 'EngineeringChanges', issues);
  checkDuplicateIds(dataset.bomLines, 'BOM', issues);
  checkDuplicateIds(dataset.inventory, 'Inventory', issues);
  checkDuplicateIds(dataset.demands, 'Demand', issues);
  checkDuplicateIds(dataset.purchaseOrders, 'PurchaseOrders', issues);
  checkDuplicateIds(dataset.supplierParts, 'SupplierParts', issues);

  // Parts checks
  for (const p of dataset.parts) {
    if (!p.name) {
      issues.push({
        id: `DQ-PART-NAME-${p.id}`,
        severity: 'warning',
        dataset: 'Parts',
        recordId: p.id,
        field: 'name',
        message: `Part ${p.id} has an empty description.`,
      });
    }
    if (p.unitCost < 0) {
      issues.push({
        id: `DQ-PART-COST-${p.id}`,
        severity: 'error',
        dataset: 'Parts',
        recordId: p.id,
        field: 'unitCost',
        message: `Part ${p.id} has negative unit cost (${p.unitCost}).`,
      });
    }
  }

  // BOM checks
  for (const b of dataset.bomLines) {
    if (!productIds.has(b.parentProductId)) {
      issues.push({
        id: `DQ-BOM-PROD-${b.id}`,
        severity: 'error',
        dataset: 'BOM',
        recordId: b.id,
        field: 'parentProductId',
        message: `BOM ${b.id} references unknown product "${b.parentProductId}".`,
      });
    }
    if (!partIds.has(b.partId)) {
      issues.push({
        id: `DQ-BOM-PART-${b.id}`,
        severity: 'error',
        dataset: 'BOM',
        recordId: b.id,
        field: 'partId',
        message: `BOM ${b.id} references unknown part "${b.partId}".`,
      });
    }
    if (b.qtyPer <= 0) {
      issues.push({
        id: `DQ-BOM-QTY-${b.id}`,
        severity: 'error',
        dataset: 'BOM',
        recordId: b.id,
        field: 'qtyPer',
        message: `BOM ${b.id} has non-positive qtyPer (${b.qtyPer}).`,
      });
    }
  }

  // Inventory checks
  for (const inv of dataset.inventory) {
    if (!partIds.has(inv.partId)) {
      issues.push({
        id: `DQ-INV-PART-${inv.id}`,
        severity: 'error',
        dataset: 'Inventory',
        recordId: inv.id,
        field: 'partId',
        message: `Inventory ${inv.id} references unknown part "${inv.partId}".`,
      });
    }
    if (inv.qty < 0) {
      issues.push({
        id: `DQ-INV-QTY-${inv.id}`,
        severity: 'error',
        dataset: 'Inventory',
        recordId: inv.id,
        field: 'qty',
        message: `Inventory ${inv.id} has negative stock (${inv.qty}).`,
      });
    }
    if (!ISO_DATE_RE.test(inv.asOfDate)) {
      issues.push({
        id: `DQ-INV-DATE-${inv.id}`,
        severity: 'warning',
        dataset: 'Inventory',
        recordId: inv.id,
        field: 'asOfDate',
        message: `Inventory ${inv.id} has invalid date "${inv.asOfDate}".`,
      });
    }
  }

  // Demand checks
  for (const d of dataset.demands) {
    if (!d.isServiceSpare && !productIds.has(d.productId)) {
      issues.push({
        id: `DQ-DEM-PROD-${d.id}`,
        severity: 'error',
        dataset: 'Demand',
        recordId: d.id,
        field: 'productId',
        message: `Demand ${d.id} references unknown product "${d.productId}".`,
      });
    }
    if (d.isServiceSpare && (!d.partId || !partIds.has(d.partId))) {
      issues.push({
        id: `DQ-DEM-PART-${d.id}`,
        severity: 'error',
        dataset: 'Demand',
        recordId: d.id,
        field: 'partId',
        message: `Service spare demand ${d.id} references unknown part "${d.partId || '(empty)'}".`,
      });
    }
    if (d.dailyQty < 0) {
      issues.push({
        id: `DQ-DEM-QTY-${d.id}`,
        severity: 'error',
        dataset: 'Demand',
        recordId: d.id,
        field: 'dailyQty',
        message: `Demand ${d.id} has negative daily quantity (${d.dailyQty}).`,
      });
    }
  }

  // Purchase order checks
  for (const po of dataset.purchaseOrders) {
    if (!partIds.has(po.partId)) {
      issues.push({
        id: `DQ-PO-PART-${po.id}`,
        severity: 'error',
        dataset: 'PurchaseOrders',
        recordId: po.id,
        field: 'partId',
        message: `PO ${po.id} references unknown part "${po.partId}".`,
      });
    }
    if (!supplierIds.has(po.supplierId)) {
      issues.push({
        id: `DQ-PO-SUP-${po.id}`,
        severity: 'error',
        dataset: 'PurchaseOrders',
        recordId: po.id,
        field: 'supplierId',
        message: `PO ${po.id} references unknown supplier "${po.supplierId}".`,
      });
    }
    if (po.qty < 0) {
      issues.push({
        id: `DQ-PO-QTY-${po.id}`,
        severity: 'error',
        dataset: 'PurchaseOrders',
        recordId: po.id,
        field: 'qty',
        message: `PO ${po.id} has negative quantity (${po.qty}).`,
      });
    }
    if (!ISO_DATE_RE.test(po.dueDate)) {
      issues.push({
        id: `DQ-PO-DATE-${po.id}`,
        severity: 'error',
        dataset: 'PurchaseOrders',
        recordId: po.id,
        field: 'dueDate',
        message: `PO ${po.id} has invalid due date "${po.dueDate}".`,
      });
    }
  }

  // SupplierPart checks
  for (const sp of dataset.supplierParts) {
    if (!supplierIds.has(sp.supplierId) || !partIds.has(sp.partId)) {
      issues.push({
        id: `DQ-SP-REF-${sp.id}`,
        severity: 'error',
        dataset: 'SupplierParts',
        recordId: sp.id,
        field: 'supplierId/partId',
        message: `SupplierPart ${sp.id} references missing supplier or part.`,
      });
    }
    if (
      sp.leadTimeMinDays > sp.leadTimeModeDays ||
      sp.leadTimeModeDays > sp.leadTimeMaxDays ||
      sp.leadTimeMinDays < 0
    ) {
      issues.push({
        id: `DQ-SP-LT-${sp.id}`,
        severity: 'warning',
        dataset: 'SupplierParts',
        recordId: sp.id,
        field: 'leadTime',
        message: `SupplierPart ${sp.id} lead time ordering invalid (${sp.leadTimeMinDays}/${sp.leadTimeModeDays}/${sp.leadTimeMaxDays}).`,
      });
    }
    if (sp.weeklyCapacity < 0) {
      issues.push({
        id: `DQ-SP-CAP-${sp.id}`,
        severity: 'error',
        dataset: 'SupplierParts',
        recordId: sp.id,
        field: 'weeklyCapacity',
        message: `SupplierPart ${sp.id} has negative weekly capacity.`,
      });
    }
  }

  // Engineering Change checks
  for (const c of dataset.changes) {
    if (!partIds.has(c.oldPartId)) {
      issues.push({
        id: `DQ-EC-OLDPART-${c.id}`,
        severity: 'error',
        dataset: 'EngineeringChanges',
        recordId: c.id,
        field: 'oldPartId',
        message: `Change ${c.id} references unknown old part "${c.oldPartId}".`,
      });
    }
    if (!partIds.has(c.newPartId)) {
      issues.push({
        id: `DQ-EC-NEWPART-${c.id}`,
        severity: 'error',
        dataset: 'EngineeringChanges',
        recordId: c.id,
        field: 'newPartId',
        message: `Change ${c.id} references unknown new part "${c.newPartId}".`,
      });
    }
    if (!productIds.has(c.targetProductId)) {
      issues.push({
        id: `DQ-EC-PROD-${c.id}`,
        severity: 'error',
        dataset: 'EngineeringChanges',
        recordId: c.id,
        field: 'targetProductId',
        message: `Change ${c.id} references unknown product "${c.targetProductId}".`,
      });
    }
    if (!ISO_DATE_RE.test(c.proposedEffectiveDate)) {
      issues.push({
        id: `DQ-EC-DATE-${c.id}`,
        severity: 'error',
        dataset: 'EngineeringChanges',
        recordId: c.id,
        field: 'proposedEffectiveDate',
        message: `Change ${c.id} has invalid proposed effective date "${c.proposedEffectiveDate}".`,
      });
    }
    if (!c.owner) {
      issues.push({
        id: `DQ-EC-OWNER-${c.id}`,
        severity: 'warning',
        dataset: 'EngineeringChanges',
        recordId: c.id,
        field: 'owner',
        message: `Change ${c.id} has no assigned owner.`,
      });
    }
  }

  const checkedRecords =
    dataset.changes.length +
    dataset.parts.length +
    dataset.products.length +
    dataset.bomLines.length +
    dataset.inventory.length +
    dataset.demands.length +
    dataset.purchaseOrders.length +
    dataset.suppliers.length +
    dataset.supplierParts.length;

  const penalty = issues.reduce((sum, i) => sum + (i.severity === 'error' ? 12 : 4), 0);
  const score = Math.max(0, Math.min(100, 100 - penalty));

  return { score, issues, checkedRecords };
}
