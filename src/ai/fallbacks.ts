import { formatDisplayDate } from '../lib/dates';
import type { EngineeringChange, PurchaseOrder, Recommendation, WorkspaceDataset } from '../types';

export function buildDeterministicSupplierEmail(
  dataset: WorkspaceDataset,
  change: EngineeringChange,
  rec: Recommendation
): string {
  const target = rec.recommended ?? rec.escalation?.nearestFeasiblePlan ?? rec.baseline;
  const cancelledIds = Object.entries(target.config.poActions)
    .filter(([, act]) => act === 'cancel')
    .map(([id]) => id);
  const pushedIds = Object.entries(target.config.poActions)
    .filter(([, act]) => act === 'push_out_7d' || act === 'push_out_14d')
    .map(([id]) => id);

  const relevantNewPo: PurchaseOrder | undefined = dataset.purchaseOrders
    .filter((p) => p.partId === change.newPartId)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

  const lines: string[] = [
    `Subject: Engineering Change ${change.id} — Schedule & PO Action Update (${change.oldPartId} -> ${change.newPartId})`,
    '',
    'Dear Supplier Partner,',
    '',
    `In support of engineering change ${change.id} (${change.title}), our planned cutover date is ${formatDisplayDate(target.config.effectiveDate)}.`,
  ];

  if (cancelledIds.length > 0) {
    lines.push(
      `Please cancel open purchase order(s) ${cancelledIds.join(', ')} for legacy part ${change.oldPartId} per agreed cancellation terms.`
    );
  }
  if (pushedIds.length > 0) {
    lines.push(
      `Please reschedule delivery for purchase order(s) ${pushedIds.join(', ')} (${change.oldPartId}) as coordinated with Procurement.`
    );
  }
  if (relevantNewPo) {
    lines.push(
      `Please confirm on-time shipment for ${relevantNewPo.id} (${relevantNewPo.qty.toLocaleString('en-IN')} units of ${change.newPartId}, scheduled ${formatDisplayDate(relevantNewPo.dueDate)}).`
    );
  }
  if (target.config.altSupplierOrderQty > 0 && target.config.altSupplierId) {
    lines.push(
      `An expedited allocation of ${target.config.altSupplierOrderQty.toLocaleString('en-IN')} units of ${change.newPartId} is requested from ${target.config.altSupplierId}.`
    );
  }

  lines.push('', 'Regards,', `${change.owner} · Manufacturing Planning`);
  return lines.join('\n');
}
