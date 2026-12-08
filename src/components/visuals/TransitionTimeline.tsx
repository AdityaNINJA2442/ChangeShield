import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { addDaysISO, formatShortDate } from '../../lib/dates';
import { formatQty } from '../../lib/format';
import type { EngineeringChange, ScenarioResult, WorkspaceDataset } from '../../types';

interface PoMarker {
  id: string;
  partId: string;
  qty: number;
  arrivalDate: string;
  dayIndex: number;
  cancellable: boolean;
  cancelled: boolean;
}

export function TransitionTimeline({
  dataset,
  change,
  scenario,
  compact = false,
}: {
  dataset: WorkspaceDataset;
  change: EngineeringChange;
  scenario: ScenarioResult;
  compact?: boolean;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const rows = scenario.dailyRows;
  const totalDays = Math.max(1, rows.length);

  const poMarkers = useMemo<PoMarker[]>(() => {
    const slips = scenario.config.whatIfOverrides?.supplierSlipDays ?? {};
    const forcedCancelled = new Set(
      scenario.config.whatIfOverrides?.forcedCancelledPoIds ?? []
    );
    const relevant = dataset.purchaseOrders.filter(
      (p) => p.partId === change.oldPartId || p.partId === change.newPartId
    );
    const sortedNew = relevant
      .filter((p) => p.partId === change.newPartId)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const primaryNewId = sortedNew[0]?.id;

    return relevant.map((po) => {
      const act = forcedCancelled.has(po.id)
        ? 'cancel'
        : (scenario.config.poActions[po.id] ?? 'keep');
      const cancelled = act === 'cancel' || po.status === 'Cancelled';
      let shift = slips[po.supplierId] ?? 0;
      if (!cancelled) {
        if (act === 'push_out_7d') shift += 7;
        if (act === 'push_out_14d') shift += 14;
        if (po.id === primaryNewId && scenario.config.expediteNewPoDays > 0) {
          shift -= scenario.config.expediteNewPoDays;
        }
      }
      const arrivalDate = addDaysISO(po.dueDate, shift);
      const dayIndex = rows.findIndex((r) => r.date === arrivalDate);
      return {
        id: po.id,
        partId: po.partId,
        qty: act === 'reduce_50pct' ? Math.round(po.qty * 0.5) : po.qty,
        arrivalDate,
        dayIndex,
        cancellable: po.cancellable && po.status !== 'InTransit',
        cancelled,
      };
    });
  }, [dataset.purchaseOrders, change.oldPartId, change.newPartId, scenario.config, rows]);

  const maxStock = useMemo(() => {
    let m = 100;
    for (const r of rows) {
      if (r.oldEnding > m) m = r.oldEnding;
      if (r.newEnding > m) m = r.newEnding;
    }
    return m;
  }, [rows]);

  const maxDemand = useMemo(() => {
    let m = 50;
    for (const r of rows) {
      const total = r.oldTargetConsumption + r.oldReuseConsumption + r.newConsumption + r.newShortage + r.oldShortage;
      if (total > m) m = total;
    }
    return m;
  }, [rows]);

  const switchIdx = rows.findIndex((r) => r.date === scenario.config.effectiveDate);
  const switchPct =
    switchIdx >= 0 ? ((switchIdx + 0.5) / totalDays) * 100 : 25;

  // Build SVG smooth area paths in 0..1000 x 0..100 coordinates
  const buildAreaPath = (values: number[], maxVal: number) => {
    if (values.length === 0) return { area: '', line: '' };
    const pts = values.map((v, idx) => {
      const x = (idx / Math.max(1, values.length - 1)) * 1000;
      const y = 94 - (v / Math.max(1, maxVal)) * 84;
      return { x, y };
    });
    const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const area = `${line} L 1000 98 L 0 98 Z`;
    return { area, line };
  };

  const oldPaths = useMemo(
    () => buildAreaPath(rows.map((r) => r.oldEnding), maxStock),
    [rows, maxStock]
  );
  const newPaths = useMemo(
    () => buildAreaPath(rows.map((r) => r.newEnding), maxStock),
    [rows, maxStock]
  );

  const hoveredRow = hoveredIdx !== null ? rows[hoveredIdx] : null;
  const hoveredPos =
    hoveredRow ? poMarkers.filter((p) => p.arrivalDate === hoveredRow.date) : [];

  if (compact) {
    // Live mini-timeline preview for the Overview hero band
    return (
      <div className="ct-hero-card p-4 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[var(--hero-text)]">
            {change.id} transition preview
          </span>
          <span className="font-mono text-[11px] font-semibold text-[var(--accent-text)]">
            Switch {formatShortDate(scenario.config.effectiveDate)}
          </span>
        </div>

        <div className="relative h-24 w-full overflow-hidden rounded-lg bg-[var(--surface-raised)] border border-[var(--border)]">
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="h-full w-full">
            {rows.map((r, i) => {
              const short = r.newShortage + r.oldShortage;
              if (short <= 0) return null;
              const x = (i / totalDays) * 1000;
              const w = 1000 / totalDays;
              return (
                <rect
                  key={r.date}
                  x={x}
                  y={0}
                  width={w}
                  height={100}
                  fill="var(--chart-shortage)"
                  fillOpacity={0.28}
                />
              );
            })}
            <path d={oldPaths.area} fill="var(--chart-old)" fillOpacity={0.24} />
            <motion.path
              d={oldPaths.line}
              fill="none"
              stroke="var(--chart-old)"
              strokeWidth="2.5"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
            />
            <path d={newPaths.area} fill="var(--chart-new)" fillOpacity={0.24} />
            <motion.path
              d={newPaths.line}
              fill="none"
              stroke="var(--chart-new)"
              strokeWidth="2.5"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.46, ease: [0.16, 1, 0.3, 1] }}
            />
          </svg>
          <div
            className="absolute inset-y-0 w-[2px] bg-[var(--accent)]"
            style={{ left: `${switchPct}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-[var(--hero-text-2)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--chart-old)]" />
            {change.oldPartId}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--chart-new)]" />
            {change.newPartId}
          </span>
          <span className="font-mono font-medium text-[var(--hero-text)]">
            {scenario.totalShortageUnits > 0
              ? `${formatQty(scenario.totalShortageUnits)} u short`
              : '0 shortage'}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-[var(--text)]">
            45-day transition timeline
          </h3>
          <p className="text-xs text-[var(--text-2)]">
            Hover any day to inspect stock levels, incoming orders, and production demand
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] text-[var(--text-2)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--chart-old)]" />
            {change.oldPartId} (old)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--chart-new)]" />
            {change.newPartId} (new)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-0.5 bg-[var(--accent)]" />
            Switch date
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="ct-hatch-shortage h-2.5 w-2.5 rounded-sm border border-[var(--chart-shortage)]" />
            Shortage
          </span>
        </div>
      </div>

      {/* 4-Lane Swim-Lane Diagram */}
      <div className="relative rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        {/* Floating Day Inspection Tooltip */}
        {hoveredRow && hoveredIdx !== null && (
          <div
            className="pointer-events-none absolute top-2 z-30 -translate-x-1/2 rounded-lg border border-[var(--tooltip-border)] bg-[var(--tooltip-bg)] px-3 py-2 text-[11px] text-[var(--tooltip-fg)] shadow-xl whitespace-nowrap"
            style={{
              left: `${Math.max(14, Math.min(86, ((hoveredIdx + 0.5) / totalDays) * 100))}%`,
            }}
          >
            <div className="font-mono font-semibold text-[var(--accent)]">
              {formatShortDate(hoveredRow.date)}
            </div>
            <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 font-mono">
              <span className="text-[var(--tooltip-muted)]">Old stock:</span>
              <span className="text-right">{formatQty(hoveredRow.oldEnding)} u</span>
              <span className="text-[var(--tooltip-muted)]">New stock:</span>
              <span className="text-right text-[var(--success)]">{formatQty(hoveredRow.newEnding)} u</span>
              <span className="text-[var(--tooltip-muted)]">Demand:</span>
              <span className="text-right">
                {formatQty(
                  hoveredRow.oldTargetConsumption +
                    hoveredRow.oldReuseConsumption +
                    hoveredRow.newConsumption +
                    hoveredRow.newShortage
                )}{' '}
                u
              </span>
              {(hoveredRow.newShortage + hoveredRow.oldShortage) > 0 && (
                <>
                  <span className="text-[var(--risk)]">Shortage:</span>
                  <span className="text-right font-semibold text-[var(--risk)]">
                    {formatQty(hoveredRow.newShortage + hoveredRow.oldShortage)} u
                  </span>
                </>
              )}
            </div>
            {hoveredPos.length > 0 && (
              <div className="mt-1 border-t border-[var(--tooltip-border)] pt-1 font-mono text-[10px] text-[var(--tooltip-muted)]">
                {hoveredPos.map((p) => `${p.id} (${p.cancelled ? 'cancelled' : `${formatQty(p.qty)}u`})`).join(', ')}
              </div>
            )}
          </div>
        )}

        <div className="relative space-y-2.5">
          {/* Vertical Accent Switch Line spanning all 4 lanes */}
          <div
            className="pointer-events-none absolute inset-y-0 z-10 flex flex-col items-center transition-all duration-200 ease-out"
            style={{
              left: `calc(112px + (100% - 112px) * ${Math.max(4, Math.min(96, switchPct)) / 100})`,
            }}
          >
            <div className="-mt-2 rounded bg-[var(--accent)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)] shadow-xs whitespace-nowrap">
              {formatShortDate(scenario.config.effectiveDate)}
            </div>
            <div className="w-[2px] flex-1 bg-[var(--accent)]" />
          </div>

          {/* Hover Vertical Crosshair */}
          {hoveredIdx !== null && (
            <div
              className="pointer-events-none absolute inset-y-0 z-10 w-px bg-[var(--border-strong)]"
              style={{
                left: `calc(112px + (100% - 112px) * ${((hoveredIdx + 0.5) / totalDays)})`,
              }}
            />
          )}

          {/* Lane 1: Old part stock */}
          <div className="grid grid-cols-[112px_1fr] items-center gap-0">
            <div className="pr-3">
              <div className="text-xs font-medium text-[var(--text)]">Old part</div>
              <div className="font-mono text-[10px] text-[var(--text-3)] truncate">
                {change.oldPartId}
              </div>
            </div>
            <div className="relative h-14 rounded-md border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
              <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="h-full w-full">
                <path
                  d={oldPaths.area}
                  fill="var(--chart-old)"
                  fillOpacity={0.2}
                  className="transition-all duration-200"
                />
                <motion.path
                  d={oldPaths.line}
                  fill="none"
                  stroke="var(--chart-old)"
                  strokeWidth="2"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                />
              </svg>
            </div>
          </div>

          {/* Lane 2: Purchase orders */}
          <div className="grid grid-cols-[112px_1fr] items-center gap-0">
            <div className="pr-3">
              <div className="text-xs font-medium text-[var(--text)]">Orders</div>
              <div className="text-[10px] text-[var(--text-3)]">Dashed = free cancel</div>
            </div>
            <div className="relative h-14 rounded-md border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
              <div className="absolute inset-x-0 top-1/2 h-px bg-[var(--border)]" />
              {(() => {
                const visiblePos = poMarkers
                  .filter((po) => po.dayIndex >= 0)
                  .sort((a, b) => a.dayIndex - b.dayIndex);
                let prevDay = -999;
                let prevRow = 1;
                return visiblePos.map((po) => {
                  const row = po.dayIndex - prevDay <= 4 ? (prevRow === 0 ? 1 : 0) : 0;
                  prevDay = po.dayIndex;
                  prevRow = row;
                  const rawPct = ((po.dayIndex + 0.5) / totalDays) * 100;
                  const leftPct = Math.max(7, Math.min(93, rawPct));
                  const isNew = po.partId === change.newPartId;
                  const topClass = visiblePos.some(
                    (other) => other.id !== po.id && Math.abs(other.dayIndex - po.dayIndex) <= 4
                  )
                    ? row === 0
                      ? 'top-[28%]'
                      : 'top-[72%]'
                    : 'top-1/2';
                  return (
                    <div
                      key={po.id}
                      style={{ left: `${leftPct}%` }}
                      title={`${po.id}: ${formatQty(po.qty)}u on ${formatShortDate(po.arrivalDate)}`}
                      className={`absolute ${topClass} -translate-x-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 font-mono text-[10px] font-medium whitespace-nowrap ${
                        po.cancelled
                          ? 'border border-dashed border-[var(--border-strong)] bg-[var(--surface-raised)] text-[var(--text-3)] line-through'
                          : po.cancellable
                            ? 'border border-dashed border-[var(--chart-old)] bg-[var(--surface)] text-[var(--text)]'
                            : isNew
                              ? 'border border-[var(--chart-new)] bg-[var(--secondary-accent-tint)] text-[var(--text)]'
                              : 'border border-[var(--chart-old)] bg-[var(--neutral-tint)] text-[var(--text)]'
                      }`}
                    >
                      {po.id}
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          {/* Lane 3: New part supply */}
          <div className="grid grid-cols-[112px_1fr] items-center gap-0">
            <div className="pr-3">
              <div className="text-xs font-medium text-[var(--text)]">New part</div>
              <div className="font-mono text-[10px] text-[var(--text-3)] truncate">
                {change.newPartId}
              </div>
            </div>
            <div className="relative h-14 rounded-md border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
              <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="h-full w-full">
                <path
                  d={newPaths.area}
                  fill="var(--chart-new)"
                  fillOpacity={0.22}
                  className="transition-all duration-200"
                />
                <motion.path
                  d={newPaths.line}
                  fill="none"
                  stroke="var(--chart-new)"
                  strokeWidth="2.2"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.46, ease: [0.16, 1, 0.3, 1] }}
                />
              </svg>
            </div>
          </div>

          {/* Lane 4: Production demand & shortage bands */}
          <div className="grid grid-cols-[112px_1fr] items-center gap-0">
            <div className="pr-3">
              <div className="text-xs font-medium text-[var(--text)]">Production</div>
              <div className="text-[10px] text-[var(--text-3)]">Daily build need</div>
            </div>
            <div className="relative flex h-12 items-end gap-px rounded-md border border-[var(--border)] bg-[var(--surface)] px-1 py-1 overflow-hidden">
              {rows.map((r) => {
                const req =
                  r.oldTargetConsumption +
                  r.oldReuseConsumption +
                  r.newConsumption +
                  r.newShortage +
                  r.oldShortage;
                const short = r.newShortage + r.oldShortage;
                const heightPct = r.isWorkingDay
                  ? Math.max(12, Math.min(100, (req / maxDemand) * 100))
                  : 4;
                return (
                  <div
                    key={r.date}
                    className="relative flex-1 h-full flex items-end"
                  >
                    {short > 0 && (
                      <div
                        className="ct-hatch-shortage absolute inset-0 rounded-[2px] border border-[var(--chart-shortage)]"
                        title={`Shortage ${formatQty(short)} u on ${formatShortDate(r.date)}`}
                      />
                    )}
                    <div
                      className="w-full rounded-t-[2px] transition-all duration-150"
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor:
                          short > 0
                            ? 'var(--chart-shortage)'
                            : r.isWorkingDay
                              ? 'var(--chart-old)'
                              : 'var(--border)',
                        opacity: r.isWorkingDay ? 0.65 : 0.45,
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Day Hitboxes + X Axis Labels */}
          <div className="grid grid-cols-[112px_1fr]">
            <div />
            <div className="relative">
              <div className="flex justify-between font-mono text-[10px] text-[var(--text-3)] pt-1">
                {rows
                  .filter((_, idx) => idx === 0 || idx === rows.length - 1 || idx % 9 === 0)
                  .map((r) => (
                    <span key={r.date}>{formatShortDate(r.date)}</span>
                  ))}
              </div>
            </div>
          </div>

          {/* Full-Height Hover Overlay Grid aligned over the 4 lanes */}
          <div
            className="absolute inset-y-0 right-0 flex z-20"
            style={{ left: '112px' }}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {rows.map((r, idx) => (
              <div
                key={r.date}
                onMouseEnter={() => setHoveredIdx(idx)}
                className="flex-1 h-full cursor-crosshair"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
