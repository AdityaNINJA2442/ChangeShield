import React, { useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import type { ProvenanceCitationId } from '../../data/provenance';
import { formatWeekdayDisplayDate } from '../../lib/dates';
import { formatQty, formatRs } from '../../lib/format';
import { ProvenanceChip } from '../Provenance';
import { AnimatedNumber, DeltaPill } from '../ui';
import type { ScenarioResult } from '../../types';

export function BeforeAfterSplitCard({
  baseline,
  afterPlan,
  isEscalation,
  shortageAvoided,
  exposureReducedRs,
  costSavedRs,
  isCustomData = false,
  onOpenCitation,
}: {
  baseline: ScenarioResult;
  afterPlan: ScenarioResult;
  isEscalation: boolean;
  shortageAvoided: number;
  exposureReducedRs: number;
  costSavedRs: number;
  isCustomData?: boolean;
  onOpenCitation?: (citationId: ProvenanceCitationId) => void;
}) {
  const [splitPct, setSplitPct] = useState(50);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const updateFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(15, Math.min(85, Math.round(pct))));
  };

  return (
    <div className="ct-card overflow-hidden">
      {/* Header + Quick Reveal Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-6 py-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-lg font-semibold text-[var(--text)]">
              Before vs after comparison
            </h2>
            {onOpenCitation && (
              <ProvenanceChip
                citationId={isCustomData ? 'custom_user_data' : 'illustrative_scenario'}
                onOpenCitation={onOpenCitation}
              />
            )}
          </div>
          <p className="text-xs text-[var(--text-2)]">
            Drag the center divider to focus on the original date or the proposed plan
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-1 text-xs">
          {[
            { label: 'Original', val: 85 },
            { label: 'Split 50/50', val: 50 },
            { label: 'New plan', val: 15 },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={() => setSplitPct(btn.val)}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                Math.abs(splitPct - btn.val) <= 8
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs font-semibold'
                  : 'text-[var(--text-2)] hover:text-[var(--text)]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Split Comparison Surface with Draggable Divider */}
      <div
        ref={containerRef}
        onPointerMove={(e) => {
          if (dragging) updateFromClientX(e.clientX);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerLeave={() => setDragging(false)}
        className="relative grid grid-cols-1 md:grid-cols-2 select-none"
      >
        {/* Left: BEFORE (Original date) */}
        <div
          className="p-6 space-y-5 bg-[var(--surface-raised)] transition-opacity duration-150"
          style={{ opacity: splitPct < 25 ? 0.55 : 1 }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">
              Before · Original date
            </span>
            <span className="font-mono text-xs text-[var(--text-2)]">
              {formatWeekdayDisplayDate(baseline.config.effectiveDate)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-xs text-[var(--text-2)]">Shortages</div>
              <div
                className="mt-1 font-display text-4xl font-bold"
                style={{
                  color: baseline.totalShortageUnits > 0 ? 'var(--risk-text)' : 'var(--text)',
                }}
              >
                <AnimatedNumber value={baseline.totalShortageUnits} formatter={formatQty} />
                <span className="ml-1 font-sans text-sm font-normal text-[var(--text-3)]">
                  u
                </span>
              </div>
            </div>

            <div>
              <div className="text-xs text-[var(--text-2)]">Money tied up</div>
              <div className="mt-1 font-display text-3xl font-bold text-[var(--text)]">
                <AnimatedNumber value={baseline.reuse.trulyStrandedExposureRs} formatter={formatRs} />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs">
            <span className="text-[var(--text-2)]">Total scenario cost</span>
            <span className="font-mono text-sm font-semibold text-[var(--text)]">
              {formatRs(baseline.totalCost)}
            </span>
          </div>
        </div>

        {/* Right: AFTER (Recommended / Selected) */}
        <div
          className="p-6 space-y-5 bg-[var(--surface)] border-t md:border-t-0 md:border-l border-[var(--border)] transition-opacity duration-150"
          style={{ opacity: splitPct > 75 ? 0.55 : 1 }}
        >
          <div className="flex items-center justify-between">
            <span
              className="text-xs font-semibold uppercase tracking-wide"
              style={{ color: isEscalation ? 'var(--risk-text)' : 'var(--success-text)' }}
            >
              {isEscalation ? 'Closest option · Blocked' : 'After · Recommended plan'}
            </span>
            <span className="font-mono text-xs font-medium text-[var(--text)]">
              {formatWeekdayDisplayDate(afterPlan.config.effectiveDate)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-xs text-[var(--text-2)]">Shortages</div>
              <div
                className="mt-1 font-display text-4xl font-bold"
                style={{
                  color: afterPlan.totalShortageUnits > 0 ? 'var(--risk-text)' : 'var(--success-text)',
                }}
              >
                <AnimatedNumber value={afterPlan.totalShortageUnits} formatter={formatQty} />
                <span className="ml-1 font-sans text-sm font-normal text-[var(--text-3)]">
                  u
                </span>
              </div>
            </div>

            <div>
              <div className="text-xs text-[var(--text-2)]">Money tied up</div>
              <div className="mt-1 font-display text-3xl font-bold text-[var(--text)]">
                <AnimatedNumber value={afterPlan.reuse.trulyStrandedExposureRs} formatter={formatRs} />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs">
            <span className="text-[var(--text-2)]">Total scenario cost</span>
            <span className="font-mono text-sm font-semibold text-[var(--text)]">
              {formatRs(afterPlan.totalCost)}
            </span>
          </div>
        </div>

        {/* Draggable Center Divider Handle (desktop) */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Drag to compare before and after"
          aria-valuemin={15}
          aria-valuemax={85}
          aria-valuenow={splitPct}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') setSplitPct((p) => Math.max(15, p - 10));
            if (e.key === 'ArrowRight') setSplitPct((p) => Math.min(85, p + 10));
          }}
          onPointerDown={(e) => {
            e.preventDefault();
            setDragging(true);
            updateFromClientX(e.clientX);
          }}
          style={{ left: `${splitPct}%` }}
          className="hidden md:flex absolute inset-y-0 z-20 -translate-x-1/2 cursor-ew-resize flex-col items-center justify-center"
        >
          <div className="h-full w-[2px] bg-[var(--accent)] opacity-75" />
          <div className="absolute flex h-8 w-8 items-center justify-center rounded-full border-2 border-[var(--accent-fg)] bg-[var(--accent)] text-[var(--accent-fg)] shadow-md">
            <MoveHorizontal className="h-4 w-4" strokeWidth={2} />
          </div>
        </div>
      </div>

      {/* Delta Summary Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface-raised)] px-6 py-3.5 text-xs">
        <span className="text-[var(--text-2)]">Net difference vs original date:</span>
        <div className="flex flex-wrap items-center gap-2.5">
          <DeltaPill
            label={
              shortageAvoided >= 0
                ? `${formatQty(shortageAvoided)} u shortage avoided`
                : `${formatQty(Math.abs(shortageAvoided))} u more shortage`
            }
            positive={shortageAvoided >= 0}
          />
          <DeltaPill
            label={
              exposureReducedRs >= 0
                ? `${formatRs(exposureReducedRs)} less tied up`
                : `${formatRs(Math.abs(exposureReducedRs))} more tied up`
            }
            positive={exposureReducedRs >= 0}
          />
          <DeltaPill
            label={
              costSavedRs >= 0
                ? `${formatRs(costSavedRs)} saved ${
                    isCustomData ? 'on uploaded scenario' : 'on illustrative scenarios'
                  }`
                : `${formatRs(Math.abs(costSavedRs))} extra cost`
            }
            positive={costSavedRs >= 0}
          />
        </div>
      </div>
    </div>
  );
}
