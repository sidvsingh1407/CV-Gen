import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/auth/session', () => ({
  getAuthenticatedUserId: vi.fn(),
}))

vi.mock('@/lib/services/preferences', () => ({
  getPreferences: vi.fn(),
  updatePreferences: vi.fn(),
  PreferencesServiceError: class extends Error {
    constructor(
      message: string,
      public code: string,
    ) {
      super(message)
      this.name = 'PreferencesServiceError'
    }
  },
}))

import { GET, PATCH } from '../route'
import { getAuthenticatedUserId } from '@/lib/auth/session'
import * as preferencesService from '@/lib/services/preferences'

describe('preferences API routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('GET returns 401 Unauthorized when unauthenticated', async () => {
    vi.mocked(getAuthenticatedUserId).mockResolvedValueOnce(null)
    const res = await GET()
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Unauthorized' })
  })

  it('GET returns preferences for authenticated user', async () => {
    vi.mocked(getAuthenticatedUserId).mockResolvedValueOnce('user-1')
    vi.mocked(preferencesService.getPreferences).mockResolvedValueOnce({ tone: 'professional' } as never)

    const res = await GET()
    expect(res.status).toBe(200)
    expect(preferencesService.getPreferences).toHaveBeenCalledWith('user-1')
    expect(await res.json()).toEqual({ tone: 'professional' })
  })

  it('PATCH returns 401 Unauthorized when unauthenticated', async () => {
    vi.mocked(getAuthenticatedUserId).mockResolvedValueOnce(null)
    const req = new Request('http://localhost/api/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ tone: 'concise' }),
    })
    const res = await PATCH(req)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Unauthorized' })
  })

  it('PATCH updates preferences for authenticated user', async () => {
    vi.mocked(getAuthenticatedUserId).mockResolvedValueOnce('user-1')
    vi.mocked(preferencesService.updatePreferences).mockResolvedValueOnce({ tone: 'concise' } as never)

    const req = new Request('http://localhost/api/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ tone: 'concise' }),
    })
    const res = await PATCH(req)
    expect(res.status).toBe(200)
    expect(preferencesService.updatePreferences).toHaveBeenCalledWith('user-1', { tone: 'concise' })
  })
})
