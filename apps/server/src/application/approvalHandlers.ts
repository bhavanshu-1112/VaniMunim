import { DomainError, formatINR } from '../domain/index.js';
import type { CommitDeps } from './commitHandlers.js';
import { executeConfirmedWrite } from './commitHandlers.js';
import { assertOwnerRole } from './rbac.js';

export async function ownerDecideApproval(
  deps: CommitDeps,
  params: {
    merchantId: string;
    approvalId: string;
    actorUserId: string;
    actorRole: 'shopkeeper' | 'owner';
    decision: 'APPROVED' | 'REJECTED';
    note?: string;
  },
): Promise<{
  workflowId: string;
  sessionId: string;
  status: 'APPROVED' | 'REJECTED';
  announcement: string;
}> {
  assertOwnerRole(params.actorRole);

  if (params.decision === 'REJECTED') {
    const apr = await deps.aprRepo.markRejected({
      merchantId: params.merchantId,
      approvalId: params.approvalId,
      decidedBy: params.actorUserId,
      decisionNote: params.note,
    });
    const wf = await deps.workflows.getById(params.merchantId, apr.workflowId);
    await deps.workflows.appendStep({
      workflowId: apr.workflowId,
      actorType: 'HUMAN',
      actorId: params.actorUserId,
      action: 'OWNER_REJECTED',
      detailJson: { note: params.note ?? '' },
      isException: true,
    });
    return {
      workflowId: apr.workflowId,
      sessionId: wf?.sessionId ?? '',
      status: 'REJECTED',
      announcement: 'Malik ne yeh udhaar entry reject kar di hai.',
    };
  }

  const pending = await deps.aprRepo.listPending(params.merchantId);
  const aprTarget = pending.find((a) => a.id === params.approvalId);
  if (!aprTarget) {
    throw new DomainError({
      code: 'INVALID_STATE_TRANSITION',
      safeMessage: 'Approval is not pending.',
    });
  }
  const wf = await deps.workflows.getById(params.merchantId, aprTarget.workflowId);
  if (!wf || wf.state !== 'AWAITING_APPROVAL') {
    throw new DomainError({
      code: 'INVALID_STATE_TRANSITION',
      safeMessage: 'Workflow is not awaiting approval.',
    });
  }
  await executeConfirmedWrite(deps, wf, true);
  const apr = await deps.aprRepo.markApprovedRecord({
    merchantId: params.merchantId,
    approvalId: params.approvalId,
    decidedBy: params.actorUserId,
    decisionNote: params.note,
  });
  await deps.workflows.appendStep({
    workflowId: apr.workflowId,
    actorType: 'HUMAN',
    actorId: params.actorUserId,
    action: 'OWNER_APPROVED',
    detailJson: { note: params.note ?? '' },
  });
  return {
    workflowId: apr.workflowId,
    sessionId: wf.sessionId,
    status: 'APPROVED',
    announcement: `Malik ne entry approve kar di hai. ${formatINR(wf.totalPaise)} khate mein likh diya gaya hai.`,
  };
}
