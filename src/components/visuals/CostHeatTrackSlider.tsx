import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Star } from 'lucide-react';
import { addDaysISO, diffDaysISO, formatShortDate, formatWeekdayShortDate } from '../../lib/dates';
import { formatQty, formatRs } from '../../lib/format';
import { getSliderStopColors, useTheme } from '../../lib/theme';
import type { DelayCurvePoint, EngineeringChange } from '../../types';

function interpolateHeatColor(
  t: number,
  stops: ReturnType<typeof getSliderStopColors>
): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [from, to, u] =
    clamped < 0.5
      ? [stops.cheap, stops.mid, clamped * 2]
      : [stops.mid, stops.expensive, (clamped - 0.5) * 2];

  const r = Math.round(from[0] + (to[0] - from[0]) * u);
  const g = Math.round(from[1] + (to[1] - from[1]) * u);
  const b = Math.round(from[2] + (to[2] - from[2]) * u);
  return `rgb(${r}, ${g}, ${b})`;
}

export function CostHeatTrackSlider({
  change,
  delayCurve,
  selectedDate,
  recommendedDate,
  disabled = false,
  onSelectDate,
}: {
  change: EngineeringChange;
  delayCurve: DelayCurvePoint[];
  selectedDate: string;
  recommendedDate?: string | null;
  disabled?: boolean;
  onSelectDate: (nextDate: string) => void;
}) {
  const { theme } = useTheme();
  const [hoveredPoint, setHoveredPoint] = useState<DelayCurvePoint | null>(null);

  const sliderStops = useMemo(() => getSliderStopColors(), [theme]);

  const selectedOffset = diffDaysISO(change.proposedEffectiveDate, selectedDate);
  const clampedOffset = Math.max(
    change.shiftMinDays,
    Math.min(change.shiftMaxDays, selectedOffset)
  );

  const { minFeasibleCost, maxFeasibleCost } = useMemo(() => {
    const feasibleCosts = delayCurve.filter((d) => d.feasible).map((d) => d.totalCostRs);
    const allCosts = delayCurve.map((d) => d.totalCostRs);
    const pool = feasibleCosts.length > 0 ? feasibleCosts : allCosts;
    return {
      minFeasibleCost: Math.min(...pool),
      maxFeasibleCost: Math.max(...pool),
    };
  }, [delayCurve]);

  const selectedIndex = Math.max(
    0,
    delayCurve.findIndex((p) => p.date === selectedDate)
  );
  const totalCells = Math.max(1, delayCurve.length);
  const thumbPct =
    totalCells === 1 ? 50 : ((selectedIndex + 0.5) / totalCells) * 100;

  const selectedPoint = delayCurve[selectedIndex] ?? delayCurve[0];
  const originalIdx = delayCurve.findIndex((p) => p.isOriginal);
  const bestIdx = recommendedDate ? delayCurve.findIndex((p) => p.date === recommendedDate) : -1;
  const staggerBest =
    originalIdx >= 0 && bestIdx >= 0 && Math.abs(originalIdx - bestIdx) <= 3;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <span className="text-xs font-medium text-[var(--text-2)]">
            Drag or click any day to test a switch date
          </span>
          <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
            <h2 className="font-display text-2xl font-bold text-[var(--text)]">
              Switch on {formatWeekdayShortDate(selectedDate)}
            </h2>
            <span className="font-mono text-xs text-[var(--text-3)]">
              {clampedOffset === 0
                ? '(Original date)'
                : `(${clampedOffset > 0 ? `+${clampedOffset}` : clampedOffset}d vs original)`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[var(--text-2)]">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--slider-cheap)] border border-[var(--border)]" />
            Low cost
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--slider-expensive)] border border-[var(--border)]" />
            High cost
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="ct-hatch-infeasible h-2.5 w-2.5 rounded-sm border border-[var(--border-strong)]" />
            Breaks rule
          </span>
        </div>
      </div>

      {/* Heat Track with Floating Accent Handle & Tooltip */}
      <div className={`relative pt-11 ${staggerBest ? 'pb-14' : 'pb-9'} select-none`}>
        {/* Floating Tooltip above Thumb */}
        <div
          className="pointer-events-none absolute top-0 z-20 -translate-x-1/2 transition-all duration-150 ease-out"
          style={{ left: `${Math.max(14, Math.min(86, thumbPct))}%` }}
        >
          <div className="rounded-lg bg-[var(--tooltip-bg)] px-3 py-1.5 text-center text-xs text-[var(--tooltip-fg)] shadow-lg whitespace-nowrap border border-[var(--tooltip-border)]">
            <span className="font-semibold text-[var(--accent)]">
              {formatShortDate(selectedDate)}
            </span>
            {selectedPoint && (
              <span className="ml-2 font-mono text-[11px] text-[var(--tooltip-muted)]">
                {formatRs(selectedPoint.totalCostRs)}
              </span>
            )}
          </div>
          <div className="mx-auto h-2 w-2 -mt-1 rotate-45 bg-[var(--tooltip-bg)] border-r border-b border-[var(--tooltip-border)]" />
        </div>

        {/* Heat-Track Day Cells */}
        <div className="relative flex h-11 w-full items-stretch gap-[2px] rounded-[10px] bg-[var(--surface-raised)] p-1 border border-[var(--border)]">
          {delayCurve.map((pt, idx) => {
            const isSelected = pt.date === selectedDate;
            const isBest = Boolean(recommendedDate && pt.date === recommendedDate);
            const span = Math.max(1, maxFeasibleCost - minFeasibleCost);
            const norm = (pt.totalCostRs - minFeasibleCost) / span;
            const bgColor = pt.feasible ? interpolateHeatColor(norm, sliderStops) : undefined;
            const badgePosClass =
              idx <= 1
                ? 'left-0 translate-x-0'
                : idx >= totalCells - 2
                  ? 'right-0 left-auto translate-x-0'
                  : 'left-1/2 -translate-x-1/2';

            const infeasibleReason = pt.feasible
              ? ''
              : pt.shortageUnits > 0
                ? `${formatQty(pt.shortageUnits)} units missing`
                : 'Mandatory date or supplier rule conflict';

            return (
              <motion.button
                key={pt.date}
                type="button"
                disabled={disabled}
                onMouseEnter={() => setHoveredPoint(pt)}
                onMouseLeave={() => setHoveredPoint(null)}
                onClick={() => !disabled && onSelectDate(pt.date)}
                whileHover={!disabled && pt.feasible ? { scaleY: 1.08 } : undefined}
                transition={{ duration: 0.14 }}
                aria-label={`Switch on ${formatShortDate(pt.date)}: ${
                  pt.feasible ? formatRs(pt.totalCostRs) : `Breaks a rule: ${infeasibleReason}`
                }`}
                className={`group relative flex-1 rounded-[5px] transition-opacity duration-150 focus-visible:z-20 ${
                  pt.feasible
                    ? 'hover:z-10'
                    : 'ct-hatch-infeasible opacity-75 hover:opacity-100'
                } ${isSelected ? 'ring-2 ring-[var(--accent)] z-10' : ''} ${disabled ? 'cursor-not-allowed opacity-75' : ''}`}
                style={{
                  backgroundColor: bgColor,
                }}
              >
                {/* Hover popover on non-selected cells */}
                {hoveredPoint?.date === pt.date && !isSelected && (
                  <span className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 rounded-md border border-[var(--tooltip-border)] bg-[var(--tooltip-bg)] px-2.5 py-1 text-[11px] text-[var(--tooltip-fg)] shadow-lg whitespace-nowrap">
                    {pt.feasible
                      ? `${pt.shortLabel}: ${formatRs(pt.totalCostRs)}`
                      : `Breaks a rule: ${infeasibleReason}`}
                  </span>
                )}

                {/* Bottom Flags: Original & Best (staggered vertically if close so they never overlap) */}
                {pt.isOriginal && (
                  <span
                    className={`pointer-events-none absolute top-full mt-2 inline-flex items-center gap-1 rounded bg-[var(--secondary-accent-tint)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--secondary-accent-text)] whitespace-nowrap ${badgePosClass}`}
                  >
                    Original
                  </span>
                )}
                {isBest && (
                  <span
                    className={`pointer-events-none absolute top-full ${
                      staggerBest ? 'mt-8' : 'mt-2'
                    } inline-flex items-center gap-1 rounded bg-[var(--accent)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)] whitespace-nowrap shadow-xs ${badgePosClass}`}
                  >
                    <Star className="h-2.5 w-2.5 fill-current" strokeWidth={1.5} />
                    <span>Best</span>
                  </span>
                )}
              </motion.button>
            );
          })}

          {/* Interactive Handle Indicator */}
          <div
            className="pointer-events-none absolute top-1/2 z-20 h-13 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-md border-2 border-[var(--accent-fg)] bg-[var(--accent)] shadow-md transition-all duration-150 ease-out"
            style={{ left: `${thumbPct}%` }}
            aria-hidden="true"
          >
            <span className="mx-auto mt-3.5 block h-4 w-[1.5px] rounded-full bg-[var(--accent-fg)] opacity-60" />
          </div>
        </div>

        {/* Synchronized Accessible Range Input Overlay */}
        <input
          type="range"
          aria-label="Effective switch date heat track slider"
          min={change.shiftMinDays}
          max={change.shiftMaxDays}
          step={1}
          disabled={disabled || change.shiftMinDays === change.shiftMaxDays}
          value={clampedOffset}
          onChange={(e) =>
            !disabled && onSelectDate(addDaysISO(change.proposedEffectiveDate, Number(e.target.value)))
          }
          className={`absolute inset-x-0 top-10 h-12 w-full opacity-0 z-10 ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
        />
      </div>
    </div>
  );
}
