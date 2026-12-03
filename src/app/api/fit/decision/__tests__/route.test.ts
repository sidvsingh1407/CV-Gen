import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse } from 'next/server'

vi.mock('@/lib/auth/session', () => ({
  requireAuthenticatedUserId: vi.fn(),
}))

vi.mock('@/lib/services/runs', async () => {
  const actual = await vi.importActual<typeof import('@/lib/services/runs')>('@/lib/services/runs')
  return {
    ...actual,
    recordFitDecision: vi.fn(),
  }
})

import { POST } from '../route'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { recordFitDecision, RunServiceError } from '@/lib/services/runs'

const RUN_ID = '11111111-1111-4111-8111-111111111111'

describe('POST /api/fit/decision', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 Unauthorized when unauthenticated', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    })

    const req = new Request('http://localhost/api/fit/decision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ runId: RUN_ID, decision: 'proceed' }),
    })

    const res = await POST(req)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Unauthorized' })
  })

  it('returns 404 on cross-user runId', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-2' })
    vi.mocked(recordFitDecision).mockRejectedValueOnce(new RunServiceError('Run not found', 'NOT_FOUND'))

    const req = new Request('http://localhost/api/fit/decision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ runId: RUN_ID, decision: 'proceed' }),
    })

    const res = await POST(req)
    expect(res.status).toBe(404)
  })
})
