ALTER TABLE meetings ADD COLUMN bot_failure_reason TEXT CHECK (bot_failure_reason IN ('includedMeetingMinutesReached'));
