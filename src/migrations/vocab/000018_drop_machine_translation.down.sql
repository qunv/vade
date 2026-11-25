-- Production migrations are forward-only. 000018 only closes abandoned
-- TRANSLATION jobs; there is no schema to undo.
SELECT 1;
