import React from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import type { NavTab } from '../pages/CommandCenterPage';

export interface TourStep {
  title: string;
  body: string;
  tab: NavTab;
  changeId?: string;
  effectiveDate?: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    title: '1. Start at Overview',
    body: 'See open changes at a glance with plain-language counts for expected shortages and money tied up.',
    tab: 'command',
    changeId: 'EC-2026-001',
  },
  {
    title: '2. Check what the change affects',
    body: 'See how SCREW-A101 is shared across Product X, Product Y, and spares, and how much old stock is truly stranded.',
    tab: 'impact',
    changeId: 'EC-2026-001',
    effectiveDate: '2026-12-08',
  },
  {
    title: '3. Find the right switch date',
    body: 'Switching on 8 Dec leaves 1,100 units missing. Drag the heat-track slider to Tuesday 16 Dec (or click Use this plan) to avoid shortages and cancel PO-7003.',
    tab: 'lab',
    changeId: 'EC-2026-001',
    effectiveDate: '2026-12-08',
  },
  {
    title: '4. Check supplier delivery risk',
    body: 'See the likelihood that FastenerCo delivers on time and inspect backup options if needed.',
    tab: 'suppliers',
    changeId: 'EC-2026-001',
  },
  {
    title: '5. Review and approve',
    body: 'Compare before vs after with the split card, download the decision pack, or switch to EC-2026-002 to see how rule conflicts escalate.',
    tab: 'approval',
    changeId: 'EC-2026-001',
  },
];

export function GuidedTourBanner({
  stepIndex,
  onStepChange,
  onClose,
}: {
  stepIndex: number;
  onStepChange: (nextIndex: number) => void;
  onClose: () => void;
}) {
  const step = TOUR_STEPS[stepIndex];
  if (!step) return null;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  return (
    <div
      role="region"
      aria-label="30-second tour"
      className="border-b border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3 text-[var(--text)] sm:px-6"
    >
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono font-semibold text-[var(--accent-text)]">
              30-second tour · Step {stepIndex + 1}/{TOUR_STEPS.length}
            </span>
            <span className="text-[var(--text-3)]">—</span>
            <span className="font-semibold text-[var(--text)]">{step.title}</span>
          </div>
          <p className="mt-0.5 text-[13px] text-[var(--text-2)] truncate sm:whitespace-normal">
            {step.body}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => onStepChange(stepIndex - 1)}
            className="ct-btn-ghost h-8 px-2.5 text-xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Back</span>
          </button>

          {isLast ? (
            <button
              type="button"
              onClick={onClose}
              className="ct-btn-primary !h-8 !px-3 text-xs"
            >
              Finish tour
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onStepChange(stepIndex + 1)}
              className="ct-btn-primary !h-8 !px-3 text-xs"
            >
              <span>Next</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close tour"
            className="rounded p-1 text-[var(--text-2)] hover:bg-[var(--neutral-tint)] hover:text-[var(--text)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </div>
  );
}
