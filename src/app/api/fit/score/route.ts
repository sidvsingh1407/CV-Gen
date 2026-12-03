import { NextResponse } from 'next/server'
import { z } from 'zod'
import { ContextMode } from '@prisma/client'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { jdParsedSchema } from '@/lib/schemas/jdParser'
import { createAndScoreRun } from '@/lib/services/runs'
import { handleRouteError } from '@/lib/api/routeHelpers'

const fitScoreRequestSchema = z
  .object({
    jd: jdParsedSchema.optional(),
    jdText: z.string().min(1).max(30000).optional(),
    company: z.string().max(200).optional(),
    roleTitle: z.string().max(200).optional(),
    contextMode: z.nativeEnum(ContextMode).optional(),
    threshold: z.number().int().min(0).max(100).optional(),
  })
  .refine((data) => Boolean(data.jd || data.jdText), {
    message: 'Either jd or jdText is required',
  })

export async function POST(req: Request) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const body = await req.json()
    const parsed = fitScoreRequestSchema.parse(body)
    const { run, scoreResult } = await createAndScoreRun(authResult.userId, parsed)

    return NextResponse.json(
      {
        ...scoreResult,
        runId: run.id,
      },
      { status: 200 },
    )
  } catch (error) {
    return handleRouteError(error, 'Failed to score fit')
  }
}
