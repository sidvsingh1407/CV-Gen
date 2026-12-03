import { describe, it, expect } from 'vitest'
import { factCheckResultSchema } from '../factCheck'

describe('factCheckResultSchema', () => {
  it('validates a complete fact check result', () => {
    const parsed = factCheckResultSchema.parse({
      schemaVersion: 1,
      status: 'passed',
      claimsChecked: 2,
      supportedCount: 2,
      partialCount: 0,
      unsupportedCount: 0,
      uncertainCount: 0,
      blockingIssueCount: 0,
      issues: [],
      warnings: [],
      checkedAt: new Date().toISOString(),
    })
    expect(parsed.status).toBe('passed')
  })

  it('rejects negative counts or invalid status', () => {
    expect(() =>
      factCheckResultSchema.parse({
        schemaVersion: 1,
        status: 'invalid_status',
        claimsChecked: -1,
        supportedCount: 0,
        partialCount: 0,
        unsupportedCount: 0,
        uncertainCount: 0,
        blockingIssueCount: 0,
        issues: [],
        warnings: [],
      }),
    ).toThrow()
  })
})
