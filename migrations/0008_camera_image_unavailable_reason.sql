ALTER TABLE meetings ADD COLUMN camera_image_unavailable_reason TEXT CHECK (camera_image_unavailable_reason IN ('fetchFailed', 'unsupportedFormat'));
