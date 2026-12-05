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

export const WorkflowTypeSchema = z.enum([
  'CREDIT_SALE',
  'PAYMENT_RECEIVED',
  'STOCK_UPDATE',
  'MULTI_ACTION',
  'UNDO',
]);
export type WorkflowType = z.infer<typeof WorkflowTypeSchema>;

export const UnitSchema = z.enum(['kg', 'litre', 'packet', 'dozen', 'piece']);
export type Unit = z.infer<typeof UnitSchema>;

export const LanguageHintSchema = z.enum(['en', 'hi', 'hinglish', 'ta', 'tanglish']);
export type LanguageHint = z.infer<typeof LanguageHintSchema>;

export const DomainErrorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'CONFIRMATION_NOT_VERIFIED',
  'INSUFFICIENT_STOCK',
  'CREDIT_LIMIT_EXCEEDED',
  'DUPLICATE_TRANSACTION',
  'AMBIGUOUS_ENTITY',
  'ENTITY_NOT_FOUND',
  'INVALID_STATE_TRANSITION',
  'UNDO_WINDOW_EXPIRED',
  'APPROVAL_REQUIRED',
  'CAP_EXCEEDED',
  'RATE_LIMITED',
  'SPEND_CAP_REACHED',
  'INTERNAL_ERROR',
]);
export type DomainErrorCode = z.infer<typeof DomainErrorCodeSchema>;
