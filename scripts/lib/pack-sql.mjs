// SQL shared by publish-rules.mjs and test-db.mjs, so the test runs exactly what publishing runs.

/**
 * When a new version of a pack goes in force, the previous in-force version is superseded.
 * Its end date is the day before the new start date, but never before its own start date:
 * a re-issue with the same start date (e.g. a format change, values unchanged) would
 * otherwise end before it began and break the effective_to >= effective_from check.
 * Params: $1 pack id, $2 new version, $3 new effective-from date.
 */
export const SUPERSEDE_PREVIOUS_SQL = `
  update rules.rule_pack_version
     set status = 'superseded',
         effective_to = coalesce(effective_to, greatest(effective_from, $3::date - 1))
   where pack_id = $1 and status = 'in-force' and version <> $2`;
