import React from 'react';
import { motion } from 'motion/react';
import { AnimatedCheckmark } from './ui';
import type { AppRouteTab } from '../types';

const STEPS: Array<{
  num: number;
  label: string;
  tab: AppRouteTab;
  matchTabs: AppRouteTab[];
}> = [
  { num: 1, label: 'Describe', tab: 'intake', matchTabs: ['intake'] },
  { num: 2, label: 'Impact', tab: 'impact', matchTabs: ['impact'] },
  { num: 3, label: 'Plan', tab: 'lab', matchTabs: ['lab', 'suppliers'] },
  { num: 4, label: 'Approve', tab: 'approval', matchTabs: ['approval', 'audit'] },
];

export function StepBar({
  activeTab,
  onNavigate,
}: {
  activeTab: AppRouteTab;
  onNavigate: (tab: AppRouteTab) => void;
}) {
  const activeIdx = STEPS.findIndex((s) => s.matchTabs.includes(activeTab));
  if (activeIdx === -1) return null;

  return (
    <div className="flex h-12 w-full items-center justify-center overflow-hidden border-t border-[var(--nav-border)] px-3 sm:px-6">
      <nav aria-label="Change workflow progress" className="w-full max-w-[760px] min-w-0">
        <ol className="flex w-full items-center justify-between gap-1.5 sm:gap-3">
          {STEPS.map((step, idx) => {
            const isCurrent = idx === activeIdx;
            const isDone = idx < activeIdx;
            return (
              <React.Fragment key={step.num}>
                <li className="flex items-center shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate(step.tab)}
                    aria-current={isCurrent ? 'step' : undefined}
                    className="group inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs transition-colors whitespace-nowrap sm:gap-2 sm:px-2"
                  >
                    <motion.span
                      layout
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className={`inline-flex h-5 w-5 sm:h-6 sm:w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold transition-colors ${
                        isCurrent
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : isDone
                            ? 'border border-[var(--success)] bg-[var(--success-tint)] text-[var(--success-text)]'
                            : 'border border-[var(--border-strong)] text-[var(--hero-text-3)] group-hover:text-[var(--hero-text)]'
                      }`}
                    >
                      {isDone ? (
                        <AnimatedCheckmark size={11} color="var(--success-text)" />
                      ) : (
                        step.num
                      )}
                    </motion.span>
                    <span
                      className={
                        isCurrent
                          ? 'font-semibold text-[var(--accent-text)]'
                          : isDone
                            ? 'font-medium text-[var(--hero-text)]'
                            : 'text-[var(--hero-text-2)] group-hover:text-[var(--hero-text)]'
                      }
                    >
                      {step.label}
                    </span>
                  </button>
                </li>
                {idx < STEPS.length - 1 && (
                  <li aria-hidden="true" className="flex-1 min-w-[8px] flex items-center">
                    <span
                      className={`block h-px w-full transition-colors duration-200 ${
                        isDone ? 'bg-[var(--success)]' : 'bg-[var(--hero-border)]'
                      }`}
                    />
                  </li>
                )}
              </React.Fragment>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
