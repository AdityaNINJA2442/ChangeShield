import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, RefreshCw, Settings, ShieldCheck, X } from 'lucide-react';
import {
  AI_MODELS,
  clearAiCooldown,
  getAiCooldownUntil,
  getAiSettings,
  testGeminiConnection,
  updateAiSettings,
  type GeminiStatusInfo,
  type GeminiTestResult,
} from '../ai/client';
import { formatTimeClock } from '../lib/format';
import { AiNotice } from './ui';

export function SettingsModal({
  open,
  onClose,
  aiStatus,
  onStatusRefreshed,
}: {
  open: boolean;
  onClose: () => void;
  aiStatus: GeminiStatusInfo;
  onStatusRefreshed: (next: GeminiStatusInfo) => void;
}) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<GeminiTestResult | null>(null);
  const [selectedModel, setSelectedModel] = useState(() => getAiSettings().selectedModel);
  const [demoSafeMode, setDemoSafeMode] = useState(() => getAiSettings().demoSafeMode);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(() => getAiCooldownUntil());

  useEffect(() => {
    if (open) {
      const s = getAiSettings();
      setSelectedModel(s.selectedModel);
      setDemoSafeMode(s.demoSafeMode);
      setCooldownUntil(getAiCooldownUntil());
    }
  }, [open]);

  const handleModelChange = (nextModel: string) => {
    setSelectedModel(nextModel);
    const trimmed = nextModel.trim();
    if (trimmed) {
      updateAiSettings({ selectedModel: trimmed });
      onStatusRefreshed({ ...aiStatus, model: trimmed });
    }
  };

  const handleToggleDemoSafe = (nextVal: boolean) => {
    setDemoSafeMode(nextVal);
    updateAiSettings({ demoSafeMode: nextVal });
  };

  const handleClearCooldown = () => {
    clearAiCooldown();
    setCooldownUntil(null);
    onStatusRefreshed({
      ...aiStatus,
      available: aiStatus.keyPresent,
      aiError: aiStatus.keyPresent ? undefined : aiStatus.aiError,
    });
  };

  const handleTest = async () => {
    if (testing) return;
    setTesting(true);
    const modelToTest = selectedModel.trim() || AI_MODELS[0];
    updateAiSettings({ selectedModel: modelToTest });
    const res = await testGeminiConnection(modelToTest);
    setTestResult(res);
    setCooldownUntil(getAiCooldownUntil());
    onStatusRefreshed({
      available: res.ok,
      keyPresent: res.aiError?.kind !== 'auth' ? aiStatus.keyPresent || res.ok : false,
      model: res.model,
      aiError: res.ok ? undefined : res.aiError,
    });
    setTesting(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="ChangeShield Settings"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop)] p-4 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-raised)] px-6 py-4 text-[var(--text)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <Settings className="h-[18px] w-[18px] text-[var(--accent-text)] shrink-0" strokeWidth={1.75} />
                <h2 className="font-display text-lg font-bold text-[var(--text)] truncate">
                  Settings &amp; AI connection
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Settings"
                className="rounded-lg p-1.5 text-[var(--text-2)] hover:bg-[var(--neutral-tint)] hover:text-[var(--text)]"
              >
                <X className="h-[18px] w-[18px]" strokeWidth={1.5} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-5 p-6 text-sm">
              {/* Status Summary */}
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] p-4 space-y-2.5 text-[13px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-2)]">Server API key</span>
                  <span
                    className="font-mono font-semibold"
                    style={{
                      color: aiStatus.keyPresent ? 'var(--success-text)' : 'var(--caution-text)',
                    }}
                  >
                    {aiStatus.keyPresent ? 'Detected on server' : 'Not configured'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-2)]">Built-in math engine</span>
                  <span className="text-[var(--text)] font-medium">
                    Always active (zero API needed)
                  </span>
                </div>
                {cooldownUntil && (
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2">
                    <span className="text-[var(--text-2)]">
                      Resting until {formatTimeClock(cooldownUntil)}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearCooldown}
                      className="text-xs font-semibold text-[var(--caution-text)] hover:underline"
                    >
                      Resume now
                    </button>
                  </div>
                )}
              </div>

              {/* Model Selection */}
              <div className="space-y-2">
                <label
                  htmlFor="cs-ai-model-input"
                  className="block text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]"
                >
                  Gemini model (with automatic fallback)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {AI_MODELS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleModelChange(m)}
                      className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition-colors ${
                        selectedModel === m
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                          : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-2)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <input
                  id="cs-ai-model-input"
                  type="text"
                  value={selectedModel}
                  onChange={(e) => handleModelChange(e.target.value)}
                  placeholder={AI_MODELS[0]}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 font-mono text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                />
                <p className="text-[11px] text-[var(--text-3)]">
                  If the primary model hits a limit or is unavailable, ChangeShield automatically tries{' '}
                  <span className="font-mono">{AI_MODELS[1]}</span>.
                </p>
              </div>

              {/* Demo-Safe Mode Toggle */}
              <label className="flex items-start justify-between gap-4 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] p-4 cursor-pointer">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text)]">
                    <ShieldCheck className="h-4 w-4 text-[var(--accent-text)] shrink-0" strokeWidth={1.75} />
                    <span>Demo-safe mode</span>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--text-2)]">
                    Serves pre-verified saved AI answers whenever live Gemini is resting or offline, labeled &ldquo;AI-assisted (saved)&rdquo;.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={demoSafeMode}
                  onChange={(e) => handleToggleDemoSafe(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent)] shrink-0"
                />
              </label>

              {/* Test Connection */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="flex-1 text-[13px] leading-relaxed text-[var(--text-2)] min-w-[180px]">
                  Verify server key, selected model, and response latency.
                </p>
                <button
                  type="button"
                  onClick={() => void handleTest()}
                  disabled={testing}
                  className="ct-btn-primary"
                >
                  <RefreshCw className={`h-4 w-4 ${testing ? 'animate-spin' : ''}`} strokeWidth={1.75} />
                  <span>{testing ? 'Testing...' : 'Test Gemini connection'}</span>
                </button>
              </div>

              {testResult && testResult.ok && (
                <div
                  className="rounded-[10px] border border-[var(--success)] p-4 text-[13px]"
                  style={{
                    backgroundColor: 'var(--success-tint)',
                    color: 'var(--success-text)',
                  }}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                      <span>Connected to Gemini</span>
                    </span>
                    <span className="font-mono text-xs">{testResult.latencyMs} ms</span>
                  </div>
                  <p className="mt-1.5 font-mono text-xs">
                    Model {testResult.model} replied: &ldquo;{testResult.reply}&rdquo;
                  </p>
                </div>
              )}

              {testResult && !testResult.ok && testResult.aiError && (
                <AiNotice error={testResult.aiError} onRetry={() => void handleTest()} />
              )}

              {!testResult && aiStatus.aiError && (
                <AiNotice error={aiStatus.aiError} onRetry={() => void handleTest()} />
              )}
            </div>

            <div className="flex justify-end border-t border-[var(--border)] bg-[var(--surface-raised)] px-6 py-3.5">
              <button type="button" onClick={onClose} className="ct-btn-secondary !h-9 text-xs">
                Close
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
