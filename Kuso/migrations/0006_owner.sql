-- The web proxy (Scramjet) is only for accounts that have this flag. It can only be set by the server (see OWNER_USERNAME), never through the API.
ALTER TABLE users ADD COLUMN can_proxy INTEGER NOT NULL DEFAULT 0;
