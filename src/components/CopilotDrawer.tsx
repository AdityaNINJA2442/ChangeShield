import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Send, Sliders, Sparkles, Trash2, X } from 'lucide-react';
import type { AiAuditCallback, AiError, GeminiStatusInfo } from '../ai/client';
import {
  runCopilotTurn,
  type CopilotHistoryItem,
  type CopilotTurnContext,
} from '../ai/copilot';
import { AiBadge, AiNotice, AiThinkingDots } from './ui';
import type {
  EngineeringChange,
  Recommendation,
  ScenarioConfig,
  ScenarioResult,
  WhatIfOverrides,
  WorkspaceDataset,
} from '../types';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  badge?: 'AI + engine' | 'AI + saved' | 'Engine';
  toolsUsed?: string[];
  whatIfPreview?: WhatIfOverrides;
  suggestionChips?: string[];
}

const STARTER_PROMPTS = [
  'What happens if we stay on the original 8 Dec date?',
  'Which purchase orders can be cancelled free of charge?',
  'Explain rule R-INV-01 and R-REUSE-01 on this change',
  'What if Supplier B slips 10 days?',
];

export function CopilotDrawer({
  open,
  onClose,
  dataset,
  change,
  activeConfig,
  activeResult,
  recommendation,
  aiStatus,
  onApplyWhatIfFromCopilot,
  onOpenSettings,
  onAudit,
}: {
  open: boolean;
  onClose: () => void;
  dataset: WorkspaceDataset;
  change: EngineeringChange;
  activeConfig: ScenarioConfig;
  activeResult: ScenarioResult;
  recommendation: Recommendation;
  aiStatus: GeminiStatusInfo;
  onApplyWhatIfFromCopilot: (overrides: WhatIfOverrides) => void;
  onOpenSettings?: () => void;
  onAudit: AiAuditCallback;
}) {
  const buildWelcomeMessage = (ch: EngineeringChange): ChatMessage => ({
    id: `welcome-${ch.id}`,
    role: 'assistant',
    text: `Ready to help with ${ch.id} (${ch.oldPartId} → ${ch.newPartId}). Ask about the original date, open purchase orders, calculation rules, or supplier delays.`,
    badge: 'Engine',
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => [buildWelcomeMessage(change)]);
  const [turnContext, setTurnContext] = useState<CopilotTurnContext>({});
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [lastAiError, setLastAiError] = useState<AiError | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, open]);

  useEffect(() => {
    setTurnContext({});
  }, [change.id]);

  const activeBannerError = lastAiError ?? (!aiStatus.available ? aiStatus.aiError ?? null : null);
  const showBanner = !bannerDismissed && Boolean(activeBannerError);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading || inFlightRef.current) return;
    inFlightRef.current = true;

    const historySnapshot: CopilotHistoryItem[] = messages
      .filter((m) => !m.id.startsWith('welcome-'))
      .map((m) => ({ role: m.role, text: m.text }));

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await runCopilotTurn({
        userMessage: trimmed,
        history: historySnapshot,
        turnContext,
        dataset,
        change,
        activeConfig,
        activeResult,
        recommendation,
        onAudit,
      });

      setTurnContext(res.nextContext);

      if (res.aiError) {
        setLastAiError(res.aiError);
        setBannerDismissed(false);
      } else if (res.badge === 'AI + engine') {
        setLastAiError(null);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          badge: res.badge,
          toolsUsed: res.toolsUsed,
          whatIfPreview: res.whatIfPreview,
          suggestionChips: res.suggestionChips,
        },
      ]);
    } finally {
      setLoading(false);
      inFlightRef.current = false;
    }
  };

  const handleClearChat = () => {
    if (loading) return;
    setMessages([buildWelcomeMessage(change)]);
    setTurnContext({});
    setLastAiError(null);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex justify-end bg-[var(--backdrop)] backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.aside
            aria-label="Ask ChangeShield"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-2xl min-w-0"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-raised)] px-5 py-4 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-tint)] text-[var(--accent-text)] shrink-0">
                  <Sparkles className="h-4 w-4" strokeWidth={1.75} />
                </span>
                <div className="min-w-0">
                  <h2 className="font-display text-base font-bold text-[var(--text)] truncate">
                    Ask ChangeShield
                  </h2>
                  <p className="font-mono text-[11px] text-[var(--text-2)] truncate">
                    {change.id} · {change.oldPartId} → {change.newPartId}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleClearChat}
                  disabled={loading}
                  className="ct-btn-ghost px-2.5 py-1 text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Ask ChangeShield"
                  className="rounded-lg p-1.5 text-[var(--text-2)] hover:bg-[var(--neutral-tint)] hover:text-[var(--text)] transition-colors"
                >
                  <X className="h-[18px] w-[18px]" strokeWidth={1.5} />
                </button>
              </div>
            </div>

            {/* Dismissible Top Diagnostics Banner using normalized AiNotice */}
            {showBanner && activeBannerError && (
              <div className="relative border-b border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2.5">
                <AiNotice
                  error={activeBannerError}
                  onOpenSettings={onOpenSettings}
                  className="pr-7"
                />
                <button
                  type="button"
                  onClick={() => setBannerDismissed(true)}
                  aria-label="Dismiss status banner"
                  className="absolute right-6 top-4 text-[var(--text-2)] hover:text-[var(--text)]"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            )}

            {/* Message List */}
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 min-w-0">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-[12px] border p-3.5 text-[13px] leading-relaxed min-w-0 max-w-full ${
                    m.role === 'user'
                      ? 'ml-8 border-[var(--accent)] bg-[var(--accent-tint)] text-[var(--text)]'
                      : 'mr-2 border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text)]'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--text-2)]">
                    <span className="font-medium">{m.role === 'user' ? 'You' : 'ChangeShield'}</span>
                    {m.role === 'assistant' && m.badge === 'AI + engine' && (
                      <AiBadge label="AI-assisted" />
                    )}
                    {m.role === 'assistant' && m.badge === 'AI + saved' && (
                      <AiBadge label="AI-assisted (saved)" />
                    )}
                    {m.role === 'assistant' && m.badge === 'Engine' && (
                      <span className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-2)]">
                        Calculated
                      </span>
                    )}
                  </div>

                  <p className="ct-wrap-text whitespace-pre-wrap text-[var(--text)]">{m.text}</p>

                  {m.whatIfPreview && (
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
                      <span className="text-xs text-[var(--text-2)]">Previewed in chat</span>
                      <button
                        type="button"
                        onClick={() => onApplyWhatIfFromCopilot(m.whatIfPreview!)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors shrink-0"
                      >
                        <Sliders className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Apply to Plan</span>
                      </button>
                    </div>
                  )}

                  {m.suggestionChips && m.suggestionChips.length > 0 && (
                    <div className="mt-3 flex flex-col gap-1.5 border-t border-[var(--border)] pt-2.5">
                      {m.suggestionChips.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          disabled={loading}
                          onClick={() => void sendMessage(chip)}
                          className="ct-wrap-text rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-left text-xs font-medium text-[var(--accent-text)] hover:border-[var(--accent)] disabled:opacity-40 transition-colors"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}

                  {m.toolsUsed && m.toolsUsed.length > 0 && (
                    <div className="ct-wrap-text mt-2.5 border-t border-[var(--border)] pt-1.5 font-mono text-[11px] text-[var(--text-3)]">
                      Checks run: {m.toolsUsed.join(', ')}
                    </div>
                  )}
                </div>
              ))}

              {loading && (
                <div className="mr-4 inline-flex items-center rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3">
                  <AiThinkingDots label="Checking numbers against the calculation engine" />
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Starter Chips & Input */}
            <div className="border-t border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3.5">
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {STARTER_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendMessage(q)}
                    disabled={loading}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-left text-[11px] text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)] disabled:opacity-40 transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage(input);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={loading}
                  placeholder="Ask about dates, purchase orders, rules, or delays..."
                  className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] placeholder-[var(--text-3)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label="Send message"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors shrink-0"
                >
                  <Send className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </form>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
