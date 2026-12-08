# ChangeShield Copilot & Gemini Connectivity Upgrade Plan

Fixes the two Copilot and Gemini integration bugs so every planner question produces an accurate, engine-computed answer offline or online, and all AI features route through a unified client and server proxy with transparent diagnostics.

## User Review & Critical Decisions

> [!IMPORTANT]
> All three Phase 1 design preferences have been locked into this plan and will govern execution.

- **Confirmed Decision 1 (Settings Placement)**: A dedicated **Settings** modal accessible from a top-bar button houses the **Test Gemini connection** control, active model indicator, and pass/fail diagnostic readout.
- **Confirmed Decision 2 (Copilot What-If Sync)**: What-If simulations executed inside Copilot (e.g., supplier slip or demand shift) preview inline with a before/after diff and include a one-click **Apply to Lab** button rather than mutating Scenario Lab automatically.
- **Confirmed Decision 3 (Error & Offline Diagnostics)**: The Copilot drawer displays a single dismissible banner at the top when Gemini is unavailable or errors, with an expandable **Details** section showing the exact error classification (missing key, invalid model 404, quota exceeded, or network error).

---

## 1. Overview & Core Concept

- **What It Delivers**:
  1. **Deterministic Intent Router (Zero-Key Operation)**: Every Copilot prompt is parsed against domain intents and prior conversation context, executes real simulation/optimization/Monte Carlo/rule-lookup calls against the pure engine, and formats a specific numerical response—never returning a generic state dump or identical fallback text.
  2. **Unified Gemini Client & Diagnostics**: All AI features (Copilot function calling, AI Intake, Natural-Language What-If, Grounded Recommendation Narrative, Supplier Email Draft, and Connection Test) route through one shared AI client module communicating with the Express Gemini proxy using a single `gemini-4-hydrogen` model constant, structured error classification, and startup key-presence logging.
- **Target Persona**: Manufacturing planners, engineering approvers, and procurement leads evaluating engineering change cutovers with or without live Gemini access.
- **Key Value**: Guaranteed accurate, reproducible answers in offline mode (`Engine` badge), strict numerical grounding when Gemini is active (`AI + engine` badge), and immediate visibility into API connection health.

---

## 2. User Experience & Visual Design

- **Top Bar & Settings Modal**:
  - Top bar preserves the calm `#151C23` dark mission-control layout with a clean **Settings** trigger button alongside Change Selector, Role Switcher, Data Quality badge, and Copilot toggle.
  - Clicking **Settings** opens a focused modal (`#151C23` surface, `1px` `rgba(255,255,255,0.08)` hairline border) displaying connection status, the active model constant, and a **Test Gemini connection** button that executes a trivial server check and renders pass/fail state plus exact error diagnostics.
- **Copilot Drawer UX**:
  - **Dismissible Diagnostics Banner**: Shown once at the top when offline or errored, featuring an expandable **Details** disclosure (error code, HTTP status, cause) and a **Dismiss** button.
  - **Header Controls**: Includes a **Clear chat** button and close icon.
  - **Message Provenance Badges**: Each assistant reply displays an explicit uncrowded badge: **`AI + engine`** (violet accent `#A78BFA` when Gemini synthesized and passed numerical grounding) or **`Engine`** (cyan/neutral when computed by the deterministic Intent Router).
  - **Interactive Chips & Apply-to-Lab**: Unmatched prompts return 3 clickable example question chips; What-If replies render a compact before/after diff and an **Apply to Lab** button.
  - **Responsiveness & Feedback**: Typing/loading indicator while awaiting response, disabled Send button during flight, and smooth auto-scroll to newest messages (respecting `prefers-reduced-motion`).

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Server-Side Key Resolution vs. Browser Bundle Exposure**
  - *Chosen Approach*: Keep `GEMINI_API_KEY` strictly on the Express server (`process.env.GEMINI_API_KEY || process.env.API_KEY`), log key presence (`found` / `missing`, never the secret) at server startup, and route all browser requests through the unified client AI module to `/api/ai/*` endpoints.
  - *Why*: Matches security best practices (never leaking keys into browser bundles or Vite `define` configs) while providing full error telemetry (`MISSING_KEY`, `AUTH_ERROR`, `MODEL_NOT_FOUND`, `QUOTA_EXCEEDED`, `NETWORK_ERROR`) back to the Settings modal and Copilot Details log.
- **Decision 2: Conversation Context Carry-Forward for Follow-Ups**
  - *Chosen Approach*: Track structured `CopilotTurnContext` across turns (last referenced supplier ID, slip days, demand %, target date, and active intent) so follow-ups like `"and if it slips 15 days?"` inherit `"SUP-B"` from the prior turn in both deterministic routing and Gemini multi-turn history.
  - *Why*: Eliminates brittle one-shot regex matching and enables natural multi-turn sensitivity exploration offline and online.
- **Decision 3: Strict Tool-Result Grounding Gate**
  - *Chosen Approach*: When Gemini returns text after executing function calls (`getImpact`, `runScenario`, `applyWhatIf`, `listPOs`, `explainRule`, `runMonteCarlo`), validate every numeric token and date against the union of values returned by those tool calls. On mismatch, discard the hallucinated text and seamlessly render the deterministic Intent Router response tagged **`Engine`** (logging the grounding failure in the Audit Trail).
  - *Why*: Enforces the core product rule that the LLM never invents or alters a calculation or number.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

```
┌─────────────────────────────────────────────────────────────────────────┐
│                             Browser Client                              │
│                                                                         │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  │
│  │ Top Bar      │  │ Scenario Lab │  │ Intake /     │  │ Copilot     │  │
│  │ + Settings   │◀─┤ (Apply from  │◀─┤ Approval     │  │ Drawer      │  │
│  │   Modal      │  │  Copilot)    │  │ Screens      │  │             │  │
│  └──────┬───────┘  └──────────────┘  └──────┬───────┘  └──────┬──────┘  │
│         │                                   │                 │         │
│         │                                   ▼                 ▼         │
│         │                          ┌─────────────────────────────────┐  │
│         │                          │     Copilot Intent Router       │  │
│         │                          │  + Conversation Context State   │  │
│         │                          └──────────────┬──────────────────┘  │
│         │                                         │                     │
│         ▼                                         ▼                     │
│  ┌─────────────────────────────────────┐  ┌──────────────────────────┐  │
│  │     Shared AI Client Module         │  │ Pure Deterministic Engine  │  │
│  │  (Copilot, Intake, What-If,         │  │ (simulate, optimize,     │  │
│  │   Narrative, Email, Test, Grounding)│  │  Monte Carlo, rules)     │  │
│  └──────────────────┬──────────────────┘  └──────────────────────────┘  │
└─────────────────────┼───────────────────────────────────────────────────┘
                      │ HTTP /api/ai/*
                      ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     Express Proxy + Vite Server                       │
│                                                                         │
│  Startup Check: logs GEMINI_API_KEY presence (boolean only)             │
│  Single Model Constant: gemini-4-hydrogen                               │
│  Routes: /status, /test, /copilot, /intake, /whatif, /explain, /email   │
│  Error Classifier: MISSING_KEY | AUTH | 404_MODEL | QUOTA | NETWORK     │
└─────────────────────────────────────────────────────────────────────────┘
```

- **Intent Router Coverage**:
  - *Baseline / Original Date* (`original date`, `8 dec`, `baseline`): runs baseline simulation and reports shortage units, stranded qty, exposure Rs, and risk level.
  - *PO Cancellability* (`cancel`, `free of charge`, `purchase order`, `PO`): inspects relevant POs with status, notice days, fee %, and filters strictly to free-cancellable orders (e.g., `PO-7003`) when requested.
  - *Rule Lookup* (`R-XXX-NN` or `explain rule`): extracts every mentioned rule ID, evaluates condition, inputs, severity, and live triggered status/values.
  - *Supplier Slip & Follow-Ups* (`supplier X slips/delays N days` or contextual `and N days`): resolves supplier + slip days (inheriting prior supplier on follow-up), re-runs optimizer + 2,000-run Monte Carlo, and outputs before/after diffs (shortage, P50/P90 arrival, on-time probability, recommended cutover shift) plus **Apply to Lab** payload.
  - *Demand Sensitivity* (`demand rises/falls N%`): applies demand multiplier, re-runs engine, and formats before/after diff + **Apply to Lab** payload.
  - *Recommendation* (`recommend`, `best plan`, `what should I do`): summarizes recommended cutover or formal escalation conflicts with fired rule IDs.
  - *Stranded & Reuse* (`stranded`, `reuse`, `obsolete`): breaks down gross exposure vs. other-product/spares reuse vs. truly stranded net exposure.
  - *Unmatched Fallback*: lists supported capabilities with 3 clickable starter chips—never repeating a prior answer or dumping generic state.
- **Gemini Function-Calling Tools**: `getImpact`, `runScenario`, `applyWhatIf`, `listPOs`, `explainRule`, `runMonteCarlo`. Tool invocations execute locally in the deterministic engine and return exact JSON payloads back to Gemini before final grounding verification.
- **Acceptance Verification Plan**: Verify all 6 Copilot acceptance tests (baseline query, free-cancel PO filter, multi-rule lookup, multi-turn Supplier B 10d -> 15d follow-up, unmatched fallback chips, and distinct-reply guarantee) plus Settings **Test Gemini connection** diagnostics and full build/lint checks.
