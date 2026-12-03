import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse } from 'next/server'

vi.mock('@/lib/auth/session', () => ({
  requireAuthenticatedUserId: vi.fn(),
}))

vi.mock('@/lib/services/profile', () => ({
  getOrCreateProfile: vi.fn(),
  getProfile: vi.fn(),
  createProfile: vi.fn(),
  updateProfileHeader: vi.fn(),
  updateEducationSettings: vi.fn(),
  ProfileServiceError: class extends Error {
    constructor(
      message: string,
      public code: string,
    ) {
      super(message)
      this.name = 'ProfileServiceError'
    }
  },
}))

import { GET, PATCH } from '../route'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import * as profileService from '@/lib/services/profile'

describe('profile API routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('GET returns 401 when unauthenticated', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    })

    const res = await GET()
    expect(res.status).toBe(401)
  })

  it('GET returns or creates profile for authenticated user', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })
    vi.mocked(profileService.getOrCreateProfile).mockResolvedValueOnce({
      id: 'p-1',
      userId: 'user-1',
      header: { fullName: 'Ada Lovelace' },
      showMarks: false,
      entries: [],
    } as never)

    const res = await GET()
    expect(res.status).toBe(200)
    expect(profileService.getOrCreateProfile).toHaveBeenCalledWith('user-1')
  })

  it('PATCH updates header and showMarks for authenticated user', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })
    vi.mocked(profileService.getOrCreateProfile).mockResolvedValueOnce({ id: 'p-1' } as never)
    vi.mocked(profileService.getProfile).mockResolvedValueOnce({
      id: 'p-1',
      header: { fullName: 'Ada Lovelace' },
      showMarks: true,
    } as never)

    const req = new Request('http://localhost/api/profile', {
      method: 'PATCH',
      body: JSON.stringify({ header: { fullName: 'Ada Lovelace' }, showMarks: true }),
    })

    const res = await PATCH(req)
    expect(res.status).toBe(200)
    expect(profileService.updateProfileHeader).toHaveBeenCalledWith('user-1', {
      fullName: 'Ada Lovelace',
    })
    expect(profileService.updateEducationSettings).toHaveBeenCalledWith('user-1', true)
  })
})
