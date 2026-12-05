import { z } from 'zod';

export const APP_NAME = 'VaniMunim';

export const UserRoleSchema = z.enum(['shopkeeper', 'owner']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const WorkflowStateSchema = z.enum([
  'DRAFT',
  'AWAITING_CLARIFICATION',
  'AWAITING_CONFIRMATION',
  'CANCELLED',
  'AWAITING_APPROVAL',
  'COMMITTED',
  'REJECTED',
  'EXPIRED',
  'REVERSED',
]);
export type WorkflowState = z.infer<typeof WorkflowStateSchema>;
