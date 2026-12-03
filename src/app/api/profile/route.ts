import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { headerSchema } from '@/lib/schemas/profile'
import {
  getOrCreateProfile,
  getProfile,
  createProfile,
  updateProfileHeader,
  updateEducationSettings,
} from '@/lib/services/profile'
import { handleRouteError } from '@/lib/api/routeHelpers'

const patchProfileSchema = z
  .object({
    header: headerSchema.partial().optional(),
    showMarks: z.boolean().optional(),
  })
  .refine((data) => data.header !== undefined || data.showMarks !== undefined, {
    message: 'At least one of header or showMarks must be provided',
  })

const createProfileSchema = z.object({
  header: headerSchema.optional(),
})

export async function GET() {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const profile = await getOrCreateProfile(authResult.userId)
    return NextResponse.json(profile, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to fetch profile')
  }
}

export async function POST(req: Request) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const existing = await getProfile(authResult.userId)
    if (existing) {
      return NextResponse.json(existing, { status: 200 })
    }

    const body = await req.json().catch(() => ({}))
    const parsed = createProfileSchema.parse(body)
    const created = await createProfile(authResult.userId, parsed.header ?? { fullName: '' })
    return NextResponse.json(created, { status: 201 })
  } catch (error) {
    return handleRouteError(error, 'Failed to create profile')
  }
}

export async function PATCH(req: Request) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const body = await req.json()
    const parsed = patchProfileSchema.parse(body)

    await getOrCreateProfile(authResult.userId)

    let updated = null
    if (parsed.header !== undefined) {
      updated = await updateProfileHeader(authResult.userId, parsed.header)
    }
    if (parsed.showMarks !== undefined) {
      updated = await updateEducationSettings(authResult.userId, parsed.showMarks)
    }

    const profile = await getProfile(authResult.userId)
    return NextResponse.json(profile ?? updated, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to update profile')
  }
}
