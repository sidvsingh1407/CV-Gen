import crypto from 'crypto'
import type { BrowserContext } from '@playwright/test'
import { EntryType, FactKind, PrismaClient, Visibility } from '@prisma/client'

export type SeededE2EContext = {
  userId: string
  sessionToken: string
  cleanup: () => Promise<void>
}

export async function seedAuthenticatedUser(
  context: BrowserContext,
): Promise<SeededE2EContext | null> {
  if (!process.env.DATABASE_URL) {
    return null
  }

  const prisma = new PrismaClient()
  try {
    const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`
    const sessionToken = crypto.randomBytes(32).toString('hex')
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000)

    const user = await prisma.user.create({
      data: {
        email,
        name: 'Ada Lovelace',
        sessions: {
          create: {
            sessionToken,
            expires,
          },
        },
        profile: {
          create: {
            header: {
              fullName: 'Ada Lovelace',
              email,
            },
            entries: {
              create: {
                type: EntryType.experience,
                title: 'Senior TypeScript Engineer',
                organization: 'Analytical Engines',
                start: '2022-01',
                end: 'Ongoing',
                visibility: Visibility.always,
                facts: {
                  create: [
                    {
                      text: 'Built TypeScript and React web applications reducing latency by 3.5%',
                      kind: FactKind.locked_number,
                    },
                  ],
                },
              },
            },
          },
        },
      },
    })

    await context.addCookies([
      {
        name: 'authjs.session-token',
        value: sessionToken,
        domain: 'localhost',
        path: '/',
        httpOnly: true,
        sameSite: 'Lax',
        expires: Math.floor(expires.getTime() / 1000),
      },
    ])

    return {
      userId: user.id,
      sessionToken,
      cleanup: async () => {
        await prisma.user.delete({ where: { id: user.id } }).catch(() => undefined)
        await prisma.$disconnect()
      },
    }
  } catch {
    await prisma.$disconnect().catch(() => undefined)
    return null
  }
}
