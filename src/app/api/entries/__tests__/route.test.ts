import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse } from 'next/server'

vi.mock('@/lib/auth/session', () => ({
  requireAuthenticatedUserId: vi.fn(),
}))

vi.mock('@/lib/services/profile', () => {
  class ProfileServiceError extends Error {
    constructor(
      message: string,
      public code: string,
    ) {
      super(message)
      this.name = 'ProfileServiceError'
    }
  }
  return {
    listEntries: vi.fn(),
    createEntry: vi.fn(),
    getOrCreateProfile: vi.fn(),
    getEntry: vi.fn(),
    updateEntry: vi.fn(),
    deleteEntry: vi.fn(),
    createFact: vi.fn(),
    getFactsForEntry: vi.fn(),
    updateFact: vi.fn(),
    deleteFact: vi.fn(),
    ProfileServiceError,
  }
})

import { GET as getEntries, POST as postEntry } from '../route'
import { GET as getSingleEntry, DELETE as deleteSingleEntry } from '../[id]/route'
import { PATCH as patchFact } from '../../facts/[id]/route'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import * as profileService from '@/lib/services/profile'

const VALID_UUID = '11111111-1111-4111-8111-111111111111'

describe('entries and facts API routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('GET /api/entries returns 401 when unauthenticated', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    })

    const res = await getEntries()
    expect(res.status).toBe(401)
  })

  it('POST /api/entries creates entry and coerces empty optional strings to null', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })
    vi.mocked(profileService.createEntry).mockResolvedValueOnce({ id: VALID_UUID } as never)

    const req = new Request('http://localhost/api/entries', {
      method: 'POST',
      body: JSON.stringify({
        type: 'experience',
        title: 'Engineer',
        organization: '',
        start: '',
        end: '',
      }),
    })

    const res = await postEntry(req)
    expect(res.status).toBe(201)
    expect(profileService.createEntry).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        type: 'experience',
        title: 'Engineer',
        organization: null,
        start: null,
        end: null,
      }),
    )
  })

  it('GET /api/entries/[id] returns 404 for cross-user or missing entry', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-2' })
    vi.mocked(profileService.getEntry).mockRejectedValueOnce(
      new profileService.ProfileServiceError('Entry not found or unauthorized', 'NOT_FOUND'),
    )

    const res = await getSingleEntry(new Request('http://localhost'), {
      params: Promise.resolve({ id: VALID_UUID }),
    })
    expect(res.status).toBe(404)
  })

  it('DELETE /api/entries/[id] returns 404 on malformed UUID', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })

    const res = await deleteSingleEntry(new Request('http://localhost'), {
      params: Promise.resolve({ id: 'not-a-uuid' }),
    })
    expect(res.status).toBe(404)
  })

  it('PATCH /api/facts/[id] returns 403 when editing locked_number text', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })
    vi.mocked(profileService.updateFact).mockRejectedValueOnce(
      new profileService.ProfileServiceError('Cannot update text of a locked_number fact', 'FORBIDDEN'),
    )

    const res = await patchFact(
      new Request('http://localhost', {
        method: 'PATCH',
        body: JSON.stringify({ text: '99%' }),
      }),
      { params: Promise.resolve({ id: VALID_UUID }) },
    )
    expect(res.status).toBe(403)
  })
})
