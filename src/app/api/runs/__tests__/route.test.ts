import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse } from 'next/server'

vi.mock('@/lib/auth/session', () => ({
  requireAuthenticatedUserId: vi.fn(),
}))

vi.mock('@/lib/services/runs', async () => {
  const actual = await vi.importActual<typeof import('@/lib/services/runs')>('@/lib/services/runs')
  return {
    ...actual,
    listRunsForUser: vi.fn(),
    createAndScoreRun: vi.fn(),
    getRunDetails: vi.fn(),
    retryFailedRun: vi.fn(),
  }
})

import { GET as listRuns, POST as createRun } from '../route'
import { GET as getRun } from '../[runId]/route'
import { POST as retryRun } from '../[runId]/retry/route'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import {
  createAndScoreRun,
  getRunDetails,
  listRunsForUser,
  retryFailedRun,
  RunServiceError,
} from '@/lib/services/runs'

const RUN_ID = '11111111-1111-4111-8111-111111111111'

describe('runs API routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('GET /api/runs returns 401 when unauthenticated', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    })

    const res = await listRuns()
    expect(res.status).toBe(401)
  })

  it('GET /api/runs lists authenticated user runs', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })
    vi.mocked(listRunsForUser).mockResolvedValueOnce([{ id: RUN_ID }] as never)

    const res = await listRuns()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([{ id: RUN_ID }])
  })

  it('POST /api/runs returns 429 when daily limit reached', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })
    vi.mocked(createAndScoreRun).mockRejectedValueOnce(
      new RunServiceError('Daily run limit exceeded', 'RATE_LIMITED'),
    )

    const req = new Request('http://localhost/api/runs', {
      method: 'POST',
      body: JSON.stringify({ jdText: 'TypeScript Engineer' }),
    })

    const res = await createRun(req)
    expect(res.status).toBe(429)
  })

  it('GET /api/runs/[runId] returns 404 on malformed or cross-user runId', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-2' })
    const malformedRes = await getRun(new Request('http://localhost'), {
      params: Promise.resolve({ runId: 'bad-id' }),
    })
    expect(malformedRes.status).toBe(404)

    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-2' })
    vi.mocked(getRunDetails).mockRejectedValueOnce(new RunServiceError('Run not found', 'NOT_FOUND'))
    const crossUserRes = await getRun(new Request('http://localhost'), {
      params: Promise.resolve({ runId: RUN_ID }),
    })
    expect(crossUserRes.status).toBe(404)
  })

  it('POST /api/runs/[runId]/retry returns 409 when run is not failed', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })
    vi.mocked(retryFailedRun).mockRejectedValueOnce(
      new RunServiceError('Only failed runs can be retried', 'INVALID_STATE'),
    )

    const res = await retryRun(new Request('http://localhost', { method: 'POST' }), {
      params: Promise.resolve({ runId: RUN_ID }),
    })
    expect(res.status).toBe(409)
  })
})
