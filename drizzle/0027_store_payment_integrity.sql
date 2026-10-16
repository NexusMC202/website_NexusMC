-- Additive settlement fencing; no historical grants, balances or statuses rewritten.
ALTER TABLE orders ADD COLUMN settlement_token TEXT;
ALTER TABLE subscriptions ADD COLUMN source_order_id TEXT REFERENCES orders(id);
CREATE UNIQUE INDEX idx_subscription_source_order ON subscriptions(source_order_id) WHERE source_order_id IS NOT NULL;
