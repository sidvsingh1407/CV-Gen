import crypto from 'crypto'
import { CheckVerdict, ContextMode, Prisma, RunStatus, Source } from '@prisma/client'
import prisma from '@/lib/db'
import { env } from '@/env'
import { jdParsedSchema, JdParsedResult } from '@/lib/schemas/jdParser'
import { cvDraftSchema, CvDraftOutput, draftHeaderSchema, DraftHeader } from '@/lib/schemas/cvDraft'
import { CvSelectorOutput } from '@/lib/schemas/cvSelector'
import { FactCheckResult } from '@/lib/schemas/factCheck'
import { FitDecision } from '@/lib/schemas/fitDecision'
import { parseJd } from './jdParser'
import { scoreFit } from './fitScoring'
import { selectCvContent, ProfileEntryWithFacts } from './cvSelector'
import { generateCvDraft } from './cvWriter'
import { runFactCheck } from './factCheck'
import { getPreferences } from './preferences'

export class RunServiceError extends Error {
  constructor(
    message: string,
    public code: 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID_STATE' | 'RATE_LIMITED' | 'BAD_REQUEST',
  ) {
    super(message)
    this.name = 'RunServiceError'
  }
}

function sortJsonKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJsonKeys)
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return Object.keys(record)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = sortJsonKeys(record[key])
        return acc
      }, {})
  }
  return value
}

export function computeContentHash(cv: CvDraftOutput): string {
  const canonical = JSON.stringify(sortJsonKeys(cv))
  return crypto.createHash('sha256').update(canonical).digest('hex')
}

export function mapFactCheckToCheckLogs(
  runId: string,
  cvVersionId: string,
  draft: CvDraftOutput,
  factCheckResult: FactCheckResult,
): Prisma.CheckLogCreateManyInput[] {
  const issuesByItem = new Map<string, FactCheckResult['issues']>()
  for (const issue of factCheckResult.issues) {
    const existing = issuesByItem.get(issue.draftItemId) ?? []
    existing.push(issue)
    issuesByItem.set(issue.draftItemId, existing)
  }

  const logs: Prisma.CheckLogCreateManyInput[] = []
  for (const section of draft.sections) {
    for (const item of section.items) {
      const itemIssues = issuesByItem.get(item.id) ?? []
      const hasBlocking = itemIssues.some((i) => i.severity === 'blocking')
      const hasUnsupported = itemIssues.some(
        (i) =>
          i.severity === 'blocking' ||
          i.category === 'unsupported_claim' ||
          i.category === 'numerical_mismatch',
      )
      const hasPartial = itemIssues.some(
        (i) => i.severity === 'warning' || i.severity === 'major',
      )

      let verdict: CheckVerdict = CheckVerdict.supported
      if (hasUnsupported) {
        verdict = CheckVerdict.unsupported
      } else if (hasPartial) {
        verdict = CheckVerdict.partly_supported
      }

      logs.push({
        runId,
        cvVersionId,
        bulletId: item.id,
        citedFactIds: item.sourceFactIds ?? [],
        layer1Result: !hasBlocking,
        layer2Verdict: verdict,
        reason:
          itemIssues.length > 0 ? itemIssues.map((i) => i.explanation).join('; ') : null,
        retries: 0,
      })
    }
  }

  return logs
}

async function loadAuthoritativeContext(userId: string) {
  const [profile, preferences] = await Promise.all([
    prisma.profile.findUnique({
      where: { userId },
      include: {
        entries: {
          include: {
            facts: {
              orderBy: { createdAt: 'asc' },
            },
          },
          orderBy: { displayOrder: 'asc' },
        },
      },
    }),
    getPreferences(userId),
  ])

  const parsedHeader = profile?.header
    ? draftHeaderSchema.safeParse(profile.header)
    : null
  const headerData: DraftHeader | undefined = parsedHeader?.success
    ? parsedHeader.data
    : undefined

  return {
    profile,
    profileEntries: (profile?.entries ?? []) as ProfileEntryWithFacts[],
    headerData,
    preferences,
  }
}

export async function createAndScoreRun(
  userId: string,
  input: {
    jdText?: string
    jd?: JdParsedResult
    company?: string
    roleTitle?: string
    contextMode?: ContextMode
    threshold?: number
  },
) {
  const jdParsed: JdParsedResult = input.jd
    ? jdParsedSchema.parse(input.jd)
    : parseJd(input.jdText ?? '')
  const jdText =
    input.jdText && input.jdText.trim().length > 0
      ? input.jdText.trim()
      : `${jdParsed.jobTitle ?? ''} ${jdParsed.companyName ?? ''}`.trim() || 'Structured JD'

  const { profileEntries, preferences } = await loadAuthoritativeContext(userId)
  const threshold = input.threshold ?? preferences.fitThreshold ?? 70

  const run = await prisma.$transaction(async (tx) => {
    const quotaUpdate = await tx.user.updateMany({
      where: {
        id: userId,
        dailyRunCount: { lt: env.DAILY_RUN_LIMIT },
      },
      data: {
        dailyRunCount: { increment: 1 },
      },
    })

    if (quotaUpdate.count === 0) {
      const userExists = await tx.user.findUnique({ where: { id: userId }, select: { id: true } })
      if (!userExists) {
        throw new RunServiceError('User not found', 'NOT_FOUND')
      }
      throw new RunServiceError('Daily run limit exceeded', 'RATE_LIMITED')
    }

    return tx.run.create({
      data: {
        userId,
        jdText,
        jdParsed: jdParsed as Prisma.InputJsonValue,
        company: input.company?.trim() || jdParsed.companyName || 'Unknown Company',
        roleTitle: input.roleTitle?.trim() || jdParsed.jobTitle || 'Target Role',
        contextMode: input.contextMode ?? ContextMode.open_market,
        threshold,
        status: RunStatus.processing,
      },
    })
  })

  try {
    const scoreResult = scoreFit({
      jd: jdParsed,
      profileEntries,
      excludedEntryIds: preferences.excludedEntryIds,
      threshold,
    })

    const fitResult = await prisma.fitResult.create({
      data: {
        runId: run.id,
        requirementScores: scoreResult.requirements as unknown as Prisma.InputJsonValue,
        domainPercentages: (scoreResult.scoreBreakdown ?? {}) as unknown as Prisma.InputJsonValue,
        total: scoreResult.score ?? 0,
        stabilityFlag: scoreResult.uncertainties.length > 0,
        decision: 'undecided',
        overrideFlag: false,
      },
    })

    return {
      run,
      fitResult,
      scoreResult,
    }
  } catch (error) {
    await prisma.run.update({
      where: { id: run.id },
      data: {
        status: RunStatus.failed,
        errorMessage: error instanceof Error ? error.message : 'Failed to score fit',
      },
    })
    throw error
  }
}

export async function recordFitDecision(
  userId: string,
  runId: string,
  input: { decision: FitDecision; note?: string; overrideFlag?: boolean },
) {
  const run = await prisma.run.findFirst({
    where: { id: runId, userId },
    include: { fitResult: true },
  })

  if (!run) {
    throw new RunServiceError('Run not found', 'NOT_FOUND')
  }
  if (!run.fitResult) {
    throw new RunServiceError('Fit result not found for this run', 'INVALID_STATE')
  }

  const belowThreshold = run.fitResult.total < run.threshold
  const effectiveOverride = input.overrideFlag ?? (input.decision === 'proceed' && belowThreshold)
  const nextStatus =
    input.decision === 'do_not_proceed'
      ? RunStatus.cancelled
      : run.status === RunStatus.cancelled
        ? RunStatus.processing
        : run.status

  const [updatedFitResult, updatedRun] = await prisma.$transaction([
    prisma.fitResult.update({
      where: { id: run.fitResult.id },
      data: {
        decision: input.decision,
        decisionNote: input.note ?? null,
        overrideFlag: effectiveOverride,
      },
    }),
    prisma.run.update({
      where: { id: run.id },
      data: { status: nextStatus },
    }),
  ])

  return { run: updatedRun, fitResult: updatedFitResult }
}

function extractJdFromRun(run: { jdText: string; jdParsed: Prisma.JsonValue | null }): JdParsedResult {
  if (run.jdParsed) {
    const parsed = jdParsedSchema.safeParse(run.jdParsed)
    if (parsed.success) return parsed.data
  }
  return parseJd(run.jdText)
}

export async function selectContentForRun(userId: string, runId: string) {
  const run = await prisma.run.findFirst({
    where: { id: runId, userId },
    include: { fitResult: true },
  })
  if (!run) {
    throw new RunServiceError('Run not found', 'NOT_FOUND')
  }

  const { profileEntries, preferences } = await loadAuthoritativeContext(userId)
  const jd = extractJdFromRun(run)

  return selectCvContent({
    jd,
    profileEntries,
    preferences,
  })
}

export async function generateDraftForRun(
  userId: string,
  runId: string,
  selectionOverride?: CvSelectorOutput,
) {
  const run = await prisma.run.findFirst({
    where: { id: runId, userId },
    include: {
      fitResult: true,
      cvVersions: {
        orderBy: { versionNumber: 'desc' },
        take: 1,
      },
    },
  })

  if (!run) {
    throw new RunServiceError('Run not found', 'NOT_FOUND')
  }
  if (run.status === RunStatus.cancelled) {
    throw new RunServiceError('Cannot generate draft for a cancelled run', 'INVALID_STATE')
  }
  if (run.fitResult && run.fitResult.decision !== 'proceed') {
    throw new RunServiceError(
      'Fit decision must be set to "proceed" before generating a CV draft',
      'FORBIDDEN',
    )
  }

  const { profileEntries, headerData, preferences } = await loadAuthoritativeContext(userId)
  const jd = extractJdFromRun(run)

  try {
    const selection =
      selectionOverride ??
      selectCvContent({
        jd,
        profileEntries,
        preferences,
      })

    const draft = generateCvDraft({
      jd,
      selection,
      profileEntries,
      headerData,
      preferences,
    })

    const factCheckResult = runFactCheck({
      draft,
      profileEntries,
      preferences,
    })

    const nextVersionNumber = (run.cvVersions[0]?.versionNumber ?? 0) + 1
    const contentHash = computeContentHash(draft)

    const cvVersion = await prisma.$transaction(async (tx) => {
      const createdVersion = await tx.cvVersion.create({
        data: {
          runId: run.id,
          versionNumber: nextVersionNumber,
          contentHash,
          cv: draft as unknown as Prisma.InputJsonValue,
          source: Source.generated,
        },
      })

      const logs = mapFactCheckToCheckLogs(run.id, createdVersion.id, draft, factCheckResult)
      if (logs.length > 0) {
        await tx.checkLog.createMany({ data: logs })
      }

      await tx.run.update({
        where: { id: run.id },
        data: { status: RunStatus.completed, errorMessage: null },
      })

      return createdVersion
    })

    return {
      runId: run.id,
      cvVersionId: cvVersion.id,
      draft,
      factCheckResult,
    }
  } catch (error) {
    await prisma.run.update({
      where: { id: run.id },
      data: {
        status: RunStatus.failed,
        errorMessage: error instanceof Error ? error.message : 'Failed to generate CV draft',
      },
    })
    throw error
  }
}

export async function saveEditedDraftAndFactCheck(
  userId: string,
  runId: string,
  draft: CvDraftOutput,
) {
  const run = await prisma.run.findFirst({
    where: { id: runId, userId },
    include: {
      cvVersions: {
        orderBy: { versionNumber: 'desc' },
        take: 1,
      },
    },
  })

  if (!run) {
    throw new RunServiceError('Run not found', 'NOT_FOUND')
  }

  const { profileEntries, preferences } = await loadAuthoritativeContext(userId)
  const factCheckResult = runFactCheck({
    draft,
    profileEntries,
    preferences,
  })

  const contentHash = computeContentHash(draft)
  const latest = run.cvVersions[0]

  const cvVersion = await prisma.$transaction(async (tx) => {
    let targetVersionId: string
    if (latest && latest.contentHash === contentHash) {
      targetVersionId = latest.id
      await tx.checkLog.deleteMany({ where: { cvVersionId: targetVersionId } })
    } else {
      const created = await tx.cvVersion.create({
        data: {
          runId: run.id,
          versionNumber: (latest?.versionNumber ?? 0) + 1,
          contentHash,
          cv: draft as unknown as Prisma.InputJsonValue,
          source: Source.edited,
        },
      })
      targetVersionId = created.id
    }

    const logs = mapFactCheckToCheckLogs(run.id, targetVersionId, draft, factCheckResult)
    if (logs.length > 0) {
      await tx.checkLog.createMany({ data: logs })
    }

    return tx.cvVersion.findUniqueOrThrow({ where: { id: targetVersionId } })
  })

  return {
    runId: run.id,
    cvVersionId: cvVersion.id,
    factCheckResult,
  }
}

export async function listRunsForUser(userId: string) {
  return prisma.run.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: {
      fitResult: {
        select: {
          total: true,
          decision: true,
          overrideFlag: true,
        },
      },
      cvVersions: {
        orderBy: { versionNumber: 'desc' },
        take: 1,
        select: {
          id: true,
          versionNumber: true,
          source: true,
          createdAt: true,
        },
      },
    },
  })
}

export async function getRunDetails(userId: string, runId: string) {
  const run = await prisma.run.findFirst({
    where: { id: runId, userId },
    include: {
      fitResult: true,
      cvVersions: {
        orderBy: { versionNumber: 'desc' },
        take: 1,
        include: {
          checkLogs: true,
        },
      },
    },
  })

  if (!run) {
    throw new RunServiceError('Run not found', 'NOT_FOUND')
  }

  const latestCvVersion = run.cvVersions[0] ?? null
  let factCheckResult: FactCheckResult | null = null

  if (latestCvVersion && latestCvVersion.checkLogs.length > 0) {
    const { profileEntries, preferences } = await loadAuthoritativeContext(userId)
    factCheckResult = runFactCheck({
      draft: latestCvVersion.cv as unknown as CvDraftOutput,
      profileEntries,
      preferences,
    })
  }

  return {
    run: {
      id: run.id,
      company: run.company,
      roleTitle: run.roleTitle,
      contextMode: run.contextMode,
      threshold: run.threshold,
      status: run.status,
      errorMessage: run.errorMessage,
      jdText: run.jdText,
      jdParsed: run.jdParsed,
      createdAt: run.createdAt,
      updatedAt: run.updatedAt,
    },
    fitResult: run.fitResult,
    latestCvVersion: latestCvVersion
      ? {
          id: latestCvVersion.id,
          versionNumber: latestCvVersion.versionNumber,
          contentHash: latestCvVersion.contentHash,
          source: latestCvVersion.source,
          cv: latestCvVersion.cv,
          createdAt: latestCvVersion.createdAt,
          checkLogs: latestCvVersion.checkLogs,
        }
      : null,
    factCheckResult,
  }
}

export async function retryFailedRun(userId: string, runId: string) {
  const run = await prisma.run.findFirst({
    where: { id: runId, userId },
  })
  if (!run) {
    throw new RunServiceError('Run not found', 'NOT_FOUND')
  }
  if (run.status !== RunStatus.failed) {
    throw new RunServiceError('Only failed runs can be retried', 'INVALID_STATE')
  }

  return prisma.run.update({
    where: { id: run.id },
    data: {
      status: RunStatus.processing,
      errorMessage: null,
    },
  })
}

export async function verifyAndLoadVersionForExport(
  userId: string,
  runId: string,
  cvVersionId: string,
): Promise<{
  draft: CvDraftOutput
  factCheckResult: FactCheckResult
  lockedFactTexts: string[]
}> {
  const cvVersion = await prisma.cvVersion.findFirst({
    where: {
      id: cvVersionId,
      runId,
      run: { userId },
    },
    include: {
      checkLogs: true,
    },
  })

  if (!cvVersion) {
    throw new RunServiceError('CV version not found', 'NOT_FOUND')
  }

  const draft = cvDraftSchema.parse(cvVersion.cv)
  if (cvVersion.contentHash && computeContentHash(draft) !== cvVersion.contentHash) {
    throw new RunServiceError('Stored CV version integrity mismatch', 'FORBIDDEN')
  }

  if (cvVersion.checkLogs.length === 0) {
    throw new RunServiceError(
      'Export blocked: CV version has not been fact-checked.',
      'FORBIDDEN',
    )
  }

  const hasInvalidLog = cvVersion.checkLogs.some(
    (log) => !log.layer1Result || log.layer2Verdict !== CheckVerdict.supported,
  )
  if (hasInvalidLog) {
    throw new RunServiceError('Export blocked by stored fact-check logs.', 'FORBIDDEN')
  }

  const { profileEntries, preferences } = await loadAuthoritativeContext(userId)
  const factCheckResult = runFactCheck({
    draft,
    profileEntries,
    preferences,
  })

  if (factCheckResult.status !== 'passed') {
    throw new RunServiceError('Export blocked by fact-check result.', 'FORBIDDEN')
  }

  const citedFactIds = new Set<string>()
  for (const section of draft.sections) {
    for (const item of section.items) {
      for (const fid of item.sourceFactIds) {
        citedFactIds.add(fid)
      }
    }
  }

  const lockedFactTexts: string[] = []
  for (const entry of profileEntries) {
    for (const fact of entry.facts) {
      if (fact.kind === 'locked_number' && citedFactIds.has(fact.id)) {
        lockedFactTexts.push(fact.text)
      }
    }
  }

  return {
    draft,
    factCheckResult,
    lockedFactTexts,
  }
}
