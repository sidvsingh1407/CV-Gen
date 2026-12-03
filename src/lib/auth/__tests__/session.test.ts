import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../config', () => ({
  auth: vi.fn(),
}))

import { auth } from '../config'
import { getAuthenticatedUserId, requireAuthenticatedUserId } from '../session'

describe('auth session helper', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns null when no active session exists', async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never)
    expect(await getAuthenticatedUserId()).toBeNull()
  })

  it('returns null when session lacks a user id', async () => {
    vi.mocked(auth).mockResolvedValueOnce({ user: { email: 'a@b.com' }, expires: '' } as never)
    expect(await getAuthenticatedUserId()).toBeNull()
  })

  it('returns userId when session is valid', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'user-123', email: 'a@b.com' },
      expires: '2099-01-01T00:00:00.000Z',
    } as never)
    expect(await getAuthenticatedUserId()).toBe('user-123')
  })

  it('requireAuthenticatedUserId returns 401 response when unauthenticated', async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never)
    const result = await requireAuthenticatedUserId()
    expect(result.userId).toBeUndefined()
    expect(result.errorResponse?.status).toBe(401)
    expect(await result.errorResponse?.json()).toEqual({ error: 'Unauthorized' })
  })

  it('requireAuthenticatedUserId returns userId when authenticated', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'user-abc' },
      expires: '2099-01-01T00:00:00.000Z',
    } as never)
    const result = await requireAuthenticatedUserId()
    expect(result.errorResponse).toBeUndefined()
    expect(result.userId).toBe('user-abc')
  })
})
