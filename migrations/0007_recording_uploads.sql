CREATE TABLE meeting_recording_uploads (meeting_id TEXT PRIMARY KEY, upload_id TEXT NOT NULL, object_key TEXT NOT NULL, size_bytes INTEGER NOT NULL, completed INTEGER NOT NULL DEFAULT 0);
