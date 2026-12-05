import type { ColumnType, Generated } from 'kysely';
import type { Unit, UserRole, WorkflowState, WorkflowType } from '@vanimunim/shared';

export type Int8Column = ColumnType<string | number, string | number, string | number>;
export type NumericColumn = ColumnType<string, string | number, string | number>;
export type TimestampColumn = ColumnType<Date | string, Date | string | undefined, Date | string>;
export type JsonColumn<T = unknown> = ColumnType<T, string | T, string | T>;

export interface MerchantsTable {
  id: string;
  name: string;
  default_lang: string;
  created_at: TimestampColumn;
}

export interface UsersTable {
  id: string;
  merchant_id: string;
  name: string;
  role: UserRole;
  pin_hash: string;
  created_at: TimestampColumn;
}

export interface CustomersTable {
  id: string;
  merchant_id: string;
  display_name: string;
  preferred_lang: string;
  credit_limit_paise: Int8Column;
  balance_paise: Int8Column;
  phone_hash: string;
  created_at: TimestampColumn;
}

export interface CustomerAliasesTable {
  id: string;
  merchant_id: string;
  customer_id: string;
  alias: string;
  alias_norm: string;
  script: 'latin' | 'devanagari' | 'tamil';
  lang: string;
}

export interface ItemsTable {
  id: string;
  merchant_id: string;
  sku: string;
  display_name: string;
  unit: Unit;
  unit_price_paise: Int8Column;
  reorder_level: NumericColumn;
  created_at: TimestampColumn;
}

export interface ItemAliasesTable {
  id: string;
  merchant_id: string;
  item_id: string;
  alias: string;
  alias_norm: string;
  script: 'latin' | 'devanagari' | 'tamil';
  lang: string;
}

export interface StockLevelsTable {
  merchant_id: string;
  item_id: string;
  qty: NumericColumn;
  updated_at: TimestampColumn;
}

export interface WorkflowsTable {
  id: string;
  merchant_id: string;
  session_id: string;
  created_by_user_id: string;
  type: WorkflowType;
  state: WorkflowState;
  customer_id: string | null;
  total_paise: Int8Column;
  proposal_json: JsonColumn<Record<string, unknown>>;
  readback_text: string | null;
  readback_delivered_at: TimestampColumn | null;
  created_at: TimestampColumn;
  committed_at: TimestampColumn | null;
  reversed_at: TimestampColumn | null;
  expires_at: TimestampColumn | null;
}

export interface WorkflowStepsTable {
  id: string;
  workflow_id: string;
  seq: number;
  actor_type: 'AGENT' | 'SYSTEM' | 'HUMAN';
  actor_id: string;
  action: string;
  detail_json: JsonColumn<Record<string, unknown>>;
  duration_ms: number;
  is_exception: boolean;
  created_at: TimestampColumn;
}

export interface LedgerEntriesTable {
  id: string;
  merchant_id: string;
  customer_id: string;
  workflow_id: string;
  entry_type: 'CREDIT_SALE' | 'PAYMENT_RECEIVED' | 'REVERSAL';
  amount_paise: Int8Column;
  note: string | null;
  created_at: TimestampColumn;
}

export interface StockMovementsTable {
  id: string;
  merchant_id: string;
  item_id: string;
  workflow_id: string;
  delta: NumericColumn;
  reason: string;
  created_at: TimestampColumn;
}

export interface ApprovalsTable {
  id: string;
  merchant_id: string;
  workflow_id: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  requested_by: string;
  decided_by: string | null;
  decision_note: string | null;
  created_at: TimestampColumn;
  decided_at: TimestampColumn | null;
}

export interface IdempotencyKeysTable {
  merchant_id: string;
  idempotency_key: string;
  operation: string;
  result_json: JsonColumn<Record<string, unknown>>;
  created_at: TimestampColumn;
  expires_at: TimestampColumn;
}

export interface UsageMetricsTable {
  id: string;
  merchant_id: string;
  session_id: string;
  audio_seconds: NumericColumn;
  input_tokens: number;
  output_tokens: number;
  estimated_cost_usd_micros: Int8Column;
  recorded_at: TimestampColumn;
}

export interface SchemaMigrationsTable {
  version: string;
  applied_at: Generated<Date>;
}

export interface Database {
  schema_migrations: SchemaMigrationsTable;
  merchants: MerchantsTable;
  users: UsersTable;
  customers: CustomersTable;
  customer_aliases: CustomerAliasesTable;
  items: ItemsTable;
  item_aliases: ItemAliasesTable;
  stock_levels: StockLevelsTable;
  workflows: WorkflowsTable;
  workflow_steps: WorkflowStepsTable;
  ledger_entries: LedgerEntriesTable;
  stock_movements: StockMovementsTable;
  approvals: ApprovalsTable;
  idempotency_keys: IdempotencyKeysTable;
  usage_metrics: UsageMetricsTable;
}
