/**
 * Measured by `npm test` (tests/samples.test.ts), which also fails if these numbers drift from the code.
 * Five public client requests, compared with the author's own hand-made labels.
 */
export const VERIFICATION_STATS = {
  requests: 5,
  labels: 39,
  /** Labels whose point actually appears in the shortened request text. The engine cannot see the rest. */
  supportable: 27,
  matched: 24,
}
