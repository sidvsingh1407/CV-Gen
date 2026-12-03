import NextAuth, { type NextAuthConfig } from 'next-auth'
import GitHub from 'next-auth/providers/github'
import Google from 'next-auth/providers/google'
import { PrismaAdapter } from '@auth/prisma-adapter'
import prisma from '@/lib/db'
import { env } from '@/env'

export type OAuthProviderInfo = {
  id: 'github' | 'google'
  name: string
  enabled: boolean
}

export function getConfiguredOAuthProviders(): OAuthProviderInfo[] {
  return [
    {
      id: 'github',
      name: 'GitHub',
      enabled: Boolean(env.AUTH_GITHUB_ID && env.AUTH_GITHUB_SECRET),
    },
    {
      id: 'google',
      name: 'Google',
      enabled: Boolean(env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET),
    },
  ]
}

function buildProviders(): NextAuthConfig['providers'] {
  const providers: NextAuthConfig['providers'] = []

  if (env.AUTH_GITHUB_ID && env.AUTH_GITHUB_SECRET) {
    providers.push(
      GitHub({
        clientId: env.AUTH_GITHUB_ID,
        clientSecret: env.AUTH_GITHUB_SECRET,
      }),
    )
  }

  if (env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET) {
    providers.push(
      Google({
        clientId: env.AUTH_GOOGLE_ID,
        clientSecret: env.AUTH_GOOGLE_SECRET,
      }),
    )
  }

  return providers
}

export const authConfig: NextAuthConfig = {
  adapter: PrismaAdapter(prisma),
  session: {
    strategy: 'database',
  },
  secret:
    env.AUTH_SECRET ||
    (env.NODE_ENV !== 'production' ? 'dev-only-insecure-secret-change-in-prod' : undefined),
  pages: {
    signIn: '/login',
  },
  providers: buildProviders(),
  callbacks: {
    session({ session, user }) {
      if (session.user && user?.id) {
        session.user.id = user.id
      }
      return session
    },
  },
  events: {
    async createUser({ user }) {
      if (!user.id) return
      await prisma.profile.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          header: {
            fullName: user.name ?? '',
            email: user.email ?? '',
          },
        },
      })
    },
  },
}

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig)
