import { NextResponse } from 'next/server'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { factSchema } from '@/lib/schemas/profile'
import { deleteFact, updateFact } from '@/lib/services/profile'
import { emptyStringToNull, handleRouteError, parseUuidParam } from '@/lib/api/routeHelpers'

const updateFactSchema = factSchema.partial()

type RouteContext = { params: Promise<{ id: string }> }

export async function PATCH(req: Request, context: RouteContext) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  const { id } = await context.params
  const factId = parseUuidParam(id, 'factId')
  if (!factId) {
    return NextResponse.json({ error: 'Fact not found' }, { status: 404 })
  }

  try {
    const body = await req.json()
    const normalized: Record<string, unknown> = { ...body }
    if ('evidenceNote' in body) {
      normalized.evidenceNote = emptyStringToNull(body.evidenceNote)
    }
    const parsed = updateFactSchema.parse(normalized)
    const updated = await updateFact(authResult.userId, factId, parsed)
    return NextResponse.json(updated, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to update fact')
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  const { id } = await context.params
  const factId = parseUuidParam(id, 'factId')
  if (!factId) {
    return NextResponse.json({ error: 'Fact not found' }, { status: 404 })
  }

  try {
    await deleteFact(authResult.userId, factId)
    return NextResponse.json({ success: true }, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to delete fact')
  }
}
