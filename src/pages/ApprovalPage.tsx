import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Clock,
  CheckCircle2,
  Download,
  RefreshCw,
} from 'lucide-react';
import {
  generateGroundedNarrative,
  generateSupplierEmailDraft,
  type AiAuditCallback,
  type AiError,
} from '../ai/client';
import { buildTemplateNarrative } from '../ai/grounding';
import { buildDeterministicSupplierEmail } from '../ai/fallbacks';
import { diffDaysISO, formatWeekdayDisplayDate } from '../lib/dates';
import { formatQty, formatRs, formatTimestamp } from '../lib/format';
import { exportDecisionPackPdf } from '../lib/pdfExport';
import { getDemoUserByRole, normalizeRole, usePermission } from '../lib/roles';
import {
  checkFourEyesRule,
  getTaskBlockingOwner,
  isTaskOverdue,
} from '../lib/workflow';
import {
  AiBadge,
  AiNotice,
  AiThinkingDots,
  AnimatedCheckmark,
  AnimatedNumber,
  Disclosure,
  HeroBand,
  HeroHeadline,
  InlineNotice,
  LockWobbleHint,
  StatusTag,
} from '../components/ui';
import { ProvenanceChip } from '../components/Provenance';
import { BeforeAfterSplitCard } from '../components/visuals/BeforeAfterSplitCard';
import type { ProvenanceCitationId } from '../data/provenance';
import { AuditTrailPage } from './AuditTrailPage';
import type {
  AuditEntry,
  EngineeringChange,
  Recommendation,
  ScenarioResult,
  UploadedMendeleyBomMeta,
  UserRole,
  WorkflowTask,
  WorkspaceDataset,
  WorkspaceRole,
} from '../types';

export function ApprovalPage({
  dataset,
  change,
  recommendation,
  activeScenario,
  activeRole,
  auditLog,
  tasks,
  isCustomData = false,
  uploadedMendeleyBom = null,
  initialSubTab = 'decision',
  onDecisionAction,
  onProposePlan,
  onCompleteTask,
  onOpenSettings,
  onOpenCitation,
  onAudit,
}: {
  dataset: WorkspaceDataset;
  change: EngineeringChange;
  recommendation: Recommendation;
  activeScenario: ScenarioResult;
  activeRole: UserRole;
  auditLog: AuditEntry[];
  tasks: WorkflowTask[];
  aiAvailable?: boolean;
  isCustomData?: boolean;
  uploadedMendeleyBom?: UploadedMendeleyBomMeta | null;
  initialSubTab?: 'decision' | 'history';
  onDecisionAction: (
    action: 'approve' | 'reject' | 'revise' | 'escalate',
    reason: string,
    targetRevisionRole?: WorkspaceRole
  ) => void;
  onProposePlan: (reason: string) => void;
  onCompleteTask: (taskId: string, note: string) => void;
  onOpenSettings?: () => void;
  onOpenCitation: (citationId: ProvenanceCitationId) => void;
  onAudit: AiAuditCallback;
}) {
  const [subTab, setSubTab] = useState<'decision' | 'history'>(initialSubTab);
  const proposePerm = usePermission('propose');
  const approvePerm = usePermission('approve');
  const escalatePerm = usePermission('escalate');

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const [narrative, setNarrative] = useState<{
    text: string;
    mode: 'ai_verified' | 'ai_saved' | 'template';
    groundingPassed: boolean;
  }>(() => ({
    text: buildTemplateNarrative(change, recommendation),
    mode: 'template',
    groundingPassed: false,
  }));
  const [narrativeLoading, setNarrativeLoading] = useState(false);
  const [narrativeError, setNarrativeError] = useState<AiError | null>(null);

  const [emailDraft, setEmailDraft] = useState(() =>
    buildDeterministicSupplierEmail(dataset, change, recommendation)
  );
  const [emailSource, setEmailSource] = useState<'template' | 'ai' | 'saved'>('template');
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailError, setEmailError] = useState<AiError | null>(null);

  const [reasonInput, setReasonInput] = useState('');
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [taskNoteInput, setTaskNoteInput] = useState('');
  const [taskNoteError, setTaskNoteError] = useState<string | null>(null);
  const [reviseTargetRole, setReviseTargetRole] = useState<WorkspaceRole>('Planner');

  // Reset to instant deterministic templates on change switch — zero automatic Gemini API calls!
  useEffect(() => {
    setNarrative({
      text: buildTemplateNarrative(change, recommendation),
      mode: 'template',
      groundingPassed: false,
    });
    setNarrativeError(null);
    setEmailDraft(buildDeterministicSupplierEmail(dataset, change, recommendation));
    setEmailSource('template');
    setEmailError(null);
    setOpenTaskId(null);
    setTaskNoteInput('');
    setTaskNoteError(null);
  }, [change, dataset, recommendation]);

  const handleRegenerateNarrative = async () => {
    if (narrativeLoading) return;
    setNarrativeLoading(true);
    setNarrativeError(null);
    try {
      const res = await generateGroundedNarrative(change, recommendation, onAudit);
      setNarrative({
        text: res.text,
        mode: res.mode,
        groundingPassed: res.groundingPassed,
      });
      if (res.mode === 'template' && res.aiError) {
        setNarrativeError(res.aiError);
      }
    } finally {
      setNarrativeLoading(false);
    }
  };

  const handleRegenerateEmail = async () => {
    if (emailLoading) return;
    setEmailLoading(true);
    setEmailError(null);
    try {
      const res = await generateSupplierEmailDraft(dataset, change, recommendation, onAudit);
      setEmailDraft(res.text);
      setEmailSource(res.isSaved ? 'saved' : res.isAi ? 'ai' : 'template');
      if (!res.isAi && res.aiError) {
        setEmailError(res.aiError);
      }
    } finally {
      setEmailLoading(false);
    }
  };

  const normRole = normalizeRole(activeRole);
  const changeTasks = tasks
    .filter((t) => t.changeId === change.id)
    .sort((a, b) => a.stepOrder - b.stepOrder);
  const planningDate = dataset.assumptions.planningDate;

  const nextPendingStep = change.approvals.find((a) => a.status === 'Pending');
  const nextPendingRole = nextPendingStep ? normalizeRole(nextPendingStep.role) : null;
  const fourEyes = checkFourEyesRule(change, activeRole);
  const isWaitingForMyApproval =
    change.status === 'Awaiting Approval' &&
    nextPendingRole === normRole &&
    approvePerm.allowed &&
    !fourEyes.blocked;
  const canActiveRoleEscalate =
    Boolean(recommendation.escalation?.required) &&
    escalatePerm.allowed &&
    (normRole === 'Admin' ||
      normRole === 'Supply Chain Manager' ||
      recommendation.escalation!.requiredOwners.some((r) => normalizeRole(r) === normRole));

  const submitDecision = (action: 'approve' | 'reject' | 'revise' | 'escalate') => {
    if (!reasonInput.trim()) {
      setDecisionError('Please add a brief note for the decision history.');
      return;
    }
    setDecisionError(null);
    onDecisionAction(
      action,
      reasonInput.trim(),
      action === 'revise' ? reviseTargetRole : undefined
    );
    setReasonInput('');
  };

  const submitProposal = () => {
    if (!reasonInput.trim()) {
      setDecisionError('Please add a short rationale for proposing this plan.');
      return;
    }
    setDecisionError(null);
    onProposePlan(reasonInput.trim());
    setReasonInput('');
  };

  const submitTaskCompletion = (taskId: string) => {
    if (!taskNoteInput.trim()) {
      setTaskNoteError('Add a short handoff note before completing this task.');
      return;
    }
    setTaskNoteError(null);
    onCompleteTask(taskId, taskNoteInput.trim());
    setTaskNoteInput('');
    setOpenTaskId(null);
  };

  const baselinePlan = recommendation.baseline;
  const afterPlan =
    recommendation.recommended ??
    recommendation.escalation?.nearestFeasiblePlan ??
    activeScenario;

  const isEscalation = Boolean(recommendation.escalation?.required);
  const shortageAvoided = baselinePlan.totalShortageUnits - afterPlan.totalShortageUnits;
  const exposureReducedRs =
    baselinePlan.reuse.trulyStrandedExposureRs - afterPlan.reuse.trulyStrandedExposureRs;
  const costSavedRs = baselinePlan.totalCost - afterPlan.totalCost;

  const triggerDownloadPack = () => {
    exportDecisionPackPdf({
      change,
      recommendation,
      activeScenario,
      narrativeText: narrative.text,
      narrativeMode: narrative.mode === 'template' ? 'template' : 'ai_verified',
      supplierEmail: emailDraft,
    });
  };

  return (
    <div>
      {/* Hero Band */}
      <HeroBand>
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-xs uppercase tracking-wider text-[var(--accent-text)]">
                Step 4 · Decision &amp; sign-off · {change.id}
              </span>
              <StatusTag status={change.status} />
            </div>

            <HeroHeadline
              text="Are we ready to approve?"
              emphasizeWord="approve?"
              secondaryWords={['ready']}
            />

            <p className="max-w-2xl text-[15px] leading-relaxed text-[var(--hero-text-2)]">
              {isEscalation ? (
                <>
                  This change breaks mandatory rules and needs escalation to{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">
                    {recommendation.escalation!.requiredOwners.join(' & ')}
                  </strong>
                  .
                </>
              ) : (
                <>
                  Switching on{' '}
                  <strong className="font-semibold text-[var(--hero-text)]">
                    {formatWeekdayDisplayDate(afterPlan.config.effectiveDate)}
                  </strong>{' '}
                  avoids{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">
                    {formatQty(Math.max(0, shortageAvoided))} shortages
                  </strong>{' '}
                  and saves{' '}
                  <strong className="font-semibold text-[var(--hero-accent)]">
                    {formatRs(costSavedRs)}
                  </strong>{' '}
                  {isCustomData ? 'on your uploaded scenario' : 'on illustrative scenarios'}.
                </>
              )}
            </p>

            {/* Sub-Tabs inside Hero */}
            <div className="inline-flex rounded-[10px] border border-[var(--hero-border)] bg-[var(--surface-raised)] p-1">
              {(
                [
                  ['decision', 'Decision'],
                  ['history', `History (${auditLog.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSubTab(key)}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    subTab === key
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'text-[var(--text-2)] hover:text-[var(--text)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:col-span-5 min-w-0">
            <div className="ct-hero-card p-4 min-w-0">
              <div className="text-xs text-[var(--hero-text-2)]">Shortage avoided</div>
              <div className="mt-2 font-display text-2xl sm:text-3xl xl:text-4xl font-bold leading-none text-[var(--success-text)] whitespace-nowrap">
                <AnimatedNumber value={Math.max(0, shortageAvoided)} formatter={formatQty} />
                <span className="ml-1 font-sans text-xs font-normal text-[var(--hero-text-2)]">u</span>
              </div>
              <div className="mt-1.5 text-[11px] text-[var(--hero-text-3)]">vs proposed date</div>
            </div>

            <div className="ct-hero-card p-4 min-w-0">
              <div className="text-xs text-[var(--hero-text-2)]">Modeled savings</div>
              <div className="mt-2 font-display text-2xl sm:text-3xl xl:text-4xl font-bold leading-none text-[var(--hero-accent)] whitespace-nowrap">
                <AnimatedNumber value={costSavedRs} formatter={formatRs} />
              </div>
              <div className="mt-1.5 text-[11px] text-[var(--hero-text-3)]">
                {isCustomData
                  ? '45-day net impact on uploaded scenario'
                  : '45-day net impact on illustrative scenarios'}
              </div>
            </div>
          </div>
        </div>
      </HeroBand>

      {/* Overlapping Content (-mt-10) */}
      <div className="relative z-10 mx-auto -mt-10 max-w-[1200px] space-y-6 px-4 pb-12 sm:px-6">
        {subTab === 'history' ? (
          <AuditTrailPage auditLog={auditLog} />
        ) : (
          <div className="space-y-6">
            {/* S5: Before vs After Split Card */}
            <BeforeAfterSplitCard
              baseline={baselinePlan}
              afterPlan={afterPlan}
              isEscalation={isEscalation}
              shortageAvoided={shortageAvoided}
              exposureReducedRs={exposureReducedRs}
              costSavedRs={costSavedRs}
              isCustomData={isCustomData}
              onOpenCitation={onOpenCitation}
            />

            {/* Grounded Decision Summary (On-Demand AI Explanation) */}
            <section className="ct-card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <h2 className="font-display text-xl font-bold text-[var(--text)]">
                    Summary for sign-off
                  </h2>
                  {narrative.mode === 'ai_verified' ? (
                    <AiBadge />
                  ) : narrative.mode === 'ai_saved' ? (
                    <AiBadge label="AI-assisted (saved)" />
                  ) : (
                    <span className="rounded-[6px] border border-[var(--border)] bg-[var(--surface-raised)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-2)]">
                      Calculated summary
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleRegenerateNarrative()}
                  disabled={narrativeLoading}
                  className="ct-btn-ghost h-8 px-3 text-xs"
                >
                  {narrativeLoading ? (
                    <AiThinkingDots label="Explaining" />
                  ) : (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>{narrative.mode === 'template' ? 'Explain this plan' : 'Refresh'}</span>
                    </>
                  )}
                </button>
              </div>

              {narrativeError && (
                <AiNotice
                  error={narrativeError}
                  onRetry={() => void handleRegenerateNarrative()}
                  onOpenSettings={onOpenSettings}
                />
              )}

              <p className="ct-wrap-text text-sm leading-relaxed text-[var(--text)]">
                {narrative.text}
              </p>
            </section>

            {/* Work on this change: Connected 6-Step Task Checklist */}
            <section className="ct-card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-bold text-[var(--text)]">
                    Work on this change
                  </h2>
                  <p className="text-xs text-[var(--text-2)]">
                    Each role unlocks in sequence once the previous handoff note is recorded.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[var(--text-2)]">
                  {changeTasks.filter((t) => t.status === 'Done').length}/{changeTasks.length} steps complete
                </span>
              </div>

              <ol className="divide-y divide-[var(--border)] rounded-[10px] border border-[var(--border)] overflow-hidden">
                {changeTasks.map((task) => {
                  const owner = getDemoUserByRole(task.ownerRole);
                  const isMine = task.ownerRole === normRole;
                  const canOpen =
                    isMine && (task.status === 'To do' || task.status === 'In progress');
                  const isExpanded = openTaskId === task.id;
                  const overdue = isTaskOverdue(task, planningDate);
                  const daysDelta = diffDaysISO(planningDate, task.dueDate);
                  const blockingOwner = getTaskBlockingOwner(task, changeTasks);

                  return (
                    <li
                      key={task.id}
                      className={`px-4 py-3.5 text-xs transition-colors ${
                        isExpanded ? 'bg-[var(--surface-raised)]' : 'bg-[var(--surface)]'
                      }`}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3 min-w-0">
                          <span
                            className={`mt-0.5 inline-flex h-7 w-7 items-center justify-center rounded-full font-mono text-[11px] font-bold shrink-0 ${
                              task.status === 'Done'
                                ? 'bg-[var(--success-tint)] text-[var(--success-text)]'
                                : task.status === 'Blocked'
                                  ? 'bg-[var(--neutral-tint)] text-[var(--text-3)]'
                                  : 'bg-[var(--accent)] text-[var(--accent-fg)]'
                            }`}
                          >
                            {task.status === 'Done' ? (
                              <AnimatedCheckmark size={13} color="var(--success-text)" />
                            ) : (
                              owner.avatar
                            )}
                          </span>

                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm text-[var(--text)]">
                                {task.title}
                              </span>
                              <span className="font-mono text-[11px] text-[var(--text-3)]">
                                {task.ownerRole} · {owner.name}
                              </span>
                              {task.status === 'Done' && (
                                <span className="rounded bg-[var(--success-tint)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--success-text)]">
                                  {task.optionalWaived ? 'Waived / Done' : 'Done'}
                                </span>
                              )}
                              {task.status === 'To do' && (
                                <span className="rounded bg-[var(--caution-tint)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--caution-text)]">
                                  To do
                                </span>
                              )}
                              {overdue && (
                                <span className="inline-flex items-center gap-1 rounded bg-[var(--risk-tint)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--risk-text)]">
                                  <AlertTriangle className="h-3 w-3" strokeWidth={2} />
                                  <span>Overdue by {Math.abs(daysDelta)}d</span>
                                </span>
                              )}
                            </div>

                            {task.status !== 'Done' && (
                              <p className="text-[var(--text-2)] leading-relaxed">
                                {task.description}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-3)]">
                              <span className="inline-flex items-center gap-1 font-mono">
                                <Clock className="h-3 w-3" strokeWidth={1.5} />
                                <span>Due {formatWeekdayDisplayDate(task.dueDate)}</span>
                              </span>
                              {task.status === 'Done' && task.completionNote && (
                                <span className="text-[var(--success-text)]">
                                  Note: &ldquo;{task.completionNote}&rdquo;
                                </span>
                              )}
                              {task.status === 'Blocked' && blockingOwner && (
                                <span className="text-[var(--text-2)]">
                                  Waiting for {blockingOwner}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 self-start sm:self-center">
                          {task.status === 'Blocked' ? (
                            <LockWobbleHint
                              label={`Waiting for ${blockingOwner ?? 'previous step'}`}
                              reason={`Blocked until ${blockingOwner ?? 'previous role'} completes their handoff.`}
                            />
                          ) : canOpen ? (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenTaskId(isExpanded ? null : task.id);
                                setTaskNoteInput('');
                                setTaskNoteError(null);
                              }}
                              className={
                                isExpanded
                                  ? 'ct-btn-ghost h-8 px-3 text-xs'
                                  : 'ct-btn-primary !h-8 px-3 text-xs'
                              }
                            >
                              {isExpanded ? 'Cancel' : 'Open task'}
                            </button>
                          ) : task.status === 'Done' ? (
                            <span className="font-mono text-[11px] text-[var(--text-3)]">
                              {task.completedAt ? formatTimestamp(task.completedAt) : 'Completed'}
                            </span>
                          ) : (
                            <span className="font-mono text-[11px] text-[var(--text-3)]">
                              Assigned to {task.ownerRole}
                            </span>
                          )}
                        </div>
                      </div>

                      <AnimatePresence initial={false}>
                        {isExpanded && canOpen && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                            className="overflow-hidden"
                          >
                            <div className="mt-3 space-y-2.5 border-t border-[var(--border)] pt-3">
                              <label className="block text-xs font-medium text-[var(--text)]">
                                Handoff note (required to unlock next role)
                              </label>
                              <div className="flex flex-col gap-2 sm:flex-row">
                                <input
                                  type="text"
                                  value={taskNoteInput}
                                  onChange={(e) => {
                                    setTaskNoteInput(e.target.value);
                                    if (taskNoteError) setTaskNoteError(null);
                                  }}
                                  placeholder={`Record confirmation or findings as ${task.ownerRole}...`}
                                  className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => submitTaskCompletion(task.id)}
                                  className="ct-btn-primary !h-9 px-4 text-xs shrink-0"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                                  <span>Complete &amp; hand off</span>
                                </button>
                              </div>
                              {taskNoteError && (
                                <InlineNotice variant="warning" message={taskNoteError} />
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* Closing Approval Card */}
            <section className="ct-card overflow-hidden border-t-[3px] border-t-[var(--accent)] p-6 space-y-6">
              {change.status === 'Approved' ? (
                <div className="flex flex-col items-start justify-between gap-6 py-4 sm:flex-row sm:items-center">
                  <div className="flex items-start gap-4">
                    <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--success-tint)] text-[var(--success-text)] shrink-0">
                      <CheckCircle2 className="h-7 w-7" strokeWidth={2} />
                    </span>
                    <div>
                      <div className="font-mono text-xs uppercase tracking-wider text-[var(--success-text)]">
                        {change.id} · Completed
                      </div>
                      <h2 className="mt-1 font-display text-2xl font-bold text-[var(--text)]">
                        Plan approved and logged
                      </h2>
                      <p className="mt-1 text-sm text-[var(--text-2)]">
                        All sign-offs are recorded in the audit history. Export the full PDF pack for ERP and supplier dispatch.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={triggerDownloadPack}
                    className="ct-btn-primary"
                  >
                    <Download className="h-4 w-4" strokeWidth={2} />
                    <span>Download decision pack</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
                    <div>
                      <span className="font-mono text-xs uppercase tracking-wider text-[var(--accent-text)]">
                        Sign-off chain
                      </span>
                      <h2 className="mt-1 font-display text-2xl font-bold text-[var(--text)]">
                        {isEscalation
                          ? 'Escalate rule conflict for executive sign-off'
                          : `Approve switch for ${formatWeekdayDisplayDate(
                              afterPlan.config.effectiveDate
                            )}`}
                      </h2>
                      <p className="mt-1 text-xs text-[var(--text-2)]">
                        Signed in as <strong className="text-[var(--text)]">{normRole}</strong>
                        {change.proposedByRole ? ` · Proposed by ${change.proposedByRole}` : ''}
                        {nextPendingRole
                          ? ` · Next pending sign-off: ${nextPendingRole}`
                          : ''}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={triggerDownloadPack}
                      className="ct-btn-ghost h-9 px-3.5 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Download decision pack</span>
                    </button>
                  </div>

                  {/* 6-Role Sequential Approval Stepper */}
                  <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {change.approvals.map((step, idx) => {
                      const stepRole = normalizeRole(step.role);
                      const isCurrent = nextPendingRole === stepRole;
                      const isDone = step.status === 'Approved';
                      const isRejected = step.status === 'Rejected';
                      const isRevision = step.status === 'RevisionRequested';
                      const stateLabel = isDone
                        ? step.actor === 'Auto-waived'
                          ? 'Done (Auto-waived)'
                          : 'Done'
                        : isCurrent
                          ? 'Current'
                          : isRejected
                            ? 'Rejected'
                            : isRevision
                              ? 'Changes requested'
                              : 'Waiting';

                      return (
                        <li
                          key={stepRole}
                          className={`rounded-[10px] border p-3.5 transition-colors ${
                            isCurrent
                              ? 'border-[var(--accent)] bg-[var(--accent-tint)]'
                              : isDone
                                ? 'border-[var(--success)] bg-[var(--success-tint)]'
                                : 'border-[var(--border)] bg-[var(--surface-raised)]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs font-bold shrink-0 ${
                                isCurrent
                                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                                  : isDone
                                    ? 'bg-[var(--success)] text-[var(--ink-fg)] dark:text-[var(--accent-fg)]'
                                    : 'border border-[var(--border-strong)] text-[var(--text-3)]'
                              }`}
                            >
                              {isDone ? <AnimatedCheckmark size={13} color="currentColor" /> : idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-[var(--text)]">
                                {stepRole}
                              </div>
                              <div
                                className="text-[11px]"
                                style={{
                                  color: isCurrent
                                    ? 'var(--accent-text)'
                                    : isDone
                                      ? 'var(--success-text)'
                                      : isRejected || isRevision
                                        ? 'var(--risk-text)'
                                        : 'var(--text-2)',
                                }}
                              >
                                {stateLabel}
                                {step.actor && step.actor !== 'Auto-waived' ? ` · ${step.actor}` : ''}
                              </div>
                            </div>
                          </div>
                          {step.reason && (
                            <p className="mt-2 border-t border-[var(--border)] pt-2 text-[11px] text-[var(--text-2)]">
                              &ldquo;{step.reason}&rdquo;
                              {step.timestamp ? ` · ${formatTimestamp(step.timestamp)}` : ''}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ol>

                  {/* Four-Eyes Rule & Sequential Gating Notice */}
                  {change.status === 'Awaiting Approval' && fourEyes.blocked && (
                    <InlineNotice variant="warning" message={fourEyes.reason} />
                  )}

                  {change.status === 'Awaiting Approval' &&
                    !fourEyes.blocked &&
                    nextPendingRole &&
                    nextPendingRole !== normRole && (
                      <InlineNotice
                        variant="info"
                        message={`Sequential sign-off: waiting for ${nextPendingRole} before ${normRole} can act.`}
                      />
                    )}

                  {/* Note Input & Action Row */}
                  <div className="space-y-3 border-t border-[var(--border)] pt-4">
                    <label className="block text-xs font-medium text-[var(--text-2)]">
                      Decision note (saved permanently to history)
                    </label>
                    <textarea
                      rows={2}
                      value={reasonInput}
                      onChange={(e) => {
                        setReasonInput(e.target.value);
                        if (decisionError) setDecisionError(null);
                      }}
                      placeholder={
                        change.status === 'Under Analysis' && proposePerm.allowed
                          ? `Add your rationale to propose this plan as ${normRole}...`
                          : isWaitingForMyApproval || canActiveRoleEscalate
                            ? `Add your sign-off note as ${normRole}...`
                            : `Switch role to ${nextPendingRole ?? 'next owner'} in the top bar to sign off...`
                      }
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-sm text-[var(--text)] placeholder-[var(--text-3)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    {decisionError && (
                      <InlineNotice variant="warning" message={decisionError} />
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-3">
                        {change.status === 'Under Analysis' && !isEscalation ? (
                          proposePerm.allowed ? (
                            <button
                              type="button"
                              onClick={submitProposal}
                              className="ct-btn-primary"
                            >
                              <span>Propose plan for sign-off</span>
                            </button>
                          ) : (
                            <LockWobbleHint
                              label="Propose plan"
                              reason={proposePerm.reason}
                            />
                          )
                        ) : !isEscalation ? (
                          isWaitingForMyApproval ? (
                            <button
                              type="button"
                              onClick={() => submitDecision('approve')}
                              className="ct-btn-primary"
                            >
                              <span>Approve plan</span>
                            </button>
                          ) : (
                            <LockWobbleHint
                              label="Approve plan"
                              reason={
                                fourEyes.blocked
                                  ? fourEyes.reason
                                  : !approvePerm.allowed
                                    ? approvePerm.reason
                                    : `Waiting for ${nextPendingRole ?? 'previous approver'} to sign off first.`
                              }
                            />
                          )
                        ) : canActiveRoleEscalate ? (
                          <button
                            type="button"
                            onClick={() => submitDecision('escalate')}
                            className="ct-btn-primary"
                          >
                            <span>Record formal escalation</span>
                          </button>
                        ) : (
                          <LockWobbleHint
                            label="Record formal escalation"
                            reason={`Only ${recommendation.escalation?.requiredOwners.join(' & ') ?? 'Supply Chain Manager'} can record this escalation.`}
                          />
                        )}

                        {change.status !== 'Under Analysis' && (
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              aria-label="Send back to role"
                              disabled={!isWaitingForMyApproval}
                              value={reviseTargetRole}
                              onChange={(e) =>
                                setReviseTargetRole(e.target.value as WorkspaceRole)
                              }
                              className="h-11 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 text-xs text-[var(--text)] disabled:opacity-40 focus:border-[var(--accent)] focus:outline-none"
                            >
                              <option value="Planner">Return to Planner</option>
                              <option value="Buyer">Return to Buyer</option>
                              <option value="Engineer">Return to Engineer</option>
                            </select>

                            <button
                              type="button"
                              disabled={!isWaitingForMyApproval}
                              onClick={() => submitDecision('revise')}
                              className="ct-btn-ghost h-11 px-4 text-sm"
                            >
                              Request changes
                            </button>
                          </div>
                        )}
                      </div>

                      {change.status !== 'Under Analysis' && (
                        <button
                          type="button"
                          disabled={!isWaitingForMyApproval}
                          onClick={() => submitDecision('reject')}
                          className="text-sm font-semibold text-[var(--risk-text)] hover:underline disabled:opacity-40"
                        >
                          Reject
                        </button>
                      )}
                    </div>
                  </div>
                </>
              )}
            </section>

            {/* Collapsed Rules & Evidence Accordion */}
            <Disclosure
              title="Show rules & evidence"
              subtitle="Detailed rules checked, rule IDs, and data provenance"
              rightText={`${recommendation.firedRules.length} rules`}
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 pb-1">
                  <span className="text-xs text-[var(--text-2)]">Source provenance:</span>
                  <ProvenanceChip
                    citationId={isCustomData ? 'custom_user_data' : 'illustrative_scenario'}
                    onOpenCitation={onOpenCitation}
                  />
                  <ProvenanceChip citationId="usaid_scms" onOpenCitation={onOpenCitation} />
                  {uploadedMendeleyBom && (
                    <ProvenanceChip citationId="mendeley_bom" onOpenCitation={onOpenCitation} />
                  )}
                </div>
                <div className="divide-y divide-[var(--border)]">
                  {recommendation.firedRules.map((rule) => (
                    <div key={rule.ruleId} className="py-3 first:pt-0 last:pb-0 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text)]">{rule.name}</span>
                        <span className="font-mono text-[11px] text-[var(--text-3)]">
                          {rule.ruleId}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-[var(--text-2)]">
                        {rule.inputsSummary}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </Disclosure>

            {/* Collapsed Supplier Notice Email Accordion */}
            <Disclosure
              title="Supplier notice email"
              subtitle="Editable draft included in the decision pack PDF"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  {emailSource === 'ai' ? (
                    <AiBadge />
                  ) : emailSource === 'saved' ? (
                    <AiBadge label="AI-assisted (saved)" />
                  ) : (
                    <span className="text-xs text-[var(--text-2)]">Template draft</span>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleRegenerateEmail()}
                    disabled={emailLoading}
                    className="ct-btn-ghost h-8 px-3 text-xs"
                  >
                    {emailLoading ? <AiThinkingDots label="Drafting" /> : 'Draft with AI'}
                  </button>
                </div>

                {emailError && (
                  <AiNotice
                    error={emailError}
                    onRetry={() => void handleRegenerateEmail()}
                    onOpenSettings={onOpenSettings}
                  />
                )}

                <textarea
                  rows={7}
                  value={emailDraft}
                  onChange={(e) => setEmailDraft(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3.5 font-mono text-xs leading-relaxed text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </Disclosure>
          </div>
        )}
      </div>
    </div>
  );
}
