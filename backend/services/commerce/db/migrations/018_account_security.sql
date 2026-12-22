-- Existing password accounts prove mailbox ownership at their next sign-in.
-- A password reset never removes an enrolled authenticator.
ALTER TABLE commerce.password_credentials ADD
  verified_at datetime2(3) NULL,
  factor varbinary(96) NULL,
  last_step bigint NULL,
  recovery_digest binary(32) NULL;

ALTER TABLE commerce.access_sessions ADD
  mailbox_check datetime2(3) NULL,
  elevated bit NOT NULL DEFAULT 0,
  pending_factor varbinary(96) NULL,
  pending_until datetime2(3) NULL;

CREATE TABLE commerce.mail_challenges (
  account_id uniqueidentifier NOT NULL REFERENCES commerce.password_credentials(account_id),
  purpose varchar(8) NOT NULL CHECK (purpose IN ('verify','reset')),
  session_digest binary(32) NULL,
  code_digest binary(32) NOT NULL,
  expires_at datetime2(3) NOT NULL,
  attempts tinyint NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id,purpose),
  CHECK ((purpose='verify' AND session_digest IS NOT NULL) OR (purpose='reset' AND session_digest IS NULL))
);
CREATE INDEX mail_expiry ON commerce.mail_challenges(expires_at);
GO
-- Prevent a password check racing with a password reset from minting a session
-- for the superseded password.
ALTER PROCEDURE commerce.IssueSession
  @account_id uniqueidentifier,@token_digest binary(32),@lifetime_seconds int,@expected varchar(255)
AS
BEGIN
  SET NOCOUNT, XACT_ABORT ON;
  IF @lifetime_seconds NOT BETWEEN 1 AND 1800 THROW 51001,'Invalid duration.',1;
  DECLARE @now datetime2(3)=SYSUTCDATETIME();
  DELETE TOP (64) FROM commerce.access_sessions WHERE expires_at<=@now;
  BEGIN TRANSACTION;
  INSERT commerce.access_sessions(token_digest,account_id,expires_at)
    SELECT @token_digest,a.id,DATEADD(second,@lifetime_seconds,@now)
    FROM commerce.accounts a JOIN commerce.password_credentials c WITH (UPDLOCK,HOLDLOCK) ON c.account_id=a.id
    WHERE a.id=@account_id AND a.disabled_at IS NULL AND c.encoded_password COLLATE Latin1_General_100_BIN2=@expected;
  SELECT @@ROWCOUNT AS issued;
  COMMIT;
END;
GO
ALTER PROCEDURE commerce.ResolveSession @token_digest binary(32)
AS
BEGIN
  SET NOCOUNT ON;
  SELECT a.id,a.email,a.display_name,
    CAST(CASE WHEN c.verified_at IS NOT NULL THEN 1 ELSE 0 END AS bit) AS verified,
    CAST(CASE WHEN c.factor IS NOT NULL THEN 1 ELSE 0 END AS bit) AS enrolled,
    CAST(CASE WHEN s.mailbox_check>DATEADD(minute,-10,SYSUTCDATETIME()) THEN 1 ELSE 0 END AS bit) AS fresh,
    CAST(CASE WHEN s.elevated=1 AND c.factor IS NOT NULL AND c.verified_at IS NOT NULL THEN 1 ELSE 0 END AS bit) AS elevated
  FROM commerce.access_sessions s JOIN commerce.accounts a ON a.id=s.account_id
  JOIN commerce.password_credentials c ON c.account_id=a.id
  WHERE s.token_digest=@token_digest AND s.expires_at>SYSUTCDATETIME() AND a.disabled_at IS NULL;
END;
GO
-- Address changes must not carry a previous mailbox proof across accounts.
CREATE TRIGGER commerce.invalidate_mail ON commerce.accounts AFTER UPDATE AS
BEGIN
  SET NOCOUNT ON;
  IF UPDATE(email) OR UPDATE(disabled_at)
  BEGIN
    DELETE m FROM commerce.mail_challenges m JOIN inserted i ON i.id=m.account_id;
    IF UPDATE(email)
    BEGIN
      UPDATE c SET verified_at=NULL FROM commerce.password_credentials c JOIN inserted i ON i.id=c.account_id;
      DELETE s FROM commerce.access_sessions s JOIN inserted i ON i.id=s.account_id;
    END;
  END;
END;
GO
CREATE PROCEDURE commerce.StartMailChallenge
  @email nvarchar(320),@purpose varchar(8),@session binary(32),@code binary(32)
AS
BEGIN
  SET NOCOUNT, XACT_ABORT ON;
  DECLARE @id uniqueidentifier,@recipient nvarchar(320),@now datetime2(3)=SYSUTCDATETIME();
  DELETE TOP (32) FROM commerce.mail_challenges WHERE expires_at<=@now;
  BEGIN TRANSACTION;
  SELECT @id=a.id,@recipient=a.email FROM commerce.accounts a
    JOIN commerce.password_credentials c WITH (UPDLOCK,HOLDLOCK) ON c.account_id=a.id
    WHERE a.email_key=LOWER(TRIM(@email)) AND a.disabled_at IS NULL;
  IF @id IS NOT NULL AND ((@purpose='reset' AND @session IS NULL) OR
    (@purpose='verify' AND EXISTS (SELECT 1 FROM commerce.access_sessions
      WHERE account_id=@id AND token_digest=@session AND expires_at>@now)))
  BEGIN
    DELETE FROM commerce.mail_challenges WHERE account_id=@id AND purpose=@purpose;
    INSERT commerce.mail_challenges(account_id,purpose,session_digest,code_digest,expires_at)
      VALUES(@id,@purpose,@session,@code,DATEADD(minute,10,@now));
    SELECT @recipient AS recipient;
  END
  ELSE SELECT @recipient AS recipient WHERE 1=0;
  COMMIT;
END;
GO
CREATE PROCEDURE commerce.FinishMailChallenge
  @email nvarchar(320),@purpose varchar(8),@session binary(32),@code binary(32),@password varchar(255)
AS
BEGIN
  SET NOCOUNT,XACT_ABORT ON;
  DECLARE @id uniqueidentifier,@expected binary(32),@now datetime2(3)=SYSUTCDATETIME(),@ok int=0;
  BEGIN TRANSACTION;
  SELECT @id=a.id FROM commerce.accounts a
    JOIN commerce.password_credentials c WITH (UPDLOCK,HOLDLOCK) ON c.account_id=a.id
    WHERE a.email_key=LOWER(TRIM(@email)) AND a.disabled_at IS NULL;
  SELECT @expected=code_digest FROM commerce.mail_challenges WITH (UPDLOCK,HOLDLOCK)
    WHERE account_id=@id AND purpose=@purpose AND expires_at>@now AND attempts<5
      AND ((@purpose='reset' AND @session IS NULL AND @password IS NOT NULL)
        OR (@purpose='verify' AND session_digest=@session AND @password IS NULL AND EXISTS (
          SELECT 1 FROM commerce.access_sessions WHERE account_id=@id AND token_digest=@session AND expires_at>@now)));
  IF @expected IS NOT NULL AND @expected=@code
  BEGIN
    IF @purpose='reset'
    BEGIN
      UPDATE commerce.password_credentials SET encoded_password=@password,changed_at=@now,verified_at=@now
        WHERE account_id=@id;
      DELETE FROM commerce.access_sessions WHERE account_id=@id;
      DELETE FROM commerce.mail_challenges WHERE account_id=@id;
    END
    ELSE
    BEGIN
      -- No other password-only session inherits the first verification.
      IF EXISTS (SELECT 1 FROM commerce.password_credentials WHERE account_id=@id AND verified_at IS NULL)
        DELETE FROM commerce.access_sessions WHERE account_id=@id AND token_digest<>@session;
      UPDATE commerce.password_credentials SET verified_at=@now WHERE account_id=@id;
      UPDATE commerce.access_sessions SET mailbox_check=@now WHERE token_digest=@session;
      DELETE FROM commerce.mail_challenges WHERE account_id=@id AND purpose='verify';
    END;
    SET @ok=1;
  END
  ELSE IF @expected IS NOT NULL
    UPDATE commerce.mail_challenges SET attempts=attempts+1 WHERE account_id=@id AND purpose=@purpose;
  COMMIT;
  SELECT @ok AS applied;
END;
GO
-- An enrollment is bound to a password session and recent mailbox proof.
CREATE PROCEDURE commerce.StaffFactor @session binary(32),@pending varbinary(96)
AS
BEGIN
  SET NOCOUNT,XACT_ABORT ON;
  DECLARE @now datetime2(3)=SYSUTCDATETIME(),@id uniqueidentifier,@current varbinary(96);
  BEGIN TRANSACTION;
  SELECT @id=c.account_id,@current=c.factor FROM commerce.password_credentials c WITH (UPDLOCK,HOLDLOCK)
    JOIN commerce.access_sessions s ON s.account_id=c.account_id
    JOIN commerce.accounts a ON a.id=c.account_id
    WHERE s.token_digest=@session AND s.expires_at>@now AND a.disabled_at IS NULL
      AND c.verified_at IS NOT NULL AND s.elevated=0
      AND EXISTS (SELECT 1 FROM commerce.seller_roles r WHERE r.account_id=c.account_id
        AND r.role_name IN ('manager','fulfillment','inventory'));
  IF @pending IS NOT NULL AND @current IS NULL
    UPDATE commerce.access_sessions SET pending_factor=@pending,pending_until=DATEADD(minute,10,@now)
      WHERE token_digest=@session AND account_id=@id AND mailbox_check>DATEADD(minute,-10,@now);
  SELECT @id AS account_id,COALESCE(@current,s.pending_factor) AS factor,
    CAST(CASE WHEN @current IS NULL THEN 1 ELSE 0 END AS bit) AS enrolling
    FROM commerce.access_sessions s WHERE s.token_digest=@session AND s.account_id=@id
      AND ((@pending IS NULL AND @current IS NOT NULL) OR (@current IS NULL AND s.pending_until>@now
        AND (@pending IS NULL OR s.pending_factor=@pending)));
  COMMIT;
END;
GO
-- A time step can succeed once per account, even on different API instances.
-- Rotate the session on elevation. Recovery consumes the offline key and
-- revokes all sessions, requiring sign-in and fresh mailbox proof to enroll.
CREATE PROCEDURE commerce.ApplyStaffFactor @session binary(32),@next binary(32),
  @factor varbinary(96),@step bigint,@recovery binary(32)
AS
BEGIN
  SET NOCOUNT,XACT_ABORT ON;
  DECLARE @id uniqueidentifier,@current varbinary(96),@last bigint,@saved binary(32),
    @pending varbinary(96),@now datetime2(3)=SYSUTCDATETIME(),@ok int=0;
  BEGIN TRANSACTION;
  SELECT @id=c.account_id,@current=c.factor,@last=c.last_step,@saved=c.recovery_digest,
    @pending=CASE WHEN s.pending_until>@now THEN s.pending_factor END
    FROM commerce.password_credentials c WITH (UPDLOCK,HOLDLOCK)
    JOIN commerce.access_sessions s ON s.account_id=c.account_id
    JOIN commerce.accounts a ON a.id=c.account_id
    WHERE s.token_digest=@session AND s.expires_at>@now AND a.disabled_at IS NULL
      AND c.verified_at IS NOT NULL AND s.elevated=0
      AND EXISTS (SELECT 1 FROM commerce.seller_roles r WHERE r.account_id=c.account_id
        AND r.role_name IN ('manager','fulfillment','inventory'));
  IF @id IS NOT NULL AND @next IS NULL AND @recovery=@saved AND @current IS NOT NULL
  BEGIN
    UPDATE commerce.password_credentials SET factor=NULL,last_step=NULL,recovery_digest=NULL WHERE account_id=@id;
    DELETE FROM commerce.access_sessions WHERE account_id=@id;
    DELETE FROM commerce.mail_challenges WHERE account_id=@id;
    SET @ok=1;
  END
  ELSE IF @id IS NOT NULL AND @next IS NOT NULL AND @step IS NOT NULL AND (
    (@current IS NULL AND @pending=@factor AND @recovery IS NOT NULL) OR
    (@current=@factor AND @step>@last AND @recovery IS NULL))
  BEGIN
    UPDATE commerce.password_credentials SET factor=@factor,last_step=@step,
      recovery_digest=COALESCE(@recovery,recovery_digest) WHERE account_id=@id;
    UPDATE commerce.access_sessions SET token_digest=@next,elevated=1,pending_factor=NULL,pending_until=NULL
      WHERE token_digest=@session AND account_id=@id AND expires_at>@now;
    IF @@ROWCOUNT<>1 THROW 51004,'Session changed.',1;
    SET @ok=1;
  END;
  COMMIT;
  SELECT @ok AS applied;
END;
GO
GRANT EXECUTE ON OBJECT::commerce.StartMailChallenge TO bytebay_auth;
GRANT EXECUTE ON OBJECT::commerce.FinishMailChallenge TO bytebay_auth;
GRANT EXECUTE ON OBJECT::commerce.StaffFactor TO bytebay_auth;
GRANT EXECUTE ON OBJECT::commerce.ApplyStaffFactor TO bytebay_auth;
GO
