import { Suspense } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { getConfiguredOAuthProviders, signIn } from '@/lib/auth/config'
import { getAuthenticatedUserId } from '@/lib/auth/session'

function sanitizeCallbackUrl(raw?: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return '/profile'
  }
  return raw
}

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>
}) {
  await connection()
  const params = await searchParams
  const callbackUrl = sanitizeCallbackUrl(params.callbackUrl)
  const existingUserId = await getAuthenticatedUserId()

  if (existingUserId) {
    redirect(callbackUrl)
  }

  const providers = getConfiguredOAuthProviders()

  return (
    <div className="w-full max-w-md bg-white rounded-lg shadow-sm border border-gray-200 p-8 space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-bold text-gray-900">Sign in to CV Generator</h1>
        <p className="text-sm text-gray-600">
          Use an OAuth account to access your master profile, fit reports, and verified CV drafts.
        </p>
      </div>

      {params.error && (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-sm text-red-700">
          Authentication failed. Please try again.
        </div>
      )}

      <div className="space-y-3">
        {providers.map((provider) => (
          <form
            key={provider.id}
            action={async () => {
              'use server'
              await signIn(provider.id, { redirectTo: callbackUrl })
            }}
          >
            <button
              type="submit"
              disabled={!provider.enabled}
              className="w-full py-2.5 px-4 rounded-md border border-gray-300 bg-white text-gray-900 font-medium hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              Continue with {provider.name}
              {!provider.enabled && ' (Not configured)'}
            </button>
          </form>
        ))}
      </div>

      <div className="text-center text-sm text-gray-500">
        <Link href="/" className="text-blue-600 hover:underline">
          Back to Home
        </Link>
      </div>
    </div>
  )
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>
}) {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
      <Suspense
        fallback={
          <div className="w-full max-w-md bg-white rounded-lg shadow-sm border border-gray-200 p-8 text-center text-gray-500">
            Loading sign-in options...
          </div>
        }
      >
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
