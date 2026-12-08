import type {
  EngineeringChange,
  Recommendation,
  WorkspaceDataset,
} from '../types';
import {
  getDemoSafeIntakeExtraction,
  getDemoSafeNarrative,
  getDemoSafeSupplierEmail,
} from './demoSafe';
import { buildDeterministicSupplierEmail } from './fallbacks';
import {
  buildFactsPayload,
  buildTemplateNarrative,
  verifyGrounding,
} from './grounding';
import { parseWhatIfLocally, type LocalWhatIfParseResult } from './localWhatIf';

export const AI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
] as const;

export const PRIMARY_AI_MODEL = AI_MODELS[0];

export type GeminiErrorType =
  | 'MISSING_KEY'
  | 'AUTH_ERROR'
  | 'MODEL_NOT_FOUND'
  | 'QUOTA_EXCEEDED'
  | 'TIMEOUT_ERROR'
  | 'NETWORK_ERROR'
  | 'SAFETY_ERROR'
  | 'PARSE_ERROR'
  | 'UPSTREAM_ERROR';

export type AiErrorKind =
  | 'quota'
  | 'auth'
  | 'model'
  | 'network'
  | 'timeout'
  | 'safety'
  | 'parse'
  | 'unknown';

export interface AiError {
  kind: AiErrorKind;
  userMessage: string;
  retryAfterSec?: number;
  technical: string;
  model?: string;
  httpStatus?: number;
}

export interface GeminiStatusInfo {
  available: boolean;
  keyPresent: boolean;
  model: string;
  aiError?: AiError;
}

export interface GeminiTestResult {
  ok: boolean;
  model: string;
  latencyMs: number;
  reply?: string;
  aiError?: AiError;
}

export interface IntakeExtraction {
  title: string;
  oldPartId: string;
  newPartId: string;
  targetProductId: string;
  proposedEffectiveDate: string;
  reason: string;
  mandatory: boolean;
  owner: string;
  shiftMinDays: number;
  shiftMaxDays: number;
  confidence: Record<string, number>;
}

export type WhatIfParseResult = LocalWhatIfParseResult;

export interface AiNarrativeResult {
  text: string;
  mode: 'ai_verified' | 'ai_saved' | 'template';
  groundingPassed: boolean;
  aiError?: AiError;
}

export interface AiAuditCallback {
  (meta: {
    purpose: string;
    success: boolean;
    groundingPassed?: boolean;
    promptSummary: string;
    fallbackUsed: boolean;
    outcome: string;
  }): void;
}

export interface AiClientSettings {
  selectedModel: string;
  demoSafeMode: boolean;
  aiCooldownUntil: number | null;
}

const SETTINGS_KEY = 'changeshield_ai_settings_v1';
const CACHE_KEY = 'changeshield_ai_cache_v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_QUOTA_COOLDOWN_SEC = 3600; // 60 minutes

const memoryCache = new Map<string, { value: unknown; expiresAt: number }>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const settingsListeners = new Set<() => void>();

function safeLocalStorageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key: string, val: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, val);
  } catch {
    // Ignore storage quota errors
  }
}

export function getAiSettings(): AiClientSettings {
  const defaults: AiClientSettings = {
    selectedModel: PRIMARY_AI_MODEL,
    demoSafeMode: true,
    aiCooldownUntil: null,
  };
  const raw = safeLocalStorageGet(SETTINGS_KEY);
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<AiClientSettings>;
    const cooldown =
      typeof parsed.aiCooldownUntil === 'number' && parsed.aiCooldownUntil > Date.now()
        ? parsed.aiCooldownUntil
        : null;
    return {
      selectedModel:
        typeof parsed.selectedModel === 'string' && parsed.selectedModel.trim()
          ? parsed.selectedModel.trim()
          : PRIMARY_AI_MODEL,
      demoSafeMode:
        typeof parsed.demoSafeMode === 'boolean' ? parsed.demoSafeMode : true,
      aiCooldownUntil: cooldown,
    };
  } catch {
    return defaults;
  }
}

export function updateAiSettings(patch: Partial<AiClientSettings>): AiClientSettings {
  const current = getAiSettings();
  const next: AiClientSettings = {
    selectedModel:
      typeof patch.selectedModel === 'string' && patch.selectedModel.trim()
        ? patch.selectedModel.trim()
        : current.selectedModel,
    demoSafeMode:
      typeof patch.demoSafeMode === 'boolean' ? patch.demoSafeMode : current.demoSafeMode,
    aiCooldownUntil:
      patch.aiCooldownUntil !== undefined ? patch.aiCooldownUntil : current.aiCooldownUntil,
  };
  safeLocalStorageSet(SETTINGS_KEY, JSON.stringify(next));
  settingsListeners.forEach((fn) => fn());
  return next;
}

export function subscribeAiSettings(fn: () => void): () => void {
  settingsListeners.add(fn);
  return () => settingsListeners.delete(fn);
}

export function getAiCooldownUntil(): number | null {
  const { aiCooldownUntil } = getAiSettings();
  if (!aiCooldownUntil || aiCooldownUntil <= Date.now()) return null;
  return aiCooldownUntil;
}

export function getAiCooldownRemainingSec(): number {
  const until = getAiCooldownUntil();
  if (!until) return 0;
  return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

export function isAiResting(): boolean {
  return getAiCooldownRemainingSec() > 0;
}

export function clearAiCooldown(): void {
  updateAiSettings({ aiCooldownUntil: null });
}

export function parseRetryDelaySeconds(text: string): number | undefined {
  if (!text) return undefined;
  const jsonMatch = text.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)\s*s?/i);
  if (jsonMatch) {
    const val = Math.ceil(Number(jsonMatch[1]));
    if (Number.isFinite(val) && val > 0) return val;
  }
  const phraseMatch = text.match(
    /(?:retry|try\s+again)\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?)/i
  );
  if (phraseMatch) {
    const val = Math.ceil(Number(phraseMatch[1]));
    if (Number.isFinite(val) && val > 0) return val;
  }
  return undefined;
}

const FRIENDLY_MESSAGES: Record<AiErrorKind, string> = {
  quota:
    'AI is resting for now (daily free limit reached). Everything still works using the built-in engine.',
  auth: "The AI key isn't set up. Add a Gemini key in Settings to turn on AI features.",
  model: 'The selected AI model isn’t available. Switch model in Settings.',
  network: "Couldn't reach the AI service. Try again in a moment.",
  timeout: "Couldn't reach the AI service. Try again in a moment.",
  safety:
    "The AI gave an answer we couldn't use, so we used the built-in engine instead.",
  parse:
    "The AI gave an answer we couldn't use, so we used the built-in engine instead.",
  unknown:
    'AI could not finish that request right now. Everything still works using the built-in engine.',
};

export function normalizeAiError(raw: unknown): AiError {
  if (
    raw &&
    typeof raw === 'object' &&
    'kind' in raw &&
    'userMessage' in raw &&
    'technical' in raw
  ) {
    return raw as AiError;
  }

  let errorType: string | undefined;
  let httpStatus: number | undefined;
  let retryAfterSec: number | undefined;
  let model: string | undefined;
  let technical = 'Unknown error';

  if (raw instanceof Error) {
    technical = `${raw.name}: ${raw.message}`;
    if (raw.name === 'AbortError') {
      errorType = 'TIMEOUT_ERROR';
    } else if (raw instanceof SyntaxError) {
      errorType = 'PARSE_ERROR';
    }
  } else if (typeof raw === 'string') {
    technical = raw;
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    errorType = typeof obj.errorType === 'string' ? obj.errorType : undefined;
    httpStatus = typeof obj.httpStatus === 'number' ? obj.httpStatus : undefined;
    retryAfterSec = typeof obj.retryAfterSec === 'number' ? obj.retryAfterSec : undefined;
    model = typeof obj.model === 'string' ? obj.model : undefined;
    if (typeof obj.error === 'string' && obj.error.trim()) {
      technical = obj.error;
    } else if (typeof obj.message === 'string' && obj.message.trim()) {
      technical = obj.message;
    } else {
      try {
        technical = JSON.stringify(raw);
      } catch {
        technical = String(raw);
      }
    }
  }

  const lower = technical.toLowerCase();
  if (!retryAfterSec) {
    retryAfterSec = parseRetryDelaySeconds(technical);
  }
  if (!httpStatus) {
    const statusMatch = technical.match(/\b(400|401|403|404|408|429|500|502|503|504)\b/);
    if (statusMatch) httpStatus = Number(statusMatch[1]);
  }

  let kind: AiErrorKind = 'unknown';

  if (
    errorType === 'QUOTA_EXCEEDED' ||
    httpStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    kind = 'quota';
  } else if (
    errorType === 'MISSING_KEY' ||
    errorType === 'AUTH_ERROR' ||
    httpStatus === 401 ||
    httpStatus === 403 ||
    lower.includes('api key') ||
    lower.includes('api_key') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthorized')
  ) {
    kind = 'auth';
  } else if (
    errorType === 'MODEL_NOT_FOUND' ||
    httpStatus === 404 ||
    lower.includes('not_found') ||
    lower.includes('not found') ||
    lower.includes('is not supported for generatecontent')
  ) {
    kind = 'model';
  } else if (
    errorType === 'TIMEOUT_ERROR' ||
    httpStatus === 408 ||
    httpStatus === 504 ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('abort')
  ) {
    kind = 'timeout';
  } else if (
    errorType === 'NETWORK_ERROR' ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused')
  ) {
    kind = 'network';
  } else if (
    errorType === 'SAFETY_ERROR' ||
    lower.includes('safety') ||
    lower.includes('blocked by safety') ||
    lower.includes('recitation')
  ) {
    kind = 'safety';
  } else if (
    errorType === 'PARSE_ERROR' ||
    lower.includes('syntaxerror') ||
    lower.includes('invalid json') ||
    lower.includes('unexpected token') ||
    lower.includes('malformed')
  ) {
    kind = 'parse';
  }

  return {
    kind,
    userMessage: FRIENDLY_MESSAGES[kind],
    retryAfterSec,
    technical,
    model,
    httpStatus,
  };
}

function hashString(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function buildAiCacheKey(purpose: string, input: unknown, facts?: unknown): string {
  const model = getAiSettings().selectedModel;
  const serialized = JSON.stringify({ purpose, model, input, facts: facts ?? null });
  return `${purpose}:${hashString(serialized)}`;
}

function readPersistentCache(): Record<string, { value: unknown; expiresAt: number }> {
  const raw = safeLocalStorageGet(CACHE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, { value: unknown; expiresAt: number }>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getCachedAiValue<T>(key: string): T | null {
  const now = Date.now();
  const mem = memoryCache.get(key);
  if (mem) {
    if (mem.expiresAt > now) return mem.value as T;
    memoryCache.delete(key);
  }

  const persisted = readPersistentCache();
  const hit = persisted[key];
  if (hit && hit.expiresAt > now) {
    memoryCache.set(key, hit);
    return hit.value as T;
  }
  return null;
}

export function setCachedAiValue<T>(key: string, value: T): void {
  const entry = { value, expiresAt: Date.now() + CACHE_TTL_MS };
  memoryCache.set(key, entry);

  const persisted = readPersistentCache();
  const now = Date.now();
  const pruned: Record<string, { value: unknown; expiresAt: number }> = {};
  const entries = Object.entries(persisted)
    .filter(([, v]) => v && v.expiresAt > now)
    .slice(-40);
  for (const [k, v] of entries) {
    pruned[k] = v;
  }
  pruned[key] = entry;
  safeLocalStorageSet(CACHE_KEY, JSON.stringify(pruned));
}

export function clearAiCache(): void {
  memoryCache.clear();
  safeLocalStorageSet(CACHE_KEY, '{}');
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function rawFetchJson<T>(
  url: string,
  body?: unknown,
  timeoutMs = 18000
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    try {
      const parsed = JSON.parse(text) as T;
      if (!res.ok && parsed && typeof parsed === 'object' && !('ok' in parsed)) {
        throw new Error(`HTTP ${res.status}: ${text}`);
      }
      return parsed;
    } catch (parseErr) {
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
      }
      throw parseErr;
    }
  } finally {
    clearTimeout(timer);
  }
}

interface ServerAiBaseResponse {
  ok: boolean;
  model?: string;
  errorType?: GeminiErrorType;
  httpStatus?: number;
  retryAfterSec?: number;
  error?: string;
}

/**
 * Central AI call wrapper:
 * - Enforces global quota cooldown (`aiCooldownUntil`)
 * - Deduplicates concurrent identical calls
 * - Retries ONCE on `network` / `timeout` only (NEVER retries `quota`)
 * - Automatically tries fallback model in `AI_MODELS` on `model` or `quota` errors
 * - Normalizes every failure into `AiError` (never throws raw errors)
 */
export async function callAiEndpoint<T extends ServerAiBaseResponse>(
  url: string,
  body: Record<string, unknown>,
  options: {
    bypassCooldown?: boolean;
    dedupeKey?: string;
    timeoutMs?: number;
  } = {}
): Promise<{ ok: true; data: T } | { ok: false; error: AiError }> {
  const settings = getAiSettings();

  if (!options.bypassCooldown && isAiResting()) {
    const remainingSec = getAiCooldownRemainingSec();
    return {
      ok: false,
      error: normalizeAiError({
        errorType: 'QUOTA_EXCEEDED',
        httpStatus: 429,
        retryAfterSec: remainingSec,
        model: settings.selectedModel,
        error: `AI cooldown active (${remainingSec}s remaining) from an earlier quota limit.`,
      }),
    };
  }

  const dedupeKey =
    options.dedupeKey ?? `${url}:${hashString(JSON.stringify({ body, model: settings.selectedModel }))}`;

  const existing = inFlightRequests.get(dedupeKey);
  if (existing) {
    return existing as Promise<{ ok: true; data: T } | { ok: false; error: AiError }>;
  }

  const run = async (): Promise<{ ok: true; data: T } | { ok: false; error: AiError }> => {
    const modelOrder = Array.from(new Set([settings.selectedModel, ...AI_MODELS]));
    let lastError: AiError | null = null;

    for (let mIdx = 0; mIdx < modelOrder.length; mIdx++) {
      const model = modelOrder[mIdx];
      let attemptError: AiError | null = null;

      // Up to 2 attempts for network/timeout ONLY (1 initial + 1 backoff retry)
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const payload = { ...body, model };
          const res = await rawFetchJson<T>(url, payload, options.timeoutMs ?? 18000);
          if (res && res.ok) {
            if (options.bypassCooldown) clearAiCooldown();
            return { ok: true, data: res };
          }
          attemptError = normalizeAiError({ ...(res as object), model });
          // Only retry network or timeout once; never retry quota/auth/model/safety/parse
          if (
            attempt === 0 &&
            (attemptError.kind === 'network' || attemptError.kind === 'timeout')
          ) {
            await delayMs(600);
            continue;
          }
          break;
        } catch (err) {
          attemptError = normalizeAiError(err);
          attemptError.model = model;
          if (
            attempt === 0 &&
            (attemptError.kind === 'network' || attemptError.kind === 'timeout')
          ) {
            await delayMs(600);
            continue;
          }
          break;
        }
      }

      lastError = attemptError;
      if (!lastError) break;

      // Try fallback model ONLY if primary failed with 'model' or 'quota'
      const canFallbackModel =
        mIdx < modelOrder.length - 1 &&
        (lastError.kind === 'model' || lastError.kind === 'quota');
      if (!canFallbackModel) {
        break;
      }
    }

    const finalErr =
      lastError ?? normalizeAiError('Unexpected AI client state without error');

    if (finalErr.kind === 'quota') {
      const waitSec =
        finalErr.retryAfterSec && finalErr.retryAfterSec > 0
          ? finalErr.retryAfterSec
          : DEFAULT_QUOTA_COOLDOWN_SEC;
      updateAiSettings({ aiCooldownUntil: Date.now() + waitSec * 1000 });
    }

    return { ok: false, error: finalErr };
  };

  const promise = run().finally(() => {
    inFlightRequests.delete(dedupeKey);
  });
  inFlightRequests.set(dedupeKey, promise);
  return promise;
}

export async function checkAiStatus(): Promise<GeminiStatusInfo> {
  const settings = getAiSettings();
  try {
    const info = await rawFetchJson<{
      available: boolean;
      keyPresent: boolean;
      model: string;
      errorType?: GeminiErrorType;
      error?: string;
    }>('/api/ai/status');

    const resting = isAiResting();
    const aiError = !info.keyPresent
      ? normalizeAiError({
          errorType: 'MISSING_KEY',
          error: info.error ?? 'GEMINI_API_KEY is missing on server.',
          model: settings.selectedModel,
        })
      : resting
        ? normalizeAiError({
            errorType: 'QUOTA_EXCEEDED',
            httpStatus: 429,
            retryAfterSec: getAiCooldownRemainingSec(),
            model: settings.selectedModel,
            error: 'Global quota cooldown active.',
          })
        : undefined;

    return {
      available: info.available && !resting,
      keyPresent: info.keyPresent,
      model: settings.selectedModel || info.model || PRIMARY_AI_MODEL,
      aiError,
    };
  } catch (err) {
    const aiError = normalizeAiError(err);
    return {
      available: false,
      keyPresent: false,
      model: settings.selectedModel,
      aiError,
    };
  }
}

export async function testGeminiConnection(overrideModel?: string): Promise<GeminiTestResult> {
  const modelToUse = overrideModel?.trim() || getAiSettings().selectedModel;
  const started = Date.now();
  try {
    const res = await rawFetchJson<{
      ok: boolean;
      model: string;
      latencyMs: number;
      reply?: string;
      errorType?: GeminiErrorType;
      httpStatus?: number;
      retryAfterSec?: number;
      error?: string;
    }>('/api/ai/test', { model: modelToUse });

    if (res.ok) {
      clearAiCooldown();
      return {
        ok: true,
        model: res.model || modelToUse,
        latencyMs: res.latencyMs,
        reply: res.reply,
      };
    }

    const aiError = normalizeAiError(res);
    if (aiError.kind === 'quota') {
      const waitSec =
        aiError.retryAfterSec && aiError.retryAfterSec > 0
          ? aiError.retryAfterSec
          : DEFAULT_QUOTA_COOLDOWN_SEC;
      updateAiSettings({ aiCooldownUntil: Date.now() + waitSec * 1000 });
    }
    return {
      ok: false,
      model: res.model || modelToUse,
      latencyMs: res.latencyMs ?? Date.now() - started,
      aiError,
    };
  } catch (err) {
    return {
      ok: false,
      model: modelToUse,
      latencyMs: Date.now() - started,
      aiError: normalizeAiError(err),
    };
  }
}

export async function runAiIntake(
  noticeText: string,
  knownParts: string[],
  knownProducts: string[],
  onAudit: AiAuditCallback
): Promise<
  | { ok: true; data: IntakeExtraction; isSaved?: boolean }
  | { ok: false; error: AiError }
> {
  const settings = getAiSettings();
  const cacheKey = buildAiCacheKey('intake', noticeText.trim(), { knownParts, knownProducts });
  const cached = getCachedAiValue<IntakeExtraction>(cacheKey);
  if (cached) {
    onAudit({
      purpose: 'AI Intake Extraction',
      success: true,
      promptSummary: `Cached ECN parse (${noticeText.slice(0, 50).replace(/\s+/g, ' ')}...)`,
      fallbackUsed: false,
      outcome: `Loaded cached extraction ${cached.oldPartId} -> ${cached.newPartId}`,
    });
    return { ok: true, data: cached, isSaved: true };
  }

  const res = await callAiEndpoint<ServerAiBaseResponse & { data?: IntakeExtraction }>(
    '/api/ai/intake',
    { noticeText, knownParts, knownProducts },
    { dedupeKey: cacheKey }
  );

  if (res.ok && res.data.data) {
    const extracted = res.data.data;
    setCachedAiValue(cacheKey, extracted);
    onAudit({
      purpose: 'AI Intake Extraction',
      success: true,
      promptSummary: `Parsed ECN text (${noticeText.slice(0, 60).replace(/\s+/g, ' ')}...)`,
      fallbackUsed: false,
      outcome: `Extracted ${extracted.oldPartId} -> ${extracted.newPartId} for ${extracted.targetProductId}`,
    });
    return { ok: true, data: extracted };
  }

  // Demo-Safe saved extraction when AI is resting / unavailable
  if (settings.demoSafeMode) {
    const saved = getDemoSafeIntakeExtraction(noticeText, knownParts, knownProducts);
    if (saved) {
      onAudit({
        purpose: 'AI Intake Extraction (Saved)',
        success: true,
        promptSummary: 'Demo-safe saved ECN extraction',
        fallbackUsed: true,
        outcome: `Served saved extraction ${saved.oldPartId} -> ${saved.newPartId}`,
      });
      return { ok: true, data: saved, isSaved: true };
    }
  }

  const aiError = res.ok
    ? normalizeAiError({ errorType: 'PARSE_ERROR', error: 'Missing extraction payload' })
    : res.error;

  onAudit({
    purpose: 'AI Intake Extraction',
    success: false,
    promptSummary: 'ECN text intake parse',
    fallbackUsed: true,
    outcome: `${aiError.kind.toUpperCase()}: ${aiError.userMessage}`,
  });

  return { ok: false, error: aiError };
}

export async function runAiWhatIf(
  query: string,
  dataset: WorkspaceDataset,
  onAudit: AiAuditCallback
): Promise<
  | { ok: true; data: WhatIfParseResult; source: 'local' | 'ai' | 'saved' }
  | { ok: false; error: AiError }
> {
  // 1. Deterministic-first local parser — zero API calls!
  const local = parseWhatIfLocally(query, dataset);
  if (local) {
    onAudit({
      purpose: 'What-If Stress Test (Engine Parser)',
      success: true,
      promptSummary: `Query: "${query}"`,
      fallbackUsed: false,
      outcome: local.summary,
    });
    return { ok: true, data: local, source: 'local' };
  }

  // 2. Check 24h cache
  const cacheKey = buildAiCacheKey('whatif', query.trim().toLowerCase(), {
    suppliers: dataset.suppliers.map((s) => s.id),
    poIds: dataset.purchaseOrders.map((p) => p.id),
  });
  const cached = getCachedAiValue<WhatIfParseResult>(cacheKey);
  if (cached) {
    onAudit({
      purpose: 'Natural-Language What-If (Cached)',
      success: true,
      promptSummary: `Query: "${query}"`,
      fallbackUsed: false,
      outcome: cached.mapped ? cached.summary : cached.clarificationMessage,
    });
    return { ok: true, data: cached, source: 'saved' };
  }

  // 3. Call Gemini only when local parser couldn't map it
  const res = await callAiEndpoint<ServerAiBaseResponse & { data?: WhatIfParseResult }>(
    '/api/ai/whatif',
    {
      query,
      suppliers: dataset.suppliers.map((s) => ({ id: s.id, name: s.name })),
      poIds: dataset.purchaseOrders.map((p) => p.id),
    },
    { dedupeKey: cacheKey }
  );

  if (res.ok && res.data.data) {
    setCachedAiValue(cacheKey, res.data.data);
    onAudit({
      purpose: 'Natural-Language What-If',
      success: true,
      promptSummary: `Query: "${query}"`,
      fallbackUsed: false,
      outcome: res.data.data.mapped
        ? res.data.data.summary
        : `Clarification needed: ${res.data.data.clarificationMessage}`,
    });
    return { ok: true, data: res.data.data, source: 'ai' };
  }

  const aiError = res.ok
    ? normalizeAiError({ errorType: 'PARSE_ERROR', error: 'Missing what-if payload' })
    : res.error;

  onAudit({
    purpose: 'Natural-Language What-If',
    success: false,
    promptSummary: `Query: "${query}"`,
    fallbackUsed: true,
    outcome: `${aiError.kind.toUpperCase()}: ${aiError.userMessage}`,
  });

  return { ok: false, error: aiError };
}

export async function generateGroundedNarrative(
  change: EngineeringChange,
  rec: Recommendation,
  onAudit: AiAuditCallback
): Promise<AiNarrativeResult> {
  const settings = getAiSettings();
  const facts = buildFactsPayload(change, rec);
  const templateText = buildTemplateNarrative(change, rec);
  const cacheKey = buildAiCacheKey('explain', change.id, facts);

  const cached = getCachedAiValue<string>(cacheKey);
  if (cached) {
    onAudit({
      purpose: 'Grounded Recommendation Narrative (Saved)',
      success: true,
      groundingPassed: true,
      promptSummary: `Cached facts for ${change.id}`,
      fallbackUsed: false,
      outcome: 'Served cached grounded narrative',
    });
    return { text: cached, mode: 'ai_saved', groundingPassed: true };
  }

  const attempt1 = await callAiEndpoint<ServerAiBaseResponse & { text?: string }>(
    '/api/ai/explain',
    { facts },
    { dedupeKey: `${cacheKey}:1` }
  );

  if (!attempt1.ok || !attempt1.data.text) {
    if (settings.demoSafeMode) {
      const saved = getDemoSafeNarrative(change, rec);
      if (saved) {
        onAudit({
          purpose: 'Grounded Recommendation Narrative (Saved)',
          success: true,
          groundingPassed: true,
          promptSummary: `Demo-safe saved narrative for ${change.id}`,
          fallbackUsed: true,
          outcome: 'Served verified demo-safe narrative',
        });
        return {
          text: saved,
          mode: 'ai_saved',
          groundingPassed: true,
          aiError: attempt1.ok ? undefined : attempt1.error,
        };
      }
    }

    const aiError = attempt1.ok
      ? normalizeAiError({ errorType: 'PARSE_ERROR', error: 'Empty narrative response' })
      : attempt1.error;

    onAudit({
      purpose: 'Grounded Recommendation Narrative',
      success: false,
      groundingPassed: false,
      promptSummary: `Facts for ${change.id}`,
      fallbackUsed: true,
      outcome: `${aiError.kind.toUpperCase()}: Template mode fallback`,
    });

    return {
      text: templateText,
      mode: 'template',
      groundingPassed: false,
      aiError,
    };
  }

  const check1 = verifyGrounding(attempt1.data.text, facts);
  if (check1.passed) {
    setCachedAiValue(cacheKey, attempt1.data.text);
    onAudit({
      purpose: 'Grounded Recommendation Narrative',
      success: true,
      groundingPassed: true,
      promptSummary: `Facts for ${change.id}`,
      fallbackUsed: false,
      outcome: 'Grounding verified on attempt 1',
    });
    return { text: attempt1.data.text, mode: 'ai_verified', groundingPassed: true };
  }

  const attempt2 = await callAiEndpoint<ServerAiBaseResponse & { text?: string }>(
    '/api/ai/explain',
    {
      facts,
      retryFeedback: `Ungrounded tokens found: ${check1.ungroundedTokens.join(', ')}`,
    },
    { dedupeKey: `${cacheKey}:2` }
  );

  if (attempt2.ok && attempt2.data.text) {
    const check2 = verifyGrounding(attempt2.data.text, facts);
    if (check2.passed) {
      setCachedAiValue(cacheKey, attempt2.data.text);
      onAudit({
        purpose: 'Grounded Recommendation Narrative',
        success: true,
        groundingPassed: true,
        promptSummary: `Facts for ${change.id} (retry)`,
        fallbackUsed: false,
        outcome: 'Grounding verified on retry',
      });
      return { text: attempt2.data.text, mode: 'ai_verified', groundingPassed: true };
    }
  }

  onAudit({
    purpose: 'Grounded Recommendation Narrative',
    success: false,
    groundingPassed: false,
    promptSummary: `Facts for ${change.id}`,
    fallbackUsed: true,
    outcome: `Grounding check failed (${check1.ungroundedTokens.join(', ')}); switched to Template mode.`,
  });

  return {
    text: templateText,
    mode: 'template',
    groundingPassed: false,
    aiError: normalizeAiError({
      errorType: 'PARSE_ERROR',
      error: `Grounding rejected unverified tokens: ${check1.ungroundedTokens.join(', ')}`,
    }),
  };
}

export async function generateSupplierEmailDraft(
  dataset: WorkspaceDataset,
  change: EngineeringChange,
  rec: Recommendation,
  onAudit: AiAuditCallback
): Promise<{
  text: string;
  isAi: boolean;
  isSaved?: boolean;
  aiError?: AiError;
}> {
  const settings = getAiSettings();
  const facts = buildFactsPayload(change, rec);
  const fallback = buildDeterministicSupplierEmail(dataset, change, rec);
  const cacheKey = buildAiCacheKey('email', change.id, facts);

  const cached = getCachedAiValue<string>(cacheKey);
  if (cached) {
    onAudit({
      purpose: 'Supplier Decision Pack Email (Saved)',
      success: true,
      promptSummary: `Cached supplier email for ${change.id}`,
      fallbackUsed: false,
      outcome: 'Served cached supplier email draft',
    });
    return { text: cached, isAi: true, isSaved: true };
  }

  const res = await callAiEndpoint<ServerAiBaseResponse & { text?: string }>(
    '/api/ai/email',
    { facts },
    { dedupeKey: cacheKey }
  );

  if (res.ok && res.data.text) {
    setCachedAiValue(cacheKey, res.data.text);
    onAudit({
      purpose: 'Supplier Decision Pack Email',
      success: true,
      promptSummary: `Supplier communication for ${change.id}`,
      fallbackUsed: false,
      outcome: 'Drafted editable supplier email via Gemini',
    });
    return { text: res.data.text, isAi: true };
  }

  if (settings.demoSafeMode) {
    const saved = getDemoSafeSupplierEmail(dataset, change, rec);
    if (saved) {
      onAudit({
        purpose: 'Supplier Decision Pack Email (Saved)',
        success: true,
        promptSummary: `Demo-safe email for ${change.id}`,
        fallbackUsed: true,
        outcome: 'Served demo-safe supplier email draft',
      });
      return {
        text: saved,
        isAi: true,
        isSaved: true,
        aiError: res.ok ? undefined : res.error,
      };
    }
  }

  const aiError = res.ok
    ? normalizeAiError({ errorType: 'PARSE_ERROR', error: 'Empty email response' })
    : res.error;

  onAudit({
    purpose: 'Supplier Decision Pack Email',
    success: false,
    promptSummary: `Supplier communication for ${change.id}`,
    fallbackUsed: true,
    outcome: `${aiError.kind.toUpperCase()}: Used deterministic email template`,
  });

  return { text: fallback, isAi: false, aiError };
}

export interface CopilotServerResponse extends ServerAiBaseResponse {
  status?: 'tool_calls' | 'done';
  functionCalls?: Array<{ id?: string; name: string; args?: Record<string, unknown> }>;
  assistantContent?: Record<string, unknown>;
  reply?: string;
}

export async function callCopilotApi(
  contents: Array<Record<string, unknown>>,
  changeSummary: string
): Promise<{ ok: true; data: CopilotServerResponse } | { ok: false; error: AiError }> {
  return callAiEndpoint<CopilotServerResponse>('/api/ai/copilot', {
    contents,
    changeSummary,
  });
}
