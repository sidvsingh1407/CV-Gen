import { CvDraftOutput } from '@/lib/schemas/cvDraft'
import { extractNumericTokens } from '@/lib/services/factCheck'
import { extractPdfText } from './pdfText'

export class PdfIntegrityError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PdfIntegrityError'
  }
}

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * Verifies that a rendered PDF has a readable linear text layer preserving
 * header, section order, bullet claims, and locked numeric tokens.
 */
export async function verifyPdfTextLayer(
  pdfBuffer: Buffer,
  draft: CvDraftOutput,
  lockedFactTexts: string[] = [],
): Promise<{ numpages: number; extractedLength: number }> {
  const parsed = await extractPdfText(pdfBuffer)
  const rawText = parsed?.text ?? ''
  const normalizedPdf = collapseWhitespace(rawText).toLowerCase()

  if (!normalizedPdf || (parsed?.numpages ?? 0) < 1) {
    throw new PdfIntegrityError('Rendered PDF has an empty or unreadable text layer.')
  }

  if (draft.header?.fullName) {
    const expectedName = collapseWhitespace(draft.header.fullName).toLowerCase()
    if (expectedName && !normalizedPdf.includes(expectedName)) {
      throw new PdfIntegrityError(
        `Rendered PDF text layer is missing header name "${draft.header.fullName}".`,
      )
    }
  }

  let searchCursor = 0
  for (const section of draft.sections) {
    if (section.items.length === 0) continue

    const headingNeedle = collapseWhitespace(section.heading).toLowerCase()
    if (headingNeedle) {
      const idx = normalizedPdf.indexOf(headingNeedle, searchCursor)
      if (idx === -1) {
        throw new PdfIntegrityError(
          `Rendered PDF text layer failed linear reading-order check for section "${section.heading}".`,
        )
      }
      searchCursor = idx + headingNeedle.length
    }

    for (const item of section.items) {
      const itemNeedle = collapseWhitespace(item.text).toLowerCase()
      if (itemNeedle && !normalizedPdf.includes(itemNeedle)) {
        throw new PdfIntegrityError(
          `Rendered PDF text layer is missing draft claim "${item.text.slice(0, 60)}".`,
        )
      }
    }
  }

  for (const factText of lockedFactTexts) {
    for (const token of extractNumericTokens(factText)) {
      if (!normalizedPdf.includes(token.toLowerCase())) {
        throw new PdfIntegrityError(
          `Rendered PDF text layer lost locked numeric token "${token}".`,
        )
      }
    }
  }

  return {
    numpages: parsed.numpages,
    extractedLength: normalizedPdf.length,
  }
}
