import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse } from 'next/server'

vi.mock('@/env', () => ({
  env: {
    MAX_CV_UPLOAD_MB: 10,
    DATABASE_URL: 'dummy',
  },
}))

vi.mock('@/lib/auth/session', () => ({
  requireAuthenticatedUserId: vi.fn(),
}))

import { POST } from '../route'
import { requireAuthenticatedUserId } from '@/lib/auth/session'

describe('POST /api/profile/import', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 Unauthorized when unauthenticated', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    })

    const formData = new FormData()
    formData.append('file', new Blob(['fake content'], { type: 'application/pdf' }), 'test.pdf')

    const req = new Request('http://localhost/api/profile/import', {
      method: 'POST',
      body: formData,
    })

    const response = await POST(req)
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'Unauthorized' })
  })

  it('returns 400 when no file is provided by authenticated user', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })

    const req = new Request('http://localhost/api/profile/import', {
      method: 'POST',
      body: new FormData(),
    })

    const response = await POST(req)
    expect(response.status).toBe(400)
  })
})
