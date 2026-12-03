import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse } from 'next/server'

vi.mock('@/lib/auth/session', () => ({
  requireAuthenticatedUserId: vi.fn(),
}))

vi.mock('@/lib/services/runs', async () => {
  const actual = await vi.importActual<typeof import('@/lib/services/runs')>('@/lib/services/runs')
  return {
    ...actual,
    saveEditedDraftAndFactCheck: vi.fn(),
  }
})

import { POST } from '../route'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { saveEditedDraftAndFactCheck, RunServiceError } from '@/lib/services/runs'

const RUN_ID = '11111111-1111-4111-8111-111111111111'
const CV_VERSION_ID = '22222222-2222-4222-8222-222222222222'
const ENTRY_ID = '33333333-3333-4333-8333-333333333333'
const FACT_ID = '44444444-4444-4444-8444-444444444444'
const ITEM_ID = '55555555-5555-4555-8555-555555555555'

const validDraft = {
  schemaVersion: 1 as const,
  status: 'draft_ready' as const,
  targetRole: 'Engineer',
  header: { fullName: 'Ada Lovelace', email: 'ada@example.com' },
  sections: [
    {
      sectionId: 'experience' as const,
      heading: 'Experience',
      items: [
        {
          id: ITEM_ID,
          text: 'Improved latency by 3.5%',
          sourceEntryId: ENTRY_ID,
          sourceFactIds: [FACT_ID],
          verificationStatus: 'unverified' as const,
          matchedRequirementIds: [],
          warnings: [],
        },
      ],
    },
  ],
  warnings: [],
}

describe('POST /api/cv/fact-check', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 when unauthenticated', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    })

    const req = new Request('http://localhost/api/cv/fact-check', {
      method: 'POST',
      body: JSON.stringify({ runId: RUN_ID, draft: validDraft }),
    })

    const res = await POST(req)
    expect(res.status).toBe(401)
  })

  it('persists edited draft version + CheckLogs and returns cvVersionId', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })
    vi.mocked(saveEditedDraftAndFactCheck).mockResolvedValueOnce({
      runId: RUN_ID,
      cvVersionId: CV_VERSION_ID,
      factCheckResult: {
        schemaVersion: 1,
        status: 'passed',
        claimsChecked: 1,
        supportedCount: 1,
        partialCount: 0,
        unsupportedCount: 0,
        uncertainCount: 0,
        blockingIssueCount: 0,
        issues: [],
        warnings: [],
      },
    })

    const req = new Request('http://localhost/api/cv/fact-check', {
      method: 'POST',
      body: JSON.stringify({ runId: RUN_ID, draft: validDraft }),
    })

    const res = await POST(req)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.status).toBe('passed')
    expect(data.cvVersionId).toBe(CV_VERSION_ID)
  })

  it('returns 404 on cross-user runId', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-2' })
    vi.mocked(saveEditedDraftAndFactCheck).mockRejectedValueOnce(
      new RunServiceError('Run not found', 'NOT_FOUND'),
    )

    const req = new Request('http://localhost/api/cv/fact-check', {
      method: 'POST',
      body: JSON.stringify({ runId: RUN_ID, draft: validDraft }),
    })

    const res = await POST(req)
    expect(res.status).toBe(404)
  })
})
