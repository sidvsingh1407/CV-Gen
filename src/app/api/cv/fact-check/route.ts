import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { cvDraftSchema } from '@/lib/schemas/cvDraft'
import { saveEditedDraftAndFactCheck } from '@/lib/services/runs'
import { handleRouteError } from '@/lib/api/routeHelpers'

const requestSchema = z.object({
  runId: z.string().uuid(),
  draft: cvDraftSchema,
})

export async function POST(req: Request) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const body = await req.json()
    const parsedBody = requestSchema.parse(body)

    const { runId, cvVersionId, factCheckResult } = await saveEditedDraftAndFactCheck(
      authResult.userId,
      parsedBody.runId,
      parsedBody.draft,
    )

    return NextResponse.json(
      {
        ...factCheckResult,
        runId,
        cvVersionId,
      },
      { status: 200 },
    )
  } catch (error) {
    return handleRouteError(error, 'Failed to run fact check')
  }
}
