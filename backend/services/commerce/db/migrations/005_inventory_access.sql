-- Mirror the inventory read policy in GetInventoryRevision. Reads still check
-- the exact seller on every request, including when a page is served by Redis.
CREATE PROCEDURE commerce.GetInventorySellers @account_id uniqueidentifier
AS
BEGIN
  SET NOCOUNT ON;
  SELECT s.id, s.name FROM commerce.sellers s
  WHERE EXISTS (
    SELECT 1 FROM commerce.seller_roles r JOIN commerce.accounts a ON a.id = r.account_id
    WHERE r.seller_id = s.id AND a.id = @account_id AND a.disabled_at IS NULL
      AND r.role_name IN ('inventory','manager','fulfillment')
  )
  ORDER BY s.name, s.id;
END;
GO
GRANT EXECUTE ON OBJECT::commerce.GetInventorySellers TO bytebay_auth;
