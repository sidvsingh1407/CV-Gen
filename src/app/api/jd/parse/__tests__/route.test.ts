import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse } from 'next/server'

vi.mock('@/lib/auth/session', () => ({
  requireAuthenticatedUserId: vi.fn(),
}))

import { POST } from '../route'
import { requireAuthenticatedUserId } from '@/lib/auth/session'

describe('POST /api/jd/parse', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 Unauthorized when unauthenticated', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    })

    const req = new Request('http://localhost:3000/api/jd/parse', {
      method: 'POST',
      body: JSON.stringify({ text: 'Some JD text' }),
      headers: { 'Content-Type': 'application/json' },
    })

    const res = await POST(req)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Unauthorized' })
  })

  it('parses JD text for authenticated user', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })

    const req = new Request('http://localhost:3000/api/jd/parse', {
      method: 'POST',
      body: JSON.stringify({
        text: 'Senior TypeScript Engineer\nRequirements:\n- TypeScript\n- React',
      }),
      headers: { 'Content-Type': 'application/json' },
    })

    const res = await POST(req)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.schemaVersion).toBe(1)
  })
})
