CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS merchants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  default_lang TEXT NOT NULL DEFAULT 'hinglish',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('shopkeeper', 'owner')),
  pin_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  display_name TEXT NOT NULL,
  preferred_lang TEXT NOT NULL DEFAULT 'hinglish',
  credit_limit_paise BIGINT NOT NULL CHECK (credit_limit_paise >= 0),
  balance_paise BIGINT NOT NULL DEFAULT 0,
  phone_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_aliases (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  alias TEXT NOT NULL,
  alias_norm TEXT NOT NULL,
  script TEXT NOT NULL CHECK (script IN ('latin', 'devanagari', 'tamil')),
  lang TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  sku TEXT NOT NULL,
  display_name TEXT NOT NULL,
  unit TEXT NOT NULL CHECK (unit IN ('kg', 'litre', 'packet', 'dozen', 'piece')),
  unit_price_paise BIGINT NOT NULL CHECK (unit_price_paise >= 0),
  reorder_level NUMERIC(12, 3) NOT NULL DEFAULT 5.000,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (merchant_id, sku)
);

CREATE TABLE IF NOT EXISTS item_aliases (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  item_id TEXT NOT NULL REFERENCES items(id),
  alias TEXT NOT NULL,
  alias_norm TEXT NOT NULL,
  script TEXT NOT NULL CHECK (script IN ('latin', 'devanagari', 'tamil')),
  lang TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_levels (
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  item_id TEXT NOT NULL REFERENCES items(id),
  qty NUMERIC(12, 3) NOT NULL CHECK (qty >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (merchant_id, item_id)
);

CREATE TABLE IF NOT EXISTS workflows (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  session_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK (type IN ('CREDIT_SALE', 'PAYMENT_RECEIVED', 'STOCK_UPDATE', 'MULTI_ACTION', 'UNDO')),
  state TEXT NOT NULL CHECK (
    state IN (
      'DRAFT',
      'AWAITING_CLARIFICATION',
      'AWAITING_CONFIRMATION',
      'CANCELLED',
      'AWAITING_APPROVAL',
      'COMMITTED',
      'REJECTED',
      'EXPIRED',
      'REVERSED'
    )
  ),
  customer_id TEXT REFERENCES customers(id),
  total_paise BIGINT NOT NULL DEFAULT 0,
  proposal_json JSONB NOT NULL,
  readback_text TEXT,
  readback_delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  committed_at TIMESTAMPTZ,
  reversed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS workflow_steps (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL REFERENCES workflows(id),
  seq INTEGER NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('AGENT', 'SYSTEM', 'HUMAN')),
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  detail_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  is_exception BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workflow_id, seq)
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  workflow_id TEXT NOT NULL REFERENCES workflows(id),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('CREDIT_SALE', 'PAYMENT_RECEIVED', 'REVERSAL')),
  amount_paise BIGINT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  item_id TEXT NOT NULL REFERENCES items(id),
  workflow_id TEXT NOT NULL REFERENCES workflows(id),
  delta NUMERIC(12, 3) NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  workflow_id TEXT NOT NULL REFERENCES workflows(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED')),
  requested_by TEXT NOT NULL REFERENCES users(id),
  decided_by TEXT REFERENCES users(id),
  decision_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  idempotency_key TEXT NOT NULL,
  operation TEXT NOT NULL,
  result_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (merchant_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS usage_metrics (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  session_id TEXT NOT NULL,
  audio_seconds NUMERIC(10, 2) NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd_micros BIGINT NOT NULL DEFAULT 0,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Hot query & trigram indexes
CREATE INDEX IF NOT EXISTS idx_users_merchant ON users (merchant_id);
CREATE INDEX IF NOT EXISTS idx_customers_merchant ON customers (merchant_id);
CREATE INDEX IF NOT EXISTS idx_customer_aliases_merchant ON customer_aliases (merchant_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_aliases_trgm ON customer_aliases USING GIN (alias_norm gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_items_merchant ON items (merchant_id);
CREATE INDEX IF NOT EXISTS idx_item_aliases_merchant ON item_aliases (merchant_id, item_id);
CREATE INDEX IF NOT EXISTS idx_item_aliases_trgm ON item_aliases USING GIN (alias_norm gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_stock_levels_merchant_item ON stock_levels (merchant_id, item_id);
CREATE INDEX IF NOT EXISTS idx_workflows_merchant_state ON workflows (merchant_id, state, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflow_steps_wf_seq ON workflow_steps (workflow_id, seq);
CREATE INDEX IF NOT EXISTS idx_ledger_merchant_cust ON ledger_entries (merchant_id, customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_workflow ON ledger_entries (workflow_id);
CREATE INDEX IF NOT EXISTS idx_stock_mov_merchant_item ON stock_movements (merchant_id, item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_approvals_merchant_status ON approvals (merchant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usage_metrics_merchant_time ON usage_metrics (merchant_id, recorded_at DESC);

-- Append-only enforcement on ledger_entries and stock_movements
CREATE OR REPLACE FUNCTION prevent_append_only_mutation() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; UPDATE and DELETE are forbidden.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ledger_append_only ON ledger_entries;
CREATE TRIGGER trg_ledger_append_only
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_stock_movements_append_only ON stock_movements;
CREATE TRIGGER trg_stock_movements_append_only
  BEFORE UPDATE OR DELETE ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();
