import type { Supplier, WorkspaceDataset } from '../types';

export interface LocalWhatIfParseResult {
  mapped: boolean;
  clarificationMessage: string;
  summary: string;
  supplierId?: string;
  slipDays?: number;
  demandMultiplierPct?: number;
  cancelPoIds?: string[];
}

function matchSupplierFromQuery(text: string, suppliers: Supplier[]): Supplier | null {
  const lower = text.toLowerCase();

  // Match explicit code: SUP-B, SUP B, SUP_B
  const codeMatch = text.match(/\bSUP[-_\s]?([A-Z])\b/i);
  if (codeMatch) {
    const id = `SUP-${codeMatch[1].toUpperCase()}`;
    const found = suppliers.find((s) => s.id === id);
    if (found) return found;
  }

  // Match "supplier B" or "vendor C"
  const letterMatch = text.match(/\b(?:supplier|vendor)\s+([a-z])\b/i);
  if (letterMatch) {
    const id = `SUP-${letterMatch[1].toUpperCase()}`;
    const found = suppliers.find((s) => s.id === id);
    if (found) return found;
  }

  // Match full or first-word supplier name
  for (const s of suppliers) {
    const firstWord = s.name.split(' ')[0].toLowerCase();
    if (
      lower.includes(s.name.toLowerCase()) ||
      (firstWord.length > 3 && lower.includes(firstWord))
    ) {
      return s;
    }
  }

  return null;
}

/**
 * Deterministic-first What-If parser.
 * Parses demand shifts, supplier lead-time slips, generic delays, and PO cancellations locally
 * with ZERO network or Gemini API calls.
 */
export function parseWhatIfLocally(
  rawQuery: string,
  dataset: WorkspaceDataset
): LocalWhatIfParseResult | null {
  const query = rawQuery.trim();
  if (!query) return null;
  const lower = query.toLowerCase();

  // 1. Demand percentage shifts: "demand rises 14%", "demand falls 10%", "build volume +15%", "orders drop 8%"
  const pctMatch = query.match(/([+-]?\d+(?:\.\d+)?)\s*%/);
  const hasDemandCue = /\b(demand|build|volume|forecast|orders|consumption|output|production)\b/i.test(lower);
  const hasDirectionVerb = /\b(rise|rises|rose|increase|increases|increased|up|grow|grows|higher|fall|falls|fell|drop|drops|dropped|decrease|decreases|decreased|down|lower|cut|shrink)\b/i.test(lower);

  if (pctMatch && (hasDemandCue || hasDirectionVerb)) {
    const rawPct = Number(pctMatch[1]);
    if (Number.isFinite(rawPct)) {
      const isDrop = /\b(fall|falls|fell|drop|drops|dropped|decrease|decreases|decreased|down|lower|cut|shrink)\b/i.test(lower);
      const signedPct = isDrop && rawPct > 0 ? -rawPct : rawPct;
      const clampedPct = Math.max(-90, Math.min(300, signedPct));
      return {
        mapped: true,
        clarificationMessage: '',
        summary: `Daily demand ${clampedPct >= 0 ? `+${clampedPct}` : clampedPct}%`,
        demandMultiplierPct: clampedPct,
      };
    }
  }

  // 2. PO cancellation: "cancel PO-7003", "what if we cancel PO-7002 and PO-7003"
  const poMatches = Array.from(new Set((query.match(/\bPO-\d+\b/gi) ?? []).map((id) => id.toUpperCase())));
  if (poMatches.length > 0 && /\b(cancel|drop|remove|halt|stop|abort)\b/i.test(lower)) {
    const validPos = poMatches.filter((id) => dataset.purchaseOrders.some((p) => p.id === id));
    if (validPos.length > 0) {
      return {
        mapped: true,
        clarificationMessage: '',
        summary: `Cancel ${validPos.join(', ')}`,
        cancelPoIds: validPos,
      };
    }
  }

  // 3. Supplier slip / delay: "supplier B slips 10 days", "SUP-B delayed by 7d", "delay 5 days"
  const daysMatch = query.match(/(-?\d+)\s*(?:day|days|d)\b/i);
  const hasSlipCue = /\b(slip|slips|slipped|delay|delays|delayed|late|push|pushed|shift|shifted|slippage)\b/i.test(lower);
  const supplier = matchSupplierFromQuery(query, dataset.suppliers);

  if ((supplier && (daysMatch || hasSlipCue)) || (hasSlipCue && daysMatch)) {
    const activeChange = dataset.changes[0];
    const fallbackSupplierId =
      dataset.supplierParts.find(
        (sp) =>
          sp.partId === activeChange?.newPartId && sp.approvalStatus === 'Approved'
      )?.supplierId ??
      dataset.suppliers[1]?.id ??
      dataset.suppliers[0]?.id;

    const targetSup =
      supplier ?? dataset.suppliers.find((s) => s.id === fallbackSupplierId) ?? dataset.suppliers[0];
    const slipDays = daysMatch ? Math.max(0, Math.min(90, Number(daysMatch[1]))) : 10;

    if (targetSup) {
      return {
        mapped: true,
        clarificationMessage: '',
        summary: `${targetSup.name} (${targetSup.id}) slips +${slipDays} days`,
        supplierId: targetSup.id,
        slipDays,
      };
    }
  }

  return null;
}
