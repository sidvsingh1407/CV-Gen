import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { fitDecisionRecordSchema } from '@/lib/schemas/fitDecision'
import { recordFitDecision } from '@/lib/services/runs'
import { handleRouteError } from '@/lib/api/routeHelpers'

const persistedDecisionSchema = fitDecisionRecordSchema.extend({
  runId: z.string().uuid(),
})

export async function POST(req: Request) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const body = await req.json()
    const parsed = persistedDecisionSchema.parse(body)
    const { run, fitResult } = await recordFitDecision(authResult.userId, parsed.runId, {
      decision: parsed.decision,
      note: parsed.note,
      overrideFlag: parsed.overrideFlag,
    })

    return NextResponse.json({ success: true, decision: parsed, run, fitResult }, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to record decision')
  }
}
