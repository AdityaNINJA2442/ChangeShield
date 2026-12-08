export type ChangeStatus =
  | 'Draft'
  | 'Under Analysis'
  | 'Awaiting Approval'
  | 'Approved'
  | 'Rejected'
  | 'Escalated';

export type LegacyUserRole =
  | 'Planner'
  | 'Engineering Approver'
  | 'Procurement Approver'
  | 'Finance Approver';

export type WorkspaceRole =
  | 'Planner'
  | 'Engineer'
  | 'Buyer'
  | 'Supply Chain Manager'
  | 'Finance'
  | 'Quality'
  | 'Admin';

export type UserRole = LegacyUserRole | WorkspaceRole;

export type EffectivityMode = 'HardDate' | 'UseUp';

export type POStatus = 'InTransit' | 'Firm' | 'Open' | 'Cancelled';

export type POActionType =
  | 'keep'
  | 'cancel'
  | 'push_out_7d'
  | 'push_out_14d'
  | 'reduce_50pct';

export type ApprovalStatus = 'Approved' | 'Conditional' | 'Restricted';

export type RiskLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export type DispositionOption =
  | 'return_to_vendor'
  | 'service_spares'
  | 'rework'
  | 'scrap';

export interface ApprovalStep {
  role: UserRole;
  status: 'Pending' | 'Approved' | 'Rejected' | 'RevisionRequested';
  actor?: string;
  timestamp?: string;
  reason?: string;
}

export interface EngineeringChange {
  id: string;
  title: string;
  oldPartId: string;
  newPartId: string;
  targetProductId: string;
  reason: string;
  mandatory: boolean;
  proposedEffectiveDate: string; // YYYY-MM-DD
  shiftMinDays: number;
  shiftMaxDays: number;
  owner: string;
  status: ChangeStatus;
  effectivityMode: EffectivityMode;
  maxUseUpDate?: string;
  createdAt: string;
  approvals: ApprovalStep[];
  proposedByRole?: WorkspaceRole;
  proposedByActor?: string;
  decisionNote?: string;
}

export interface Part {
  id: string;
  name: string;
  uom: string;
  unitCost: number;
  category: string;
  isServiceSpareEligible: boolean;
}

export interface Product {
  id: string;
  name: string;
  family: string;
  plant: string;
}

export interface BOMLine {
  id: string;
  parentProductId: string;
  parentAssemblyName: string;
  level: number; // 1 = top-level BOM, 2 = subassembly child
  partId: string;
  qtyPer: number;
}

export interface Inventory {
  id: string;
  partId: string;
  location: string;
  qty: number;
  asOfDate: string;
}

export interface Demand {
  id: string;
  productId: string;
  partId?: string; // direct part demand when isServiceSpare = true
  dailyQty: number;
  isServiceSpare: boolean;
  description: string;
}

export interface PurchaseOrder {
  id: string;
  partId: string;
  supplierId: string;
  qty: number;
  dueDate: string; // YYYY-MM-DD
  status: POStatus;
  cancellable: boolean;
  cancellationNoticeDays: number;
  cancellationFeePct: number;
  unitPrice: number;
}

export interface Supplier {
  id: string;
  name: string;
  region: string;
  tier: string;
  onTimeScore: number;
}

export interface SupplierPart {
  id: string;
  supplierId: string;
  partId: string;
  leadTimeMinDays: number;
  leadTimeModeDays: number;
  leadTimeMaxDays: number;
  weeklyCapacity: number;
  unitPrice: number;
  approvalStatus: ApprovalStatus;
  priceDeltaPct: number;
}

export interface DispositionConfig {
  return_to_vendor: number;
  service_spares: number;
  rework: number;
  scrap: number;
}

export interface Assumptions {
  planningDate: string; // YYYY-MM-DD
  horizonDays: number;
  workingDaysMonSat: boolean;
  carryingCostFactor: number;
  shortagePenaltyPerUnit: number;
  expediteCostPerDay: number;
  postHorizonReuseWorkingDays: number;
  onTimeProbabilityThreshold: number;
  dispositionRecoveryPct: DispositionConfig;
}

export interface WhatIfOverrides {
  supplierSlipDays?: Record<string, number>;
  demandMultiplierPct?: number; // e.g., 15 means +15%
  forcedCancelledPoIds?: string[];
  label?: string;
}

export interface ScenarioConfig {
  effectiveDate: string;
  effectivityMode: EffectivityMode;
  poActions: Record<string, POActionType>;
  expediteNewPoDays: number;
  altSupplierOrderQty: number;
  altSupplierId?: string;
  dispositionOption: DispositionOption;
  whatIfOverrides?: WhatIfOverrides;
}

export interface DailySimRow {
  dayIndex: number;
  date: string;
  isWorkingDay: boolean;
  oldOpening: number;
  oldReceipts: number;
  oldTargetConsumption: number;
  oldReuseConsumption: number;
  oldShortage: number;
  oldEnding: number;
  newOpening: number;
  newReceipts: number;
  newConsumption: number;
  newShortage: number;
  newEnding: number;
  cumulativeExcessOld: number;
}

export interface ReuseConsumerSlice {
  label: string;
  qty: number;
  type: 'other_product' | 'service_spares' | 'post_horizon' | 'stranded';
}

export interface ReuseBreakdown {
  grossOldPoolFromE: number;
  oldEndingAtHorizon: number;
  grossExposureRs: number;
  reusableOtherProductsInHorizon: number;
  reusableSparesInHorizon: number;
  eligiblePostHorizonReuse: number;
  trulyStrandedQty: number;
  trulyStrandedExposureRs: number;
  dispositionRecoveryRs: number;
  netExposureAfterDispositionRs: number;
  byConsumer: ReuseConsumerSlice[];
}

export interface RuleTrigger {
  ruleId: string;
  name: string;
  condition: string;
  inputsSummary: string;
  severity: 'info' | 'warning' | 'critical' | 'blocker';
  triggered: boolean;
  hardConstraint: boolean;
}

export interface CostBreakdown {
  strandedCarryingCostRs: number;
  shortagePenaltyRs: number;
  procurementPremiumRs: number;
  cancellationFeesRs: number;
  expediteCostRs: number;
  dispositionRecoveryRs: number;
  totalCostRs: number;
}

export interface MonteCarloBin {
  days: number;
  dateLabel: string;
  count: number;
  pct: number;
  isLate: boolean;
}

export interface MonteCarloResult {
  runs: number;
  seed: number;
  supplierId: string;
  supplierName: string;
  p50ArrivalDate: string;
  p90ArrivalDate: string;
  meanLeadTimeDays: number;
  onTimeProbability: number; // 0..1
  neededByDate: string;
  histogram: MonteCarloBin[];
  singleSourceExposure: boolean;
}

export interface ScenarioResult {
  id: string;
  name: string;
  config: ScenarioConfig;
  dailyRows: DailySimRow[];
  totalNewShortage: number;
  totalOldShortage: number;
  totalShortageUnits: number;
  reuse: ReuseBreakdown;
  totalCost: number;
  costBreakdown: CostBreakdown;
  feasible: boolean;
  violatedConstraints: RuleTrigger[];
  firedRules: RuleTrigger[];
  riskLevel: RiskLevel;
  monteCarlo: MonteCarloResult;
}

export interface EscalationReport {
  required: boolean;
  conflictingConstraints: RuleTrigger[];
  nearestFeasiblePlan: ScenarioResult;
  requiredOwners: UserRole[];
  summary: string;
}

export interface Recommendation {
  changeId: string;
  baseline: ScenarioResult;
  recommended: ScenarioResult | null;
  escalation: EscalationReport | null;
  deltas: {
    shortageUnitsAvoided: number;
    exposureReducedRs: number;
    totalCostSavedRs: number;
  };
  firedRules: RuleTrigger[];
  reasons: string[];
  requiredOwner: UserRole;
  riskLevel: RiskLevel;
  dataQualityScore: number;
  dataQualityIssues: DataQualityIssue[];
  generatedAt: string;
}

export interface DelayCurvePoint {
  date: string;
  shortLabel: string;
  offsetDays: number;
  strandedCostRs: number;
  shortageCostRs: number;
  netActionCostRs: number;
  totalCostRs: number;
  shortageUnits: number;
  trulyStrandedQty: number;
  feasible: boolean;
  isOriginal: boolean;
  isOptimum: boolean;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  changeId: string;
  actor: string;
  role: UserRole;
  category: 'decision' | 'scenario' | 'data' | 'ai' | 'task' | 'auth';
  action: string;
  beforeState?: string;
  afterState?: string;
  outcome: string;
  reason?: string;
  aiMeta?: {
    purpose: string;
    success: boolean;
    groundingPassed?: boolean;
    promptSummary?: string;
    fallbackUsed?: boolean;
  };
}

export interface DataQualityIssue {
  id: string;
  severity: 'error' | 'warning';
  dataset: string;
  recordId: string;
  field: string;
  message: string;
}

export interface DataQualityReport {
  score: number;
  issues: DataQualityIssue[];
  checkedRecords: number;
}

export interface WorkspaceDataset {
  changes: EngineeringChange[];
  parts: Part[];
  products: Product[];
  bomLines: BOMLine[];
  inventory: Inventory[];
  demands: Demand[];
  purchaseOrders: PurchaseOrder[];
  suppliers: Supplier[];
  supplierParts: SupplierPart[];
  assumptions: Assumptions;
}

export interface PinnedScenario {
  id: string;
  changeId: string;
  label: string;
  config: ScenarioConfig;
  createdAt: string;
}

export type TaskStatus = 'To do' | 'In progress' | 'Done' | 'Blocked';

export type AppRouteTab =
  | 'mywork'
  | 'command'
  | 'intake'
  | 'impact'
  | 'lab'
  | 'suppliers'
  | 'approval'
  | 'audit'
  | 'roadmap'
  | 'sources';

export type ProvenanceLevel = 'Published' | 'Calibrated' | 'Illustrative';

export interface VendorDelayStat {
  vendor: string;
  sampleSize: number;
  p50DelayDays: number;
  p90DelayDays: number;
}

export interface UploadedMendeleyBomMeta {
  fileName: string;
  rowCount: number;
  uploadedAt: string;
}

export interface WorkflowTask {
  id: string;
  changeId: string;
  stepOrder: number;
  title: string;
  description: string;
  ownerRole: WorkspaceRole;
  ownerName: string;
  dueDate: string; // YYYY-MM-DD
  status: TaskStatus;
  targetTab: AppRouteTab;
  dependsOnTaskId?: string;
  optionalWaived?: boolean;
  completionNote?: string;
  completedAt?: string;
  completedBy?: string;
}

export interface AppNotification {
  id: string;
  recipientRole: WorkspaceRole;
  title: string;
  body: string;
  kind: 'task_assigned' | 'plan_approved' | 'plan_rejected' | 'revision_requested' | 'escalation';
  changeId: string;
  targetTab: AppRouteTab;
  createdAt: string;
  read: boolean;
}

export interface DemoUser {
  role: WorkspaceRole;
  email: string;
  name: string;
  title: string;
  avatar: string;
  summary: string;
}

export interface UserSession {
  email: string;
  name: string;
  title: string;
  role: WorkspaceRole;
  avatar: string;
  rememberMe: boolean;
  signedInAt: string;
  lastActiveAt: number;
}
