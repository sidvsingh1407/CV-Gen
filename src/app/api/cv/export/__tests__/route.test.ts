import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse } from 'next/server'

vi.mock('@/lib/auth/session', () => ({
  requireAuthenticatedUserId: vi.fn(),
}))

vi.mock('@/lib/services/runs', async () => {
  const actual = await vi.importActual<typeof import('@/lib/services/runs')>('@/lib/services/runs')
  return {
    ...actual,
    verifyAndLoadVersionForExport: vi.fn(),
  }
})

vi.mock('@/lib/services/render', () => ({
  renderDocument: vi.fn(),
}))

import { POST } from '../route'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { RunServiceError, verifyAndLoadVersionForExport } from '@/lib/services/runs'
import { renderDocument } from '@/lib/services/render'
import { PdfIntegrityError } from '@/lib/services/render/verify'

const RUN_ID = '11111111-1111-4111-8111-111111111111'
const VERSION_ID = '22222222-2222-4222-8222-222222222222'

describe('POST /api/cv/export', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 when unauthenticated', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    })

    const req = new Request('http://localhost/api/cv/export', {
      method: 'POST',
      body: JSON.stringify({ runId: RUN_ID, cvVersionId: VERSION_ID, format: 'docx' }),
    })

    const res = await POST(req)
    expect(res.status).toBe(401)
  })

  it('returns 404 for cross-user runId/cvVersionId', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-2' })
    vi.mocked(verifyAndLoadVersionForExport).mockRejectedValueOnce(
      new RunServiceError('CV version not found', 'NOT_FOUND'),
    )

    const req = new Request('http://localhost/api/cv/export', {
      method: 'POST',
      body: JSON.stringify({ runId: RUN_ID, cvVersionId: VERSION_ID, format: 'docx' }),
    })

    const res = await POST(req)
    expect(res.status).toBe(404)
  })

  it('returns 403 when fact-check blocks export', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })
    vi.mocked(verifyAndLoadVersionForExport).mockRejectedValueOnce(
      new RunServiceError('Export blocked by fact-check result.', 'FORBIDDEN'),
    )

    const req = new Request('http://localhost/api/cv/export', {
      method: 'POST',
      body: JSON.stringify({ runId: RUN_ID, cvVersionId: VERSION_ID, format: 'docx' }),
    })

    const res = await POST(req)
    expect(res.status).toBe(403)
  })

  it('returns 422 when PDF text-layer verification fails', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })
    vi.mocked(verifyAndLoadVersionForExport).mockResolvedValueOnce({
      draft: {} as never,
      factCheckResult: { status: 'passed' } as never,
      lockedFactTexts: [],
    })
    vi.mocked(renderDocument).mockRejectedValueOnce(
      new PdfIntegrityError('Rendered PDF has an empty or unreadable text layer.'),
    )

    const req = new Request('http://localhost/api/cv/export', {
      method: 'POST',
      body: JSON.stringify({ runId: RUN_ID, cvVersionId: VERSION_ID, format: 'pdf' }),
    })

    const res = await POST(req)
    expect(res.status).toBe(422)
  })

  it('returns 200 and file attachment when export passes verification', async () => {
    vi.mocked(requireAuthenticatedUserId).mockResolvedValueOnce({ userId: 'user-1' })
    vi.mocked(verifyAndLoadVersionForExport).mockResolvedValueOnce({
      draft: {} as never,
      factCheckResult: { status: 'passed' } as never,
      lockedFactTexts: [],
    })
    vi.mocked(renderDocument).mockResolvedValueOnce({
      buffer: Buffer.from('PK-docx-bytes'),
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      filename: 'resume.docx',
    })

    const req = new Request('http://localhost/api/cv/export', {
      method: 'POST',
      body: JSON.stringify({ runId: RUN_ID, cvVersionId: VERSION_ID, format: 'docx' }),
    })

    const res = await POST(req)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Disposition')).toContain('resume.docx')
  })
})
