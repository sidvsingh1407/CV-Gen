import { NextResponse } from 'next/server'
import { z } from 'zod'
import { Visibility } from '@prisma/client'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { entrySchema } from '@/lib/schemas/profile'
import { deleteEntry, getEntry, updateEntry } from '@/lib/services/profile'
import { emptyStringToNull, handleRouteError, parseUuidParam } from '@/lib/api/routeHelpers'

const updateEntrySchema = z.object({
  title: z.string().min(1, 'Title cannot be empty').optional(),
  organization: z.string().nullable().optional(),
  start: z.string().nullable().optional(),
  end: z.string().nullable().optional(),
  visibility: z.nativeEnum(Visibility).optional(),
  placement: z.string().nullable().optional(),
  displayOrder: z.number().int().optional(),
})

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
    const entry = await getEntry(authResult.userId, entryId)
    return NextResponse.json(entry, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to fetch entry')
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  const { id } = await context.params
  const entryId = parseUuidParam(id, 'entryId')
  if (!entryId) {
    return NextResponse.json({ error: 'Entry not found' }, { status: 404 })
  }

  try {
    const body = await req.json()
    const normalized: Record<string, unknown> = { ...body }
    if ('organization' in body) normalized.organization = emptyStringToNull(body.organization)
    if ('start' in body) normalized.start = emptyStringToNull(body.start)
    if ('end' in body) normalized.end = emptyStringToNull(body.end)
    if ('placement' in body) normalized.placement = emptyStringToNull(body.placement)

    const existing = await getEntry(authResult.userId, entryId)
    const merged = {
      type: existing.type,
      title: normalized.title ?? existing.title,
      organization: 'organization' in normalized ? normalized.organization : existing.organization,
      start: 'start' in normalized ? normalized.start : existing.start,
      end: 'end' in normalized ? normalized.end : existing.end,
      visibility: normalized.visibility ?? existing.visibility,
      placement: 'placement' in normalized ? normalized.placement : existing.placement,
      displayOrder: normalized.displayOrder ?? existing.displayOrder,
    }
    entrySchema.parse(merged)
    const parsedPatch = updateEntrySchema.parse(normalized)
    const updated = await updateEntry(authResult.userId, entryId, parsedPatch)
    return NextResponse.json(updated, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to update entry')
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  const { id } = await context.params
  const entryId = parseUuidParam(id, 'entryId')
  if (!entryId) {
    return NextResponse.json({ error: 'Entry not found' }, { status: 404 })
  }

  try {
    await deleteEntry(authResult.userId, entryId)
    return NextResponse.json({ success: true }, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to delete entry')
  }
}
