-- A new revision is visible only after the same transaction as the data commits.
CREATE TRIGGER commerce.revise_positions ON commerce.stock_positions AFTER INSERT, UPDATE, DELETE AS
BEGIN
  SET NOCOUNT ON;
  UPDATE commerce.sellers SET inventory_revision = NEWID()
    WHERE id IN (SELECT seller_id FROM inserted UNION SELECT seller_id FROM deleted);
END;
GO
CREATE TRIGGER commerce.revise_skus ON commerce.skus AFTER INSERT, UPDATE, DELETE AS
BEGIN
  SET NOCOUNT ON;
  UPDATE commerce.sellers SET inventory_revision = NEWID()
    WHERE id IN (SELECT seller_id FROM inserted UNION SELECT seller_id FROM deleted);
END;
GO
CREATE TRIGGER commerce.revise_products ON commerce.products AFTER UPDATE AS
BEGIN
  SET NOCOUNT ON;
  UPDATE commerce.sellers SET inventory_revision = NEWID()
    WHERE id IN (SELECT s.seller_id FROM commerce.skus s JOIN inserted i ON i.id = s.product_id);
END;
GO
CREATE TRIGGER commerce.revise_purchases ON commerce.purchase_orders AFTER UPDATE AS
BEGIN
  SET NOCOUNT ON;
  UPDATE commerce.sellers SET inventory_revision = NEWID()
    WHERE id IN (SELECT seller_id FROM inserted UNION SELECT seller_id FROM deleted);
END;
GO
CREATE TRIGGER commerce.revise_incoming ON commerce.purchase_lines AFTER INSERT, UPDATE, DELETE AS
BEGIN
  SET NOCOUNT ON;
  UPDATE commerce.sellers SET inventory_revision = NEWID()
    WHERE id IN (
      SELECT seller_id FROM commerce.stock_positions
      WHERE id IN (SELECT position_id FROM inserted UNION SELECT position_id FROM deleted)
    );
END;
GO

CREATE TYPE commerce.MovementBatch AS TABLE (
  event_id uniqueidentifier PRIMARY KEY,
  position_id uniqueidentifier NOT NULL,
  units int NOT NULL CHECK (units > 0),
  purchase_line_id uniqueidentifier NULL,
  order_line_id uniqueidentifier NULL,
  reason nvarchar(300) NOT NULL CHECK (LEN(TRIM(reason)) > 0)
);
GO

-- A single kind per call keeps batch aggregation from offsetting incompatible changes.
CREATE PROCEDURE commerce.PostStockMovements
  @actor_id uniqueidentifier,
  @kind varchar(24),
  @events commerce.MovementBatch READONLY
AS
BEGIN
  SET XACT_ABORT, NOCOUNT ON;
  IF (SELECT COUNT(*) FROM @events) NOT BETWEEN 1 AND 100
    THROW 51001, 'Expected 1 to 100 movements.', 1;
  IF @kind IS NULL OR @kind NOT IN ('receive','cancel_incoming','adjust_in','adjust_out',
    'hold','clear_hold','reserve','cancel','dispatch','deliver','return')
    THROW 51001, 'Unknown movement kind.', 1;

  BEGIN TRY
    BEGIN TRANSACTION;

    -- Lock positions in the same order for every cart. Other writers for these
    -- positions wait until the ledger and all line counters have committed.
    DECLARE @pos uniqueidentifier, @seller uniqueidentifier;
    DECLARE positions CURSOR LOCAL FAST_FORWARD FOR
      SELECT DISTINCT position_id FROM @events ORDER BY position_id;
    OPEN positions;
    FETCH NEXT FROM positions INTO @pos;
    WHILE @@FETCH_STATUS = 0
    BEGIN
      SET @seller = NULL;
      SELECT @seller = seller_id FROM commerce.stock_positions WITH (UPDLOCK, HOLDLOCK)
        WHERE id = @pos;
      IF @seller IS NULL THROW 51002, 'Unknown stock position.', 1;
      FETCH NEXT FROM positions INTO @pos;
    END;
    CLOSE positions;
    DEALLOCATE positions;

    IF NOT EXISTS (SELECT 1 FROM commerce.accounts WHERE id = @actor_id AND disabled_at IS NULL)
      THROW 51003, 'Inactive account.', 1;

    -- Customers can reserve or cancel only their own order lines. All other
    -- actions require a staff role at the seller that owns each position.
    IF EXISTS (
      SELECT 1 FROM @events e
      JOIN commerce.stock_positions p ON p.id = e.position_id
      WHERE NOT EXISTS (
        SELECT 1 FROM commerce.seller_roles r
        WHERE r.seller_id = p.seller_id AND r.account_id = @actor_id
          AND (r.role_name = 'manager'
            OR (r.role_name = 'inventory' AND @kind IN
                ('receive','cancel_incoming','adjust_in','adjust_out','hold','clear_hold','return'))
            OR (r.role_name = 'fulfillment' AND @kind IN
                ('reserve','cancel','dispatch','deliver','return')))
      ) AND NOT EXISTS (
        SELECT 1 FROM commerce.order_lines l JOIN commerce.orders o ON o.id = l.order_id
        WHERE @kind IN ('reserve','cancel') AND l.id = e.order_line_id
          AND l.position_id = e.position_id AND o.customer_id = @actor_id
      )
    ) THROW 51003, 'Stock action denied.', 1;

    -- A retry must reproduce the entire original set of event IDs and values.
    DECLARE @seen int = (SELECT COUNT(*) FROM @events e
      JOIN commerce.stock_movements m ON e.event_id = m.event_id);
    IF @seen > 0
    BEGIN
      IF EXISTS (
        SELECT event_id, position_id, units, purchase_line_id, order_line_id,
               CONVERT(varbinary(600), reason), @actor_id, @kind FROM @events
        EXCEPT
        SELECT m.event_id, m.position_id, m.units, m.purchase_line_id, m.order_line_id,
               CONVERT(varbinary(600), m.reason), m.actor_id, m.kind
        FROM commerce.stock_movements m JOIN @events e ON e.event_id = m.event_id
      ) THROW 51004, 'Event ID already used or mixed with new events.', 1;
      COMMIT;
      SELECT 0 AS applied;
      RETURN;
    END;

    INSERT INTO commerce.stock_movements
      (event_id, position_id, kind, units, purchase_line_id, order_line_id, actor_id, reason)
    SELECT event_id, position_id, @kind, units, purchase_line_id, order_line_id, @actor_id, reason
    FROM @events;

    IF @kind IN ('receive','cancel_incoming')
      UPDATE l SET
        received = received + CASE WHEN @kind = 'receive' THEN e.n ELSE 0 END,
        cancelled = cancelled + CASE WHEN @kind = 'cancel_incoming' THEN e.n ELSE 0 END
      FROM commerce.purchase_lines l JOIN (
        SELECT purchase_line_id, SUM(units) n FROM @events GROUP BY purchase_line_id
      ) e ON e.purchase_line_id = l.id;

    IF @kind IN ('reserve','cancel','dispatch','deliver','return')
      UPDATE l SET
        reserved = reserved + CASE @kind WHEN 'reserve' THEN e.n WHEN 'cancel' THEN -e.n
          WHEN 'dispatch' THEN -e.n ELSE 0 END,
        cancelled = cancelled + CASE WHEN @kind = 'cancel' THEN e.n ELSE 0 END,
        dispatched = dispatched + CASE WHEN @kind = 'dispatch' THEN e.n ELSE 0 END,
        delivered = delivered + CASE WHEN @kind = 'deliver' THEN e.n ELSE 0 END,
        returned = returned + CASE WHEN @kind = 'return' THEN e.n ELSE 0 END
      FROM commerce.order_lines l JOIN (
        SELECT order_line_id, SUM(units) n FROM @events GROUP BY order_line_id
      ) e ON e.order_line_id = l.id;

    IF @kind NOT IN ('deliver','cancel_incoming')
      UPDATE p SET
        on_hand = on_hand + CASE
          WHEN @kind IN ('receive','adjust_in','return') THEN e.n
          WHEN @kind IN ('adjust_out','dispatch') THEN -e.n ELSE 0 END,
        reserved = reserved + CASE
          WHEN @kind = 'reserve' THEN e.n
          WHEN @kind IN ('cancel','dispatch') THEN -e.n ELSE 0 END,
        held = held + CASE
          WHEN @kind IN ('hold','return') THEN e.n
          WHEN @kind = 'clear_hold' THEN -e.n ELSE 0 END
      FROM commerce.stock_positions p JOIN (
        SELECT position_id, SUM(units) n FROM @events GROUP BY position_id
      ) e ON e.position_id = p.id;

    COMMIT;
    SELECT COUNT(*) AS applied FROM @events;
  END TRY
  BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK;
    THROW;
  END CATCH;
END;
GO
