-- Device list: when a session started and from what kind of browser (for the "Your devices" panel).
ALTER TABLE sessions ADD COLUMN created_at INTEGER;
ALTER TABLE sessions ADD COLUMN user_agent TEXT;
