-- Local test relationship links require a report reference in each case.
-- The marker is synthetic-only and makes no claim about production report types.
CREATE OR REPLACE FUNCTION require_open_synthetic_cases_for_relation() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    from_status "SyntheticCaseStatus";
    to_status "SyntheticCaseStatus";
    from_report BOOLEAN;
    to_report BOOLEAN;
BEGIN
    SELECT "status" INTO from_status FROM "synthetic_case"
    WHERE "id" = NEW."case_id" AND "synthetic_only";
    SELECT "status" INTO to_status FROM "synthetic_case"
    WHERE "id" = NEW."related_case_id" AND "synthetic_only";
    SELECT EXISTS (
        SELECT 1 FROM "synthetic_case_source_ref"
        WHERE "case_id" = NEW."case_id"
            AND "record_type" = 'synthetic:report-reference'
    ) INTO from_report;
    SELECT EXISTS (
        SELECT 1 FROM "synthetic_case_source_ref"
        WHERE "case_id" = NEW."related_case_id"
            AND "record_type" = 'synthetic:report-reference'
    ) INTO to_report;
    IF from_status IS DISTINCT FROM 'OPEN' OR to_status IS DISTINCT FROM 'OPEN' THEN
        RAISE EXCEPTION 'case relations require open synthetic cases' USING ERRCODE = '55000';
    END IF;
    IF NOT from_report OR NOT to_report THEN
        RAISE EXCEPTION 'case relations require synthetic report references on both cases' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
