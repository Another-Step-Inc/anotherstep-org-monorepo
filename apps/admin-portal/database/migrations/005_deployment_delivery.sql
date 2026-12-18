CREATE TABLE change_request_deployments (
  change_request_id UUID PRIMARY KEY REFERENCES change_requests(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'delivered', 'failed', 'not_configured')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_http_status INTEGER,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
