import { NextResponse } from 'next/server'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { entrySchema } from '@/lib/schemas/profile'
import { createEntry, getOrCreateProfile, listEntries } from '@/lib/services/profile'
import { emptyStringToNull, handleRouteError } from '@/lib/api/routeHelpers'

export async function GET() {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const entries = await listEntries(authResult.userId)
    return NextResponse.json(entries, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to fetch entries')
  }
}

export async function POST(req: Request) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const body = await req.json()
    const normalized = {
      ...body,
      organization: emptyStringToNull(body?.organization),
      start: emptyStringToNull(body?.start),
      end: emptyStringToNull(body?.end),
      placement: emptyStringToNull(body?.placement),
    }
    const parsed = entrySchema.parse(normalized)
    await getOrCreateProfile(authResult.userId)
    const entry = await createEntry(authResult.userId, parsed)
    return NextResponse.json(entry, { status: 201 })
  } catch (error) {
    return handleRouteError(error, 'Failed to create entry')
  }
}
