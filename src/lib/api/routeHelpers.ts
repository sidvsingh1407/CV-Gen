import { NextResponse } from 'next/server'
import { z } from 'zod'
import { ProfileServiceError } from '@/lib/services/profile'
import { RunServiceError } from '@/lib/services/runs'

const uuidSchema = z.string().uuid()

export function parseUuidParam(value: string, _label = 'ID'): string | null {
  const parsed = uuidSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

export function handleRouteError(error: unknown, fallbackMessage: string) {
  if (error instanceof z.ZodError) {
    return NextResponse.json({ error: 'Validation Error', details: error.issues }, { status: 400 })
  }

  if (error instanceof ProfileServiceError) {
    if (error.code === 'FORBIDDEN') {
      return NextResponse.json({ error: error.message }, { status: 403 })
    }
    if (error.code === 'NOT_FOUND') {
      return NextResponse.json({ error: error.message }, { status: 404 })
    }
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  if (error instanceof RunServiceError) {
    if (error.code === 'FORBIDDEN') {
      return NextResponse.json({ error: error.message }, { status: 403 })
    }
    if (error.code === 'NOT_FOUND') {
      return NextResponse.json({ error: error.message }, { status: 404 })
    }
    if (error.code === 'RATE_LIMITED') {
      return NextResponse.json({ error: error.message }, { status: 429 })
    }
    if (error.code === 'INVALID_STATE') {
      return NextResponse.json({ error: error.message }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  const message = error instanceof Error ? error.message : fallbackMessage
  return NextResponse.json({ error: message }, { status: 500 })
}

export function emptyStringToNull(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value === 'string' && value.trim() === '') return null
  return typeof value === 'string' ? value.trim() : undefined
}
