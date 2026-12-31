/**
 * The clinic "now" every view is rendered against.
 *
 * Its own module so that date arithmetic can depend on it without
 * depending on the fixtures: lib/age needs today, the fixtures need
 * lib/age, and a shared constant is what keeps that from being a cycle.
 */
export const NOW = "2026-11-20T10:20:00.000Z";
export const TODAY = NOW.slice(0, 10);
