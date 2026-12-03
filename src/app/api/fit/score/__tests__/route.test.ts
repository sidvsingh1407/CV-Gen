import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse } from 'next/server'

vi.mock('@/lib/auth/session', () => ({
  requireAuthenticatedUserId: vi.fn(),
}))

vi.mock('@/lib/services/runs', async () => {
  const actual = await vi.importActual<typeof import('@/lib/services/runs')>('@/lib/services/runs')
  return {
    ...actual,
    createAndScoreRun: vi.fn(),
  }
})

import { POST } from '../route'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { createAndScoreRun } from '@/lib/services/runs'
import { JdParsedResult } from '@/lib/schemas/jdParser'

const mockJd: JdParsedResult = {
  schemaVersion: 1,
  jobTitle: 'Title',
  companyName: null,
  location: null,
  workArrangement: 'unknown',
  employmentType: 'unknown',
  seniority: 'unknown',
  requiredSkills: [],
  preferredSkills: [],
  responsibilities: [],
  requiredQualifications: [],
  preferredQualifications: [],
  experienceRequirement: null,
  educationRequirement: null,
  salaryRange: null,
  benefits: [],
  keywords: [],
  unparsedSections: [],
  warnings: [],
}

describe('POST /api/fit/score', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 Unauthorized when unauthenticated', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    })

    const req = new Request('http://localhost/api/fit/score', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jd: mockJd }),
    })

    const res = await POST(req)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Unauthorized' })
  })

  it('persists a Run and returns scoreResult + runId when authenticated', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })
    vi.mocked(createAndScoreRun).mockResolvedValueOnce({
      run: { id: '11111111-1111-4111-8111-111111111111' } as never,
      fitResult: {} as never,
      scoreResult: {
        schemaVersion: 1,
        status: 'scored',
        score: 80,
        scoreBreakdown: null,
        requirements: [],
        strengths: [],
        gaps: [],
        uncertainties: [],
        excludedEvidenceCount: 0,
        dataLimitations: [],
        threshold: 70,
      },
    })

    const req = new Request('http://localhost/api/fit/score', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jd: mockJd, jdText: 'Engineer JD' }),
    })

    const res = await POST(req)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.runId).toBe('11111111-1111-4111-8111-111111111111')
    expect(data.score).toBe(80)
  })
})
