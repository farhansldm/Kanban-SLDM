CREATE TABLE password_credentials (
  person_id TEXT PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
  verifier TEXT NOT NULL
);
CREATE TABLE password_codes (
  person_id TEXT PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
  digest TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL
);
CREATE TRIGGER clear_password_code AFTER UPDATE OF status,role ON people
WHEN NEW.status='inactive' OR OLD.role!=NEW.role
BEGIN
  DELETE FROM password_codes WHERE person_id=NEW.id;
END;
