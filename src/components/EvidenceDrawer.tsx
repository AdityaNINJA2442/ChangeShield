import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import type { RuleTrigger } from '../types';

export interface EvidenceItem {
  title: string;
  plainExplanation: string;
  rules: RuleTrigger[];
  formula?: string;
}

export function EvidenceDrawer({
  open,
  evidence,
  onClose,
}: {
  open: boolean;
  evidence: EvidenceItem | null;
  onClose: () => void;
}) {
  return (
    <AnimatePresence>
      {open && evidence && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex justify-end bg-[var(--backdrop)] backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Plan evidence and calculation"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-raised)] px-6 py-4 text-[var(--text)]">
              <div>
                <p className="text-xs font-medium text-[var(--accent-text)]">
                  Calculation &amp; rules
                </p>
                <h2 className="font-display text-lg font-bold text-[var(--text)]">
                  {evidence.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close evidence drawer"
                className="rounded-lg p-1.5 text-[var(--text-2)] hover:bg-[var(--neutral-tint)] hover:text-[var(--text)] transition-colors"
              >
                <X className="h-[18px] w-[18px]" strokeWidth={1.5} />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-sm">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">
                  Plain-English explanation
                </h3>
                <p className="mt-1.5 leading-relaxed text-[var(--text)]">
                  {evidence.plainExplanation}
                </p>
              </div>

              {evidence.formula && (
                <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
                  <div className="text-xs font-medium text-[var(--text-2)]">Formula used</div>
                  <p className="mt-1 font-mono text-xs leading-relaxed text-[var(--text)]">
                    {evidence.formula}
                  </p>
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">
                  Rules checked
                </h3>
                {evidence.rules.length === 0 ? (
                  <p className="mt-2 text-xs text-[var(--text-2)]">
                    No blocking rules fired for this item.
                  </p>
                ) : (
                  <div className="mt-2.5 space-y-2.5">
                    {evidence.rules.map((r) => (
                      <div
                        key={r.ruleId}
                        className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[var(--text)]">
                            {r.name}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text-3)]">
                            {r.ruleId}
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-xs text-[var(--text-2)]">
                          {r.inputsSummary}
                        </p>
                        <p className="mt-1.5 text-xs text-[var(--text-3)]">
                          Condition: {r.condition}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
