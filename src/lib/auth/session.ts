import { NextResponse } from 'next/server'
import { auth } from './config'

/**
 * Resolves the verified authenticated user ID from the active database-backed session.
 * Returns null when unauthenticated or when no valid session exists.
 */
export async function getAuthenticatedUserId(): Promise<string | null> {
  const session = await auth()
  const userId = session?.user?.id
  return typeof userId === 'string' && userId.length > 0 ? userId : null
}

export function unauthorizedResponse() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}

export async function requireAuthenticatedUserId(): Promise<
  { userId: string; errorResponse?: never } | { userId?: never; errorResponse: NextResponse }
> {
  const userId = await getAuthenticatedUserId()
  if (!userId) {
    return { errorResponse: unauthorizedResponse() }
  }
  return { userId }
}
