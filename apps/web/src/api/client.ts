import type { UserRole } from '@vanimunim/shared';

export interface AuthUser {
  userId: string;
  merchantId: string;
  role: UserRole;
  name: string;
}

export async function fetchMe(): Promise<AuthUser | null> {
  const res = await fetch('/api/auth/me', { credentials: 'include' });
  if (!res.ok) return null;
  const body = (await res.json()) as { user: AuthUser };
  return body.user;
}

export async function loginWithPin(pin: string): Promise<AuthUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pin }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'Login failed');
  }
  const body = (await res.json()) as { user: AuthUser };
  return body.user;
}

export async function logoutSession(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
}

export async function requestWsTicket(): Promise<string> {
  const res = await fetch('/api/ws-ticket', { method: 'POST', credentials: 'include' });
  if (!res.ok) {
    throw new Error('Could not obtain WebSocket ticket');
  }
  const body = (await res.json()) as { ticket: string };
  return body.ticket;
}

export function formatINRPaise(paise: number): string {
  const neg = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  const grouped = whole.toLocaleString('en-IN');
  const suffix = rem === 0 ? '' : `.${String(rem).padStart(2, '0')}`;
  return `${neg ? '-' : ''}₹${grouped}${suffix}`;
}

export function detectTextLang(text: string): 'hi' | 'ta' | 'en' {
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  return 'en';
}

export interface PendingApprovalItem {
  id: string;
  workflowId: string;
  reason: string;
  status: string;
  customerName: string;
  totalPaise: number;
  readbackText: string;
  createdAt: string;
}

export interface WorkflowListItem {
  id: string;
  type: string;
  state: string;
  totalPaise: number;
  readbackText: string | null;
  createdAt: string;
  committedAt: string | null;
}

export interface WorkflowStepItem {
  id: string;
  seq: number;
  actor_type: 'AGENT' | 'SYSTEM' | 'HUMAN';
  actor_id: string;
  action: string;
  duration_ms: number;
  is_exception: boolean;
  created_at: string;
}

export async function fetchPendingApprovals(): Promise<PendingApprovalItem[]> {
  const res = await fetch('/api/approvals', { credentials: 'include' });
  if (!res.ok) throw new Error('Failed to load approvals');
  const body = (await res.json()) as { approvals: PendingApprovalItem[] };
  return body.approvals;
}

export async function submitApprovalDecision(
  approvalId: string,
  decision: 'APPROVED' | 'REJECTED',
  note?: string,
): Promise<void> {
  const res = await fetch(`/api/approvals/${encodeURIComponent(approvalId)}/decide`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ decision, ...(note ? { note } : {}) }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(body.message ?? 'Approval decision failed');
  }
}

export async function fetchWorkflows(): Promise<WorkflowListItem[]> {
  const res = await fetch('/api/workflows', { credentials: 'include' });
  if (!res.ok) throw new Error('Failed to load workflows');
  const body = (await res.json()) as { workflows: WorkflowListItem[] };
  return body.workflows;
}

export async function fetchWorkflowSteps(workflowId: string): Promise<WorkflowStepItem[]> {
  const res = await fetch(`/api/workflows/${encodeURIComponent(workflowId)}/steps`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Failed to load workflow steps');
  const body = (await res.json()) as { steps: WorkflowStepItem[] };
  return body.steps;
}

export interface DashboardMetricsData {
  transactionsCompleted: number;
  totalWorkflows: number;
  automationRatePct: number;
  avgTimePerEntrySec: number;
  manualBaselineSec: number;
  errorsAvoided: {
    correctionsApplied: number;
    approvalsCaught: number;
    reversalsHandled: number;
    total: number;
  };
  languageMix: Record<string, number>;
  totalSpendUsd: number;
  costPerTransactionUsd: number;
  dailyLiveMinutes: number;
}

export async function fetchDashboardMetrics(): Promise<DashboardMetricsData> {
  const res = await fetch('/api/dashboard', { credentials: 'include' });
  if (!res.ok) throw new Error('Failed to load dashboard');
  const body = (await res.json()) as { metrics: DashboardMetricsData };
  return body.metrics;
}

export interface CustomerStatementData {
  customerId: string;
  displayName: string;
  preferredLang: string;
  balancePaise: number;
  creditLimitPaise: number;
  recentTxCount: number;
  shareMessage: string;
}

export interface StatementsOverviewData {
  eodSummaryText: string;
  creditTodayPaise: number;
  paymentsTodayPaise: number;
  pendingApprovalsCount: number;
  statements: CustomerStatementData[];
}

export async function fetchStatementsOverview(): Promise<StatementsOverviewData> {
  const res = await fetch('/api/statements', { credentials: 'include' });
  if (!res.ok) throw new Error('Failed to load khata statements');
  const body = (await res.json()) as { overview: StatementsOverviewData };
  return body.overview;
}
