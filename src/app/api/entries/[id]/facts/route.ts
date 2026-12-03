import { NextResponse } from 'next/server'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { factSchema } from '@/lib/schemas/profile'
import { createFact, getFactsForEntry } from '@/lib/services/profile'
import { emptyStringToNull, handleRouteError, parseUuidParam } from '@/lib/api/routeHelpers'

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_req: Request, context: RouteContext) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  const { id } = await context.params
  const entryId = parseUuidParam(id, 'entryId')
  if (!entryId) {
    return NextResponse.json({ error: 'Entry not found' }, { status: 404 })
  }

  try {
    const facts = await getFactsForEntry(authResult.userId, entryId)
    return NextResponse.json(facts, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to fetch facts')
  }
}

export async function POST(req: Request, context: RouteContext) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  const { id } = await context.params
  const entryId = parseUuidParam(id, 'entryId')
  if (!entryId) {
    return NextResponse.json({ error: 'Entry not found' }, { status: 404 })
  }

  try {
    const body = await req.json()
    const normalized = {
      ...body,
      evidenceNote: emptyStringToNull(body?.evidenceNote),
    }
    const parsed = factSchema.parse(normalized)
    const fact = await createFact(authResult.userId, entryId, parsed)
    return NextResponse.json(fact, { status: 201 })
  } catch (error) {
    return handleRouteError(error, 'Failed to create fact')
  }
}
