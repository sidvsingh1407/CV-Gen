import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../pdfText', () => ({
  extractPdfText: vi.fn(),
}))

import { extractPdfText } from '../pdfText'
import { PdfIntegrityError, verifyPdfTextLayer } from '../verify'
import { CvDraftOutput } from '@/lib/schemas/cvDraft'

const sampleDraft: CvDraftOutput = {
  schemaVersion: 1,
  status: 'draft_ready',
  targetRole: 'Software Engineer',
  header: {
    fullName: 'Ada Lovelace',
    email: 'ada@example.com',
  },
  sections: [
    {
      sectionId: 'experience',
      heading: 'Experience',
      items: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          text: 'Reduced p99 latency by 3.5%',
          sourceEntryId: '22222222-2222-4222-8222-222222222222',
          sourceFactIds: ['33333333-3333-4333-8333-333333333333'],
          verificationStatus: 'verified',
          matchedRequirementIds: [],
          warnings: [],
        },
      ],
    },
    {
      sectionId: 'skills',
      heading: 'Skills',
      items: [
        {
          id: '44444444-4444-4444-8444-444444444444',
          text: 'TypeScript',
          sourceEntryId: '55555555-5555-4555-8555-555555555555',
          sourceFactIds: [],
          verificationStatus: 'verified',
          matchedRequirementIds: [],
          warnings: [],
        },
      ],
    },
  ],
  warnings: [],
}

describe('verifyPdfTextLayer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('passes when linear text, headings, bullets, and locked numbers survive extraction', async () => {
    vi.mocked(extractPdfText).mockResolvedValueOnce({
      numpages: 1,
      text: 'Ada Lovelace\nEXPERIENCE\nReduced p99 latency by 3.5%\nSKILLS\nTypeScript',
    })

    const result = await verifyPdfTextLayer(Buffer.from('%PDF-mock'), sampleDraft, [
      'Reduced p99 latency by 3.5%',
    ])
    expect(result.numpages).toBe(1)
  })

  it('rejects PDF with empty text layer', async () => {
    vi.mocked(extractPdfText).mockResolvedValueOnce({
      numpages: 1,
      text: '   ',
    })

    await expect(verifyPdfTextLayer(Buffer.from('%PDF-mock'), sampleDraft)).rejects.toThrow(
      PdfIntegrityError,
    )
  })

  it('rejects PDF when section reading order is scrambled', async () => {
    vi.mocked(extractPdfText).mockResolvedValueOnce({
      numpages: 1,
      text: 'Ada Lovelace\nSKILLS\nTypeScript\nEXPERIENCE\nReduced p99 latency by 3.5%',
    })

    await expect(verifyPdfTextLayer(Buffer.from('%PDF-mock'), sampleDraft)).rejects.toThrow(
      /linear reading-order/,
    )
  })

  it('rejects PDF when locked_number token is corrupted', async () => {
    vi.mocked(extractPdfText).mockResolvedValueOnce({
      numpages: 1,
      text: 'Ada Lovelace\nEXPERIENCE\nReduced p99 latency by 3.5%\nSKILLS\nTypeScript',
    })

    await expect(
      verifyPdfTextLayer(Buffer.from('%PDF-mock'), sampleDraft, ['Saved $50k annually']),
    ).rejects.toThrow(/locked numeric token/)
  })
})
