'use client'

import React, { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { CvEditor } from '@/components/CvEditor'
import { cvDraftSchema, CvDraftOutput } from '@/lib/schemas/cvDraft'
import { factCheckResultSchema, FactCheckResult } from '@/lib/schemas/factCheck'
import { Button } from '@/components/Button'
import { runsApi } from '@/lib/api/client'

function CvEditorLoader() {
  const [draft, setDraft] = useState<CvDraftOutput | null>(null)
  const [runId, setRunId] = useState<string | null>(null)
  const [cvVersionId, setCvVersionId] = useState<string | null>(null)
  const [factCheckResult, setFactCheckResult] = useState<FactCheckResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  const searchParams = useSearchParams()
  const requestedRunId = searchParams.get('runId')

  useEffect(() => {
    let active = true

    async function loadFromServer() {
      try {
        let targetRunId = requestedRunId
        if (!targetRunId) {
          const runs = await runsApi.listRuns()
          const latestWithCv = Array.isArray(runs)
            ? runs.find((r: { cvVersions?: unknown[] }) => r.cvVersions && r.cvVersions.length > 0)
            : null
          if (!latestWithCv?.id) {
            if (active) setError('No generated CV draft found. Please run a fit report and generate a CV first.')
            return
          }
          targetRunId = latestWithCv.id
        }

        const details = await runsApi.getRun(targetRunId!)
        if (!details?.latestCvVersion?.cv) {
          if (active) setError('No CV draft exists for this run yet. Generate a draft from the Fit Report.')
          return
        }

        const parsedDraft = cvDraftSchema.parse(details.latestCvVersion.cv)
        const parsedFactCheck = details.factCheckResult
          ? factCheckResultSchema.safeParse(details.factCheckResult)
          : null

        if (!active) return
        setRunId(targetRunId!)
        setCvVersionId(details.latestCvVersion.id)
        setDraft(parsedDraft)
        setFactCheckResult(parsedFactCheck?.success ? parsedFactCheck.data : null)
      } catch (e: unknown) {
        if (!active) return
        const message = e instanceof Error ? e.message : 'Failed to load CV draft.'
        setError(`Failed to load draft: ${message}`)
      }
    }

    loadFromServer()
    return () => {
      active = false
    }
  }, [requestedRunId])

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 p-8 flex flex-col items-center justify-center">
        <div className="max-w-md w-full bg-white p-6 shadow rounded space-y-4">
          <h2 className="text-xl font-bold text-red-600">Unable to Load CV Draft</h2>
          <p className="text-gray-700">{error}</p>
          <div className="flex gap-3">
            <Button onClick={() => router.push('/fit-report')}>Go to Fit Report</Button>
            <Button variant="outline" onClick={() => router.push('/')}>
              Go Home
            </Button>
          </div>
        </div>
      </div>
    )
  }

  if (!draft || !runId) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <p className="text-gray-500">Loading editor...</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <CvEditor
        runId={runId}
        initialCvVersionId={cvVersionId}
        initialDraft={draft}
        initialFactCheckResult={factCheckResult}
      />
    </div>
  )
}

export default function CvEditorPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <p className="text-gray-500">Loading editor...</p>
        </div>
      }
    >
      <CvEditorLoader />
    </Suspense>
  )
}
