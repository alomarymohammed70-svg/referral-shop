CREATE OR REPLACE FUNCTION prevent_commission_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'commissions are immutable and cannot be deleted';
  END IF;

  IF NEW.id <> OLD.id
    OR NEW.order_id <> OLD.order_id
    OR NEW.beneficiary_user_id <> OLD.beneficiary_user_id
    OR NEW.source_user_id <> OLD.source_user_id
    OR NEW.level <> OLD.level
    OR NEW.rate <> OLD.rate
    OR NEW.eligible_base_amount <> OLD.eligible_base_amount
    OR NEW.commission_amount <> OLD.commission_amount
    OR NEW.currency <> OLD.currency
    OR NEW.created_at <> OLD.created_at
    OR NEW.completed_at <> OLD.completed_at
    OR NEW.eligible_at <> OLD.eligible_at
  THEN
    RAISE EXCEPTION 'commission financial and lineage fields are immutable';
  END IF;

  IF OLD.status = 'HELD' AND NEW.status = 'ELIGIBLE' THEN
    IF NEW.reversed_at IS NOT NULL THEN
      RAISE EXCEPTION 'eligible commission cannot set reversed_at';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'HELD' AND NEW.status = 'REVERSED' THEN
    IF NEW.reversed_at IS NULL THEN
      RAISE EXCEPTION 'reversed commission requires reversed_at';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invalid commission status transition from % to %', OLD.status, NEW.status;
END;
$$;

CREATE TRIGGER commissions_immutable_trigger
BEFORE UPDATE OR DELETE ON commissions
FOR EACH ROW EXECUTE FUNCTION prevent_commission_mutation();
