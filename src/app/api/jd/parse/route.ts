import { NextResponse } from 'next/server'
import { requireAuthenticatedUserId } from '@/lib/auth/session'
import { parseJdService } from '@/lib/services/jdParser'
import { handleRouteError } from '@/lib/api/routeHelpers'

export async function POST(req: Request) {
  const authResult = await requireAuthenticatedUserId()
  if (authResult.errorResponse) return authResult.errorResponse

  try {
    const body = await req.json()
    const result = parseJdService(body)
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return handleRouteError(error, 'Failed to parse Job Description')
  }
}
