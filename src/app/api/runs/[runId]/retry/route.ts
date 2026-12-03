import { NextResponse } from 'next/server'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { retryFailedRun } from '@/lib/services/runs'
import { handleRouteError, parseUuidParam } from '@/lib/api/routeHelpers'

type RouteContext = { params: Promise<{ runId: string }> }

export async function POST(_req: Request, context: RouteContext) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  const { runId: rawRunId } = await context.params
  const runId = parseUuidParam(rawRunId, 'runId')
  if (!runId) {
    return NextResponse.json({ error: 'Run not found' }, { status: 404 })
  }

  try {
    const run = await retryFailedRun(authResult.userId, runId)
    return NextResponse.json(run, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to retry run')
  }
}
