-- Only customer registration creates credentials. A matching existing account,
-- including an imported staff account, cannot be claimed by registering again.
CREATE TABLE commerce.password_credentials (
  account_id uniqueidentifier PRIMARY KEY REFERENCES commerce.accounts(id),
  encoded_password varchar(255) NOT NULL,
  changed_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE commerce.access_sessions (
  token_digest binary(32) PRIMARY KEY,
  account_id uniqueidentifier NOT NULL REFERENCES commerce.accounts(id),
  expires_at datetime2(3) NOT NULL
);
CREATE INDEX sessions_by_expiry ON commerce.access_sessions (expires_at);
CREATE INDEX sessions_by_account ON commerce.access_sessions (account_id);

CREATE TABLE commerce.auth_windows (
  bucket binary(32) PRIMARY KEY,
  ends_at datetime2(3) NOT NULL,
  attempts int NOT NULL
);
CREATE INDEX auth_windows_by_expiry ON commerce.auth_windows (ends_at);
GO

-- Share rate limits across API processes. Each counter has a fixed one-minute window.
CREATE PROCEDURE commerce.TakeAuthAttempt @bucket binary(32), @maximum int
AS
BEGIN
  SET NOCOUNT, XACT_ABORT ON;
  DECLARE @now datetime2(3) = SYSUTCDATETIME(), @attempts int, @ends datetime2(3);
  DELETE TOP (32) FROM commerce.auth_windows WHERE ends_at < DATEADD(minute,-1,@now);
  BEGIN TRANSACTION;
  SELECT @attempts = attempts, @ends = ends_at FROM commerce.auth_windows WITH (UPDLOCK,HOLDLOCK)
    WHERE bucket = @bucket;
  IF @attempts IS NULL
    INSERT commerce.auth_windows (bucket,ends_at,attempts) VALUES (@bucket,DATEADD(minute,1,@now),1);
  ELSE IF @ends <= @now
    UPDATE commerce.auth_windows SET ends_at = DATEADD(minute,1,@now), attempts = 1 WHERE bucket = @bucket;
  ELSE IF @attempts < @maximum
    UPDATE commerce.auth_windows SET attempts = attempts + 1 WHERE bucket = @bucket;
  ELSE
  BEGIN
    COMMIT;
    SELECT 0 AS allowed;
    RETURN;
  END;
  COMMIT;
  SELECT 1 AS allowed;
END;
GO

CREATE PROCEDURE commerce.RegisterCustomer
  @email nvarchar(320), @display_name nvarchar(128), @encoded_password varchar(255)
AS
BEGIN
  SET NOCOUNT, XACT_ABORT ON;
  DECLARE @id uniqueidentifier = NEWID();
  BEGIN TRANSACTION;
  IF NOT EXISTS (SELECT 1 FROM commerce.accounts WITH (UPDLOCK,HOLDLOCK)
                 WHERE email_key = LOWER(TRIM(@email)))
  BEGIN
    INSERT commerce.accounts (id,email,display_name) VALUES (@id,LOWER(TRIM(@email)),@display_name);
    INSERT commerce.password_credentials (account_id,encoded_password) VALUES (@id,@encoded_password);
  END;
  COMMIT;
END;
GO

CREATE PROCEDURE commerce.FindLogin @email nvarchar(320)
AS
BEGIN
  SET NOCOUNT ON;
  SELECT a.id,c.encoded_password FROM commerce.accounts a
    JOIN commerce.password_credentials c ON a.id = c.account_id
    WHERE a.email_key = LOWER(TRIM(@email)) AND a.disabled_at IS NULL;
END;
GO

CREATE PROCEDURE commerce.IssueSession
  @account_id uniqueidentifier, @token_digest binary(32), @lifetime_seconds int
AS
BEGIN
  SET NOCOUNT, XACT_ABORT ON;
  IF @lifetime_seconds NOT BETWEEN 1 AND 1800 THROW 51001, 'Invalid session duration.', 1;
  DECLARE @now datetime2(3) = SYSUTCDATETIME();
  DELETE TOP (64) FROM commerce.access_sessions WHERE expires_at <= @now;
  INSERT commerce.access_sessions (token_digest,account_id,expires_at)
    SELECT @token_digest,id,DATEADD(second,@lifetime_seconds,@now)
    FROM commerce.accounts WHERE id = @account_id AND disabled_at IS NULL;
  SELECT @@ROWCOUNT AS issued;
END;
GO

CREATE PROCEDURE commerce.ResolveSession @token_digest binary(32)
AS
BEGIN
  SET NOCOUNT ON;
  SELECT a.id,a.email,a.display_name FROM commerce.access_sessions s
    JOIN commerce.accounts a ON a.id = s.account_id
    WHERE s.token_digest = @token_digest AND s.expires_at > SYSUTCDATETIME()
      AND a.disabled_at IS NULL;
END;
GO

CREATE PROCEDURE commerce.RevokeSession @token_digest binary(32)
AS
BEGIN
  SET NOCOUNT ON;
  DELETE FROM commerce.access_sessions WHERE token_digest = @token_digest;
END;
GO

-- A disabled account must not regain old sessions if reactivated.
CREATE TRIGGER commerce.invalidate_sessions ON commerce.accounts AFTER UPDATE AS
BEGIN
  SET NOCOUNT ON;
  IF UPDATE(disabled_at)
    DELETE s FROM commerce.access_sessions s JOIN inserted i ON s.account_id = i.id
      WHERE i.disabled_at IS NOT NULL;
END;
GO
CREATE ROLE bytebay_auth;
GRANT EXECUTE ON OBJECT::commerce.TakeAuthAttempt TO bytebay_auth;
GRANT EXECUTE ON OBJECT::commerce.RegisterCustomer TO bytebay_auth;
GRANT EXECUTE ON OBJECT::commerce.FindLogin TO bytebay_auth;
GRANT EXECUTE ON OBJECT::commerce.IssueSession TO bytebay_auth;
GRANT EXECUTE ON OBJECT::commerce.ResolveSession TO bytebay_auth;
GRANT EXECUTE ON OBJECT::commerce.RevokeSession TO bytebay_auth;
