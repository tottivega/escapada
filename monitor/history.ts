export interface Visit {
  /**
   * - up: sent the data
   * - wrong: answered, but with something else, like an error page
   * - refused: answered with an error code
   * - silent: no answer in 30 seconds, or hung up
   */
  state: 'up' | 'wrong' | 'refused' | 'silent'
  ms: number
  /** HTTP status, when there was one. */
  code?: number
}

export interface History {
  /** By day in Mexico City, then by service. */
  days: Record<string, Record<string, Visit>>
}
