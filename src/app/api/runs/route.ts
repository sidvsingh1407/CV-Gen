import { NextResponse } from 'next/server'
import { z } from 'zod'
import { ContextMode } from '@prisma/client'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { createAndScoreRun, listRunsForUser } from '@/lib/services/runs'
import { jdParsedSchema } from '@/lib/schemas/jdParser'
import { handleRouteError } from '@/lib/api/routeHelpers'

const createRunSchema = z
  .object({
    jdText: z.string().min(1).max(30000).optional(),
    jd: jdParsedSchema.optional(),
    company: z.string().max(200).optional(),
    roleTitle: z.string().max(200).optional(),
    contextMode: z.nativeEnum(ContextMode).optional(),
    threshold: z.number().int().min(0).max(100).optional(),
  })
  .refine((data) => Boolean(data.jdText || data.jd), {
    message: 'Either jdText or jd must be provided',
  })

export async function GET() {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const runs = await listRunsForUser(authResult.userId)
    return NextResponse.json(runs, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to list runs')
  }
}

export async function POST(req: Request) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const body = await req.json()
    const parsed = createRunSchema.parse(body)
    const { run, fitResult, scoreResult } = await createAndScoreRun(authResult.userId, parsed)
    return NextResponse.json({ runId: run.id, run, fitResult, scoreResult }, { status: 201 })
  } catch (error) {
    return handleRouteError(error, 'Failed to create run')
  }
}
