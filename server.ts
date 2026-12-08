import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';

export const GEMINI_MODEL = 'gemini-4-hydrogen';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveApiKey(): string | null {
  const raw = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!raw || raw === 'MY_GEMINI_API_KEY' || raw.trim() === '') {
    return null;
  }
  return raw.trim();
}

function resolveModel(requested: unknown): string {
  if (typeof requested === 'string') {
    const trimmed = requested.trim();
    if (/^[a-zA-Z0-9._-]{3,80}$/.test(trimmed)) {
      return trimmed;
    }
  }
  return GEMINI_MODEL;
}

const startupHasKey = resolveApiKey() !== null;
console.log(
  `[ChangeShield AI] Server startup env check: GEMINI_API_KEY ${startupHasKey ? 'FOUND' : 'MISSING'} | model=${GEMINI_MODEL}`
);

function getAiClient(): GoogleGenAI | null {
  const apiKey = resolveApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

type ErrorClassification =
  | 'MISSING_KEY'
  | 'AUTH_ERROR'
  | 'MODEL_NOT_FOUND'
  | 'QUOTA_EXCEEDED'
  | 'TIMEOUT_ERROR'
  | 'NETWORK_ERROR'
  | 'SAFETY_ERROR'
  | 'PARSE_ERROR'
  | 'UPSTREAM_ERROR';

function parseRetryAfterSec(msg: string): number | undefined {
  // Match JSON "retryDelay":"42s" or "retryDelay": "42.5s" or "retry in 42s" / "42 seconds"
  const retryDelayMatch = msg.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)\s*s?/i);
  if (retryDelayMatch) {
    const sec = Math.ceil(Number(retryDelayMatch[1]));
    if (Number.isFinite(sec) && sec > 0) return sec;
  }
  const retryInMatch = msg.match(/(?:retry|try\s+again)\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?)/i);
  if (retryInMatch) {
    const sec = Math.ceil(Number(retryInMatch[1]));
    if (Number.isFinite(sec) && sec > 0) return sec;
  }
  return undefined;
}

function classifyGeminiError(err: unknown): {
  errorType: ErrorClassification;
  httpStatus?: number;
  retryAfterSec?: number;
  error: string;
} {
  const msg = err instanceof Error ? err.message : String(err ?? 'Unknown Gemini error');
  const lower = msg.toLowerCase();
  const statusMatch = msg.match(/\b(400|401|403|404|408|429|500|502|503|504)\b/);
  const httpStatus = statusMatch ? Number(statusMatch[1]) : undefined;

  if (lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('rate limit') || httpStatus === 429) {
    return {
      errorType: 'QUOTA_EXCEEDED',
      httpStatus: 429,
      retryAfterSec: parseRetryAfterSec(msg),
      error: msg,
    };
  }
  if (lower.includes('api key') || lower.includes('permission_denied') || lower.includes('unauthorized') || httpStatus === 401 || httpStatus === 403) {
    return { errorType: 'AUTH_ERROR', httpStatus: httpStatus ?? 403, error: msg };
  }
  if (lower.includes('not_found') || lower.includes('not found') || lower.includes('is not supported') || httpStatus === 404) {
    return { errorType: 'MODEL_NOT_FOUND', httpStatus: 404, error: msg };
  }
  if (lower.includes('safety') || lower.includes('blocked') || lower.includes('recitation')) {
    return { errorType: 'SAFETY_ERROR', httpStatus, error: msg };
  }
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('aborted') || httpStatus === 408 || httpStatus === 504) {
    return { errorType: 'TIMEOUT_ERROR', httpStatus: httpStatus ?? 504, error: msg };
  }
  if (lower.includes('fetch') || lower.includes('network') || lower.includes('enotfound') || lower.includes('econnrefused')) {
    return { errorType: 'NETWORK_ERROR', httpStatus, error: msg };
  }
  return { errorType: 'UPSTREAM_ERROR', httpStatus, error: msg };
}

function isSafetyBlocked(response: { candidates?: Array<{ finishReason?: unknown }> }): boolean {
  const reason = String(response?.candidates?.[0]?.finishReason ?? '').toUpperCase();
  return reason === 'SAFETY' || reason === 'RECITATION' || reason === 'PROHIBITED_CONTENT' || reason === 'BLOCKLIST';
}

const copilotTools: FunctionDeclaration[] = [
  {
    name: 'getImpact',
    description:
      'Get computed material impact summary (shortage units, gross vs truly stranded exposure Rs, reuse breakdown, risk level) for the active engineering change at a given effective date.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        effectiveDate: {
          type: Type.STRING,
          description: 'Optional YYYY-MM-DD effective date to evaluate (e.g. baseline 2026-12-08).',
        },
      },
    },
  },
  {
    name: 'runScenario',
    description:
      'Run the deterministic simulation engine for a specific effective date, PO actions, or disposition option.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        effectiveDate: {
          type: Type.STRING,
          description: 'YYYY-MM-DD effective date.',
        },
        cancelPoIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Purchase order IDs to cancel, e.g. ["PO-7003"].',
        },
      },
    },
  },
  {
    name: 'applyWhatIf',
    description:
      'Apply a What-If perturbation (supplier lead-time slip in days, demand % change, or PO cancellation) and return a full before/after diff including optimizer recommendation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        supplierId: {
          type: Type.STRING,
          description: 'Supplier ID such as "SUP-B" or "SUP-C".',
        },
        slipDays: {
          type: Type.NUMBER,
          description: 'Number of days supplier slips.',
        },
        demandMultiplierPct: {
          type: Type.NUMBER,
          description: 'Percentage demand change, e.g. 15 for +15% or -10 for -10%.',
        },
        cancelPoIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'PO IDs forced cancelled.',
        },
      },
    },
  },
  {
    name: 'listPOs',
    description:
      'List purchase orders relevant to the old and new parts of the active engineering change, including status, cancellable flag, notice days, fee %, and whether free cancellation qualifies.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        partFilter: {
          type: Type.STRING,
          description: 'Filter by "old", "new", or "all".',
        },
        freeCancelOnly: {
          type: Type.BOOLEAN,
          description: 'If true, only return POs that can be cancelled with 0% fee and valid notice.',
        },
      },
    },
  },
  {
    name: 'explainRule',
    description:
      'Look up the definition, condition, inputs, severity, and triggered status of one or more rule IDs (e.g. R-INV-01, R-REUSE-01, R-CON-01).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        ruleIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'List of Rule IDs to inspect.',
        },
      },
      required: ['ruleIds'],
    },
  },
  {
    name: 'runMonteCarlo',
    description:
      'Run 2,000-trial seeded triangular lead-time Monte Carlo simulation for a supplier (with optional slip days) to compute P50/P90 arrival dates and on-time probability.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        supplierId: {
          type: Type.STRING,
          description: 'Supplier ID (e.g. "SUP-B" or "SUP-C").',
        },
        slipDays: {
          type: Type.NUMBER,
          description: 'Optional slip days to add to lead time.',
        },
      },
    },
  },
];

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/ai/status', (_req, res) => {
    const keyPresent = resolveApiKey() !== null;
    res.json({
      available: keyPresent,
      keyPresent,
      model: GEMINI_MODEL,
      errorType: keyPresent ? undefined : 'MISSING_KEY',
      error: keyPresent
        ? undefined
        : 'GEMINI_API_KEY is not set in the server runtime environment.',
    });
  });

  app.post('/api/ai/test', async (req, res) => {
    const model = resolveModel((req.body as { model?: unknown } | undefined)?.model);
    const ai = getAiClient();
    if (!ai) {
      res.json({
        ok: false,
        errorType: 'MISSING_KEY',
        model,
        error: 'GEMINI_API_KEY is missing in process.env on the server.',
      });
      return;
    }

    const started = Date.now();
    try {
      const response = await ai.models.generateContent({
        model,
        contents: 'Reply with the single word OK.',
      });
      if (isSafetyBlocked(response)) {
        res.json({
          ok: false,
          model,
          latencyMs: Date.now() - started,
          errorType: 'SAFETY_ERROR',
          error: 'Model response blocked by safety policy.',
        });
        return;
      }
      const latencyMs = Date.now() - started;
      res.json({
        ok: true,
        model,
        latencyMs,
        reply: (response.text ?? '').trim(),
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.json({
        ok: false,
        model,
        latencyMs: Date.now() - started,
        ...classified,
      });
    }
  });

  // F1: AI Intake — extract structured ECN fields + per-field confidence
  app.post('/api/ai/intake', async (req, res) => {
    const model = resolveModel((req.body as { model?: unknown } | undefined)?.model);
    const ai = getAiClient();
    if (!ai) {
      res.json({
        ok: false,
        model,
        errorType: 'MISSING_KEY',
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    try {
      const { noticeText, knownParts, knownProducts } = req.body as {
        noticeText: string;
        knownParts: string[];
        knownProducts: string[];
      };

      const response = await ai.models.generateContent({
        model,
        contents: `Extract engineering change fields from this notice text.\nKnown part IDs: ${knownParts.join(', ')}\nKnown product IDs: ${knownProducts.join(', ')}\n\nNotice:\n${noticeText}`,
        config: {
          systemInstruction:
            'You are a manufacturing PLM intake parser. Extract structured fields accurately. Provide a confidence score between 0 and 1 for each extracted field. If a field is ambiguous or missing, give it a low confidence (< 0.7). Dates must be YYYY-MM-DD.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              oldPartId: { type: Type.STRING },
              newPartId: { type: Type.STRING },
              targetProductId: { type: Type.STRING },
              proposedEffectiveDate: { type: Type.STRING },
              reason: { type: Type.STRING },
              mandatory: { type: Type.BOOLEAN },
              owner: { type: Type.STRING },
              shiftMinDays: { type: Type.INTEGER },
              shiftMaxDays: { type: Type.INTEGER },
              confidence: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.NUMBER },
                  oldPartId: { type: Type.NUMBER },
                  newPartId: { type: Type.NUMBER },
                  targetProductId: { type: Type.NUMBER },
                  proposedEffectiveDate: { type: Type.NUMBER },
                  reason: { type: Type.NUMBER },
                  mandatory: { type: Type.NUMBER },
                  owner: { type: Type.NUMBER },
                },
                required: [
                  'title',
                  'oldPartId',
                  'newPartId',
                  'targetProductId',
                  'proposedEffectiveDate',
                  'reason',
                  'mandatory',
                  'owner',
                ],
              },
            },
            required: [
              'title',
              'oldPartId',
              'newPartId',
              'targetProductId',
              'proposedEffectiveDate',
              'reason',
              'mandatory',
              'owner',
              'shiftMinDays',
              'shiftMaxDays',
              'confidence',
            ],
          },
        },
      });

      if (isSafetyBlocked(response)) {
        res.json({
          ok: false,
          model,
          errorType: 'SAFETY_ERROR',
          error: 'Model response blocked by safety policy.',
        });
        return;
      }

      try {
        const parsed = JSON.parse((response.text ?? '').trim());
        res.json({ ok: true, data: parsed, model });
      } catch (parseErr) {
        res.json({
          ok: false,
          model,
          errorType: 'PARSE_ERROR',
          error: parseErr instanceof Error ? `Invalid JSON from model: ${parseErr.message}` : 'Invalid JSON from model.',
        });
      }
    } catch (err) {
      res.json({ ok: false, model, ...classifyGeminiError(err) });
    }
  });

  // F6: Natural-Language What-If parser
  app.post('/api/ai/whatif', async (req, res) => {
    const model = resolveModel((req.body as { model?: unknown } | undefined)?.model);
    const ai = getAiClient();
    if (!ai) {
      res.json({
        ok: false,
        model,
        errorType: 'MISSING_KEY',
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    try {
      const { query, suppliers, poIds } = req.body as {
        query: string;
        suppliers: Array<{ id: string; name: string }>;
        poIds: string[];
      };

      const supplierList = suppliers.map((s) => `${s.id} (${s.name})`).join(', ');
      const response = await ai.models.generateContent({
        model,
        contents: `User What-If Request: "${query}"\nAvailable Suppliers: ${supplierList}\nAvailable POs: ${poIds.join(', ')}`,
        config: {
          systemInstruction:
            'Convert the user what-if scenario into a strict typed parameter object. Never invent numbers or compute outcomes. Map supplier names like "Supplier B" to SUP-B. If the request cannot be mapped to supplier slip, demand multiplier %, or PO cancellation, set mapped=false and provide a clear clarificationMessage.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              mapped: { type: Type.BOOLEAN },
              clarificationMessage: { type: Type.STRING },
              summary: { type: Type.STRING },
              supplierId: { type: Type.STRING },
              slipDays: { type: Type.INTEGER },
              demandMultiplierPct: { type: Type.NUMBER },
              cancelPoIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['mapped', 'clarificationMessage', 'summary'],
          },
        },
      });

      if (isSafetyBlocked(response)) {
        res.json({
          ok: false,
          model,
          errorType: 'SAFETY_ERROR',
          error: 'Model response blocked by safety policy.',
        });
        return;
      }

      try {
        const parsed = JSON.parse((response.text ?? '').trim());
        res.json({ ok: true, data: parsed, model });
      } catch (parseErr) {
        res.json({
          ok: false,
          model,
          errorType: 'PARSE_ERROR',
          error: parseErr instanceof Error ? `Invalid JSON from model: ${parseErr.message}` : 'Invalid JSON from model.',
        });
      }
    } catch (err) {
      res.json({ ok: false, model, ...classifyGeminiError(err) });
    }
  });

  // F7: Grounded Recommendation Narrative
  app.post('/api/ai/explain', async (req, res) => {
    const model = resolveModel((req.body as { model?: unknown } | undefined)?.model);
    const ai = getAiClient();
    if (!ai) {
      res.json({
        ok: false,
        model,
        errorType: 'MISSING_KEY',
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    try {
      const { facts, retryFeedback } = req.body as {
        facts: Record<string, unknown>;
        retryFeedback?: string;
      };

      const prompt = retryFeedback
        ? `Previous attempt failed grounding check (${retryFeedback}). Rewrite strictly using ONLY the numbers, dates, and rule IDs in this JSON:\n${JSON.stringify(facts)}`
        : `Write a clear 3-4 sentence planner executive summary explaining the recommendation and trade-offs using ONLY the facts below:\n${JSON.stringify(facts)}`;

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            'You are an engineering change planning assistant. Strict rule: Use ONLY the numbers, dates, part IDs, PO IDs, and rule IDs present in the provided JSON facts. Do NOT introduce any outside facts, estimates, percentages, or new numbers. Cite rule IDs explicitly (e.g., R-INV-01, R-REUSE-01). Keep it concise and plain text (no markdown headers).',
        },
      });

      if (isSafetyBlocked(response)) {
        res.json({
          ok: false,
          model,
          errorType: 'SAFETY_ERROR',
          error: 'Model response blocked by safety policy.',
        });
        return;
      }

      res.json({ ok: true, text: (response.text ?? '').trim(), model });
    } catch (err) {
      res.json({ ok: false, model, ...classifyGeminiError(err) });
    }
  });

  // F8: Supplier email draft for Decision Pack
  app.post('/api/ai/email', async (req, res) => {
    const model = resolveModel((req.body as { model?: unknown } | undefined)?.model);
    const ai = getAiClient();
    if (!ai) {
      res.json({
        ok: false,
        model,
        errorType: 'MISSING_KEY',
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    try {
      const { facts } = req.body as { facts: Record<string, unknown> };
      const response = await ai.models.generateContent({
        model,
        contents: `Draft a concise, professional supplier action email based strictly on these computed facts:\n${JSON.stringify(facts)}`,
        config: {
          systemInstruction:
            'Draft a brief procurement supplier email (Subject + body, under 140 words) referencing only the provided PO IDs, part IDs, dates, and quantities. Do not invent contact numbers or new terms.',
        },
      });

      if (isSafetyBlocked(response)) {
        res.json({
          ok: false,
          model,
          errorType: 'SAFETY_ERROR',
          error: 'Model response blocked by safety policy.',
        });
        return;
      }

      res.json({ ok: true, text: (response.text ?? '').trim(), model });
    } catch (err) {
      res.json({ ok: false, model, ...classifyGeminiError(err) });
    }
  });

  // F7: Copilot function-calling turn (with full 6-tool declaration)
  app.post('/api/ai/copilot', async (req, res) => {
    const model = resolveModel((req.body as { model?: unknown } | undefined)?.model);
    const ai = getAiClient();
    if (!ai) {
      res.json({
        ok: false,
        errorType: 'MISSING_KEY',
        model,
        error: 'GEMINI_API_KEY is not configured in the server runtime.',
      });
      return;
    }

    try {
      const { contents, changeSummary } = req.body as {
        contents: Array<Record<string, unknown>>;
        changeSummary: string;
      };

      const response = await ai.models.generateContent({
        model,
        contents: contents as never,
        config: {
          systemInstruction: `You are ChangeShield Copilot for manufacturing engineering changes. ALWAYS call the provided deterministic tools (getImpact, runScenario, applyWhatIf, listPOs, explainRule, runMonteCarlo) before citing any numbers, POs, dates, or rule statuses. In your final response, use ONLY numbers, dates, and IDs returned by the tools—never invent or estimate numbers. Active Change Context: ${changeSummary}`,
          tools: [{ functionDeclarations: copilotTools }],
        },
      });

      if (isSafetyBlocked(response)) {
        res.json({
          ok: false,
          model,
          errorType: 'SAFETY_ERROR',
          error: 'Model response blocked by safety policy.',
        });
        return;
      }

      const functionCalls = response.functionCalls;
      const assistantContent = response.candidates?.[0]?.content;

      if (functionCalls && functionCalls.length > 0 && assistantContent) {
        res.json({
          ok: true,
          status: 'tool_calls',
          functionCalls,
          assistantContent,
          model,
        });
        return;
      }

      res.json({
        ok: true,
        status: 'done',
        reply: (response.text ?? '').trim(),
        model,
      });
    } catch (err) {
      res.json({ ok: false, model, ...classifyGeminiError(err) });
    }
  });

  app.get('/data/supplier_delay_stats.json', (_req, res) => {
    const candidates = [
      path.resolve(__dirname, 'data', 'supplier_delay_stats.json'),
      path.resolve(__dirname, 'public', 'data', 'supplier_delay_stats.json'),
    ];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath)) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.sendFile(filePath);
        return;
      }
    }
    res.status(404).json({
      found: false,
      message: 'supplier_delay_stats.json has not been provided yet.',
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`ChangeShield server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
