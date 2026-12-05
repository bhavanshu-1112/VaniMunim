import { z } from 'zod';
import { DomainErrorCodeSchema, LanguageHintSchema, UserRoleSchema } from './primitives.js';
import { ProposalSnapshotSchema } from './tools.js';

export const AgentStatusSchema = z.enum([
  'IDLE',
  'LISTENING',
  'THINKING',
  'SPEAKING',
  'AWAITING_CONFIRMATION',
  'AWAITING_APPROVAL',
  'RECONNECTING',
  'ERROR',
]);
export type AgentStatus = z.infer<typeof AgentStatusSchema>;

export const TimelineStepEventSchema = z.object({
  id: z.string(),
  workflowId: z.string(),
  actorType: z.enum(['AGENT', 'SYSTEM', 'HUMAN']),
  actorId: z.string(),
  action: z.string(),
  durationMs: z.number().int(),
  isException: z.boolean(),
  timestampIso: z.string(),
  detail: z.string().optional(),
});
export type TimelineStepEvent = z.infer<typeof TimelineStepEventSchema>;

export const ClientWsMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('audio_chunk'),
    dataBase64: z.string().max(65_536),
    seq: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('audio_end'),
  }),
  z.object({
    type: z.literal('text_input'),
    text: z.string().trim().min(1).max(500),
    langHint: LanguageHintSchema.optional(),
  }),
  z.object({
    type: z.literal('tap_confirm'),
    proposalId: z.string().trim().min(1).max(80),
  }),
  z.object({
    type: z.literal('tap_cancel'),
    proposalId: z.string().trim().min(1).max(80),
  }),
  z.object({
    type: z.literal('tap_undo'),
    workflowId: z.string().trim().min(1).max(80).optional(),
  }),
  z.object({
    type: z.literal('resume_session'),
    previousSessionId: z.string().trim().min(1).max(80),
  }),
  z.object({
    type: z.literal('ping'),
    clientTsMs: z.number(),
  }),
]);
export type ClientWsMessage = z.infer<typeof ClientWsMessageSchema>;

export const ServerWsEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('session_ready'),
    sessionId: z.string(),
    role: UserRoleSchema,
    resumedFrom: z.string().optional(),
    adapterMode: z.enum(['vertex', 'api_key', 'scripted']),
  }),
  z.object({
    type: z.literal('agent_status'),
    status: AgentStatusSchema,
  }),
  z.object({
    type: z.literal('transcript'),
    speaker: z.enum(['user', 'agent']),
    text: z.string(),
    isFinal: z.boolean(),
    langHint: LanguageHintSchema.optional(),
    timestampMs: z.number(),
  }),
  z.object({
    type: z.literal('audio_chunk'),
    dataBase64: z.string(),
    sampleRateHz: z.number().int(),
    turnEpoch: z.number().int(),
  }),
  z.object({
    type: z.literal('interrupted'),
    turnEpoch: z.number().int(),
  }),
  z.object({
    type: z.literal('proposal_updated'),
    proposal: ProposalSnapshotSchema.nullable(),
  }),
  z.object({
    type: z.literal('timeline_step'),
    step: TimelineStepEventSchema,
  }),
  z.object({
    type: z.literal('latency_metric'),
    responseLatencyMs: z.number().nonnegative().optional(),
    serverOverheadMs: z.number().nonnegative(),
    toolLatencyMs: z.number().nonnegative().optional(),
    p50ResponseMs: z.number().nonnegative().optional(),
  }),
  z.object({
    type: z.literal('approval_outcome'),
    workflowId: z.string(),
    status: z.enum(['APPROVED', 'REJECTED']),
    announcement: z.string(),
  }),
  z.object({
    type: z.literal('error'),
    code: DomainErrorCodeSchema,
    message: z.string(),
    speakable: z.string(),
  }),
  z.object({
    type: z.literal('pong'),
    clientTsMs: z.number(),
    serverTsMs: z.number(),
  }),
]);
export type ServerWsEvent = z.infer<typeof ServerWsEventSchema>;
