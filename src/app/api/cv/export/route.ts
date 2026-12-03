import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { renderDocument } from '@/lib/services/render'
import { LibreOfficeBusyError } from '@/lib/services/render/pdf'
import { PdfIntegrityError } from '@/lib/services/render/verify'
import { RunServiceError, verifyAndLoadVersionForExport } from '@/lib/services/runs'

const exportRequestSchema = z.object({
  runId: z.string().uuid(),
  cvVersionId: z.string().uuid(),
  format: z.enum(['docx', 'pdf']),
})

export async function POST(req: Request) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const body = await req.json()
    const parsedRequest = exportRequestSchema.parse(body)

    const { draft, factCheckResult, lockedFactTexts } = await verifyAndLoadVersionForExport(
      authResult.userId,
      parsedRequest.runId,
      parsedRequest.cvVersionId,
    )

    const { buffer, contentType, filename } = await renderDocument(
      { draft, format: parsedRequest.format },
      factCheckResult,
      { lockedFactTexts },
    )

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Validation Error', details: error.issues },
        { status: 400 },
      )
    }

    if (error instanceof RunServiceError) {
      if (error.code === 'NOT_FOUND') {
        return NextResponse.json({ error: error.message }, { status: 404 })
      }
      if (error.code === 'FORBIDDEN') {
        return NextResponse.json({ error: error.message }, { status: 403 })
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    if (error instanceof PdfIntegrityError) {
      return NextResponse.json({ error: error.message }, { status: 422 })
    }

    if (error instanceof LibreOfficeBusyError) {
      return NextResponse.json(
        { error: error.message },
        { status: 503, headers: { 'Retry-After': '5' } },
      )
    }

    const errorMessage = error instanceof Error ? error.message : 'Failed to export document'
    if (errorMessage.includes('PDF conversion is currently unavailable')) {
      return NextResponse.json({ error: errorMessage }, { status: 501 })
    }

    return NextResponse.json({ error: errorMessage }, { status: 500 })
  }
}
