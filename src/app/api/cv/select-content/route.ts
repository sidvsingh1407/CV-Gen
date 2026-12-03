import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { selectContentForRun } from '@/lib/services/runs'
import { handleRouteError } from '@/lib/api/routeHelpers'

const selectContentRequestSchema = z.object({
  runId: z.string().uuid(),
})

export async function POST(req: Request) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const body = await req.json()
    const { runId } = selectContentRequestSchema.parse(body)
    const result = await selectContentForRun(authResult.userId, runId)
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to select CV content')
  }
}
