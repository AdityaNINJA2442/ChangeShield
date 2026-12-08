import React, { useMemo } from 'react';
import { formatQty } from '../../lib/format';
import type { EngineeringChange, ScenarioResult } from '../../types';

export function OldStockFlowBand({
  change,
  scenario,
}: {
  change: EngineeringChange;
  scenario: ScenarioResult;
}) {
  const usedBeforeSwitch = useMemo(
    () => scenario.dailyRows.reduce((s, r) => s + r.oldTargetConsumption, 0),
    [scenario.dailyRows]
  );

  const reusedOtherProducts = scenario.reuse.reusableOtherProductsInHorizon;
  const sparesAndPostHorizon =
    scenario.reuse.reusableSparesInHorizon + scenario.reuse.eligiblePostHorizonReuse;
  const leftover = scenario.reuse.trulyStrandedQty;

  const segments = [
    {
      key: 'used-before',
      label: `Used by ${change.targetProductId} before switch`,
      qty: usedBeforeSwitch,
      color: 'var(--chart-old)',
      fg: 'var(--chart-old-fg)',
      hatch: false,
    },
    {
      key: 'reused-other',
      label: 'Reused by other products',
      qty: reusedOtherProducts,
      color: 'var(--chart-new)',
      fg: 'var(--chart-new-fg)',
      hatch: false,
    },
    {
      key: 'spares',
      label: 'Service spares & post-window',
      qty: sparesAndPostHorizon,
      color: 'var(--chart-reuse)',
      fg: 'var(--chart-reuse-fg)',
      hatch: false,
    },
    {
      key: 'leftover',
      label: "Left over (can't use elsewhere)",
      qty: leftover,
      color: 'var(--chart-shortage)',
      fg: 'var(--chart-shortage-fg)',
      hatch: true,
    },
  ];

  const total = Math.max(
    1,
    segments.reduce((s, seg) => s + seg.qty, 0)
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-semibold text-[var(--text)]">
            Where did the old stock go?
          </h3>
          <p className="text-xs text-[var(--text-2)]">
            Total {change.oldPartId} flow across the 45-day plan and reuse window
          </p>
        </div>
        <span className="font-mono text-xs text-[var(--text-2)]">
          Total tracked: <strong className="text-[var(--text)]">{formatQty(total)} u</strong>
        </span>
      </div>

      {/* Stacked Flow Bar */}
      <div className="flex h-7 w-full overflow-hidden rounded-[8px] border border-[var(--border)] bg-[var(--surface-raised)]">
        {segments.map((seg) => {
          const pct = (seg.qty / total) * 100;
          if (pct <= 0) return null;
          return (
            <div
              key={seg.key === 'leftover' ? `leftover-${leftover}` : seg.key}
              style={{
                width: `${pct}%`,
                backgroundColor: seg.color,
              }}
              title={`${seg.label}: ${formatQty(seg.qty)} units (${Math.round(pct)}%)`}
              className={`relative flex items-center justify-center transition-all duration-300 ${
                seg.key === 'leftover' ? 'ct-pulse-once' : ''
              }`}
            >
              {seg.hatch && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-35"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(-45deg, transparent, transparent 4px, currentColor 4px, currentColor 8px)',
                    color: seg.fg,
                  }}
                />
              )}
              {pct >= 11 && (
                <span
                  className="relative z-10 font-mono text-[11px] font-semibold"
                  style={{ color: seg.fg }}
                >
                  {formatQty(seg.qty)}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Breakdown Legend */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {segments.map((seg) => {
          const pct = Math.round((seg.qty / total) * 100);
          return (
            <div key={seg.key} className="flex items-start gap-2.5 text-xs">
              <span
                className={`mt-1 h-2.5 w-2.5 rounded-sm shrink-0 border border-[var(--border)] ${
                  seg.hatch ? 'ct-hatch-shortage' : ''
                }`}
                style={{ backgroundColor: seg.color }}
              />
              <div>
                <div className="text-[var(--text-2)]">{seg.label}</div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[var(--text)]">
                  {formatQty(seg.qty)} u{' '}
                  <span className="text-[11px] font-normal text-[var(--text-3)]">
                    ({pct}%)
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
