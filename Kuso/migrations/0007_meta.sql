-- Small key/value table for server bookkeeping (e.g. which OWNER_PASSWORD the stored owner hash was last synced from).
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
