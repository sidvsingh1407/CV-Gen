import { NextResponse } from 'next/server'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { getRunDetails } from '@/lib/services/runs'
import { handleRouteError, parseUuidParam } from '@/lib/api/routeHelpers'

type RouteContext = { params: Promise<{ runId: string }> }

export async function GET(_req: Request, context: RouteContext) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  const { runId: rawRunId } = await context.params
  const runId = parseUuidParam(rawRunId, 'runId')
  if (!runId) {
    return NextResponse.json({ error: 'Run not found' }, { status: 404 })
  }

  try {
    const details = await getRunDetails(authResult.userId, runId)
    return NextResponse.json(details, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to load run')
  }
}
