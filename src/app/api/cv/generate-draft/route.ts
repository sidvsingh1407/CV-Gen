import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { cvSelectorOutputSchema } from '@/lib/schemas/cvSelector'
import { generateDraftForRun } from '@/lib/services/runs'
import { handleRouteError } from '@/lib/api/routeHelpers'

const generateDraftRequestSchema = z.object({
  runId: z.string().uuid(),
  selection: cvSelectorOutputSchema.optional(),
})

export async function POST(req: Request) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const body = await req.json()
    const { runId, selection } = generateDraftRequestSchema.parse(body)
    const result = await generateDraftForRun(authResult.userId, runId, selection)
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to generate CV draft')
  }
}
