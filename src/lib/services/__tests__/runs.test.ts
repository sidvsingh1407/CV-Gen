import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EntryType, FactKind, RunStatus, Source, Visibility } from '@prisma/client'

vi.mock('@/env', () => ({
  env: {
    DAILY_RUN_LIMIT: 5,
    DATABASE_URL: 'dummy',
    MAX_CV_UPLOAD_MB: 10,
    NODE_ENV: 'test',
  },
}))

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    user: { updateMany: vi.fn(), findUnique: vi.fn() },
    profile: { findUnique: vi.fn() },
    run: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    fitResult: { create: vi.fn(), update: vi.fn() },
    cvVersion: { create: vi.fn(), findUniqueOrThrow: vi.fn() },
    checkLog: { createMany: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(),
  },
}))

vi.mock('@/lib/db', () => ({
  default: mockPrisma,
}))

vi.mock('../preferences', () => ({
  getPreferences: vi.fn().mockResolvedValue({
    version: 1,
    sectionOrder: [
      'header',
      'summary',
      'experience',
      'projects',
      'freelance',
      'certifications',
      'education',
      'skills',
      'positions',
      'volunteer',
    ],
    excludedEntryIds: [],
    tone: 'professional',
    pageMode: 'two_page',
    formatting: {
      fontFamily: 'Arial',
      primaryColor: '#1B3A6B',
      margins: { top: 1, bottom: 1, left: 1, right: 1 },
      linkFormat: 'anchor_text',
    },
    bannedCharacters: [],
    fitThreshold: 70,
  }),
}))

import {
  createAndScoreRun,
  generateDraftForRun,
  recordFitDecision,
  retryFailedRun,
  RunServiceError,
} from '../runs'

const USER_ID = '11111111-1111-4111-8111-111111111111'
const RUN_ID = '22222222-2222-4222-8222-222222222222'
const ENTRY_ID = '33333333-3333-4333-8333-333333333333'
const FACT_ID = '44444444-4444-4444-8444-444444444444'

describe('runs orchestration service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPrisma.$transaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return arg(mockPrisma)
      }
      return Promise.all(arg as Promise<unknown>[])
    })
  })

  it('creates Run, increments dailyRunCount, and persists FitResult', async () => {
    mockPrisma.profile.findUnique.mockResolvedValueOnce({
      id: 'p-1',
      userId: USER_ID,
      header: { fullName: 'Ada Lovelace', email: 'ada@example.com' },
      entries: [
        {
          id: ENTRY_ID,
          profileId: 'p-1',
          type: EntryType.experience,
          title: 'Senior TypeScript Engineer',
          organization: 'Acme',
          start: '2022-01',
          end: null,
          visibility: Visibility.always,
          placement: null,
          displayOrder: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
          facts: [
            {
              id: FACT_ID,
              entryId: ENTRY_ID,
              text: 'Built TypeScript and React systems',
              kind: FactKind.free_text,
              evidenceNote: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          ],
        },
      ],
    })
    mockPrisma.user.updateMany.mockResolvedValueOnce({ count: 1 })
    mockPrisma.run.create.mockResolvedValueOnce({
      id: RUN_ID,
      userId: USER_ID,
      status: RunStatus.processing,
      threshold: 70,
    })
    mockPrisma.fitResult.create.mockResolvedValueOnce({
      id: 'fit-1',
      runId: RUN_ID,
      total: 80,
      decision: 'undecided',
    })

    const res = await createAndScoreRun(USER_ID, {
      jdText: 'Senior TypeScript Engineer\nRequired Skills:\n- TypeScript\n- React',
    })

    expect(res.run.id).toBe(RUN_ID)
    expect(mockPrisma.user.updateMany).toHaveBeenCalledTimes(1)
    expect(mockPrisma.fitResult.create).toHaveBeenCalledTimes(1)
  })

  it('rejects run creation when daily run limit is reached', async () => {
    mockPrisma.profile.findUnique.mockResolvedValueOnce(null)
    mockPrisma.user.updateMany.mockResolvedValueOnce({ count: 0 })
    mockPrisma.user.findUnique.mockResolvedValueOnce({ id: USER_ID })

    await expect(
      createAndScoreRun(USER_ID, { jdText: 'TypeScript Engineer' }),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' })
  })

  it('cancels run when decision is do_not_proceed', async () => {
    mockPrisma.run.findFirst.mockResolvedValueOnce({
      id: RUN_ID,
      userId: USER_ID,
      threshold: 70,
      status: RunStatus.processing,
      fitResult: { id: 'fit-1', total: 40 },
    })
    mockPrisma.fitResult.update.mockResolvedValueOnce({ id: 'fit-1', decision: 'do_not_proceed' })
    mockPrisma.run.update.mockResolvedValueOnce({ id: RUN_ID, status: RunStatus.cancelled })

    const res = await recordFitDecision(USER_ID, RUN_ID, { decision: 'do_not_proceed' })
    expect(res.run.status).toBe(RunStatus.cancelled)
  })

  it('blocks draft generation until FitResult decision is proceed', async () => {
    mockPrisma.run.findFirst.mockResolvedValueOnce({
      id: RUN_ID,
      userId: USER_ID,
      status: RunStatus.processing,
      fitResult: { decision: 'undecided' },
      cvVersions: [],
    })

    await expect(generateDraftForRun(USER_ID, RUN_ID)).rejects.toThrow(RunServiceError)
  })

  it('generates CvVersion (generated), writes CheckLogs, and completes Run', async () => {
    mockPrisma.run.findFirst.mockResolvedValueOnce({
      id: RUN_ID,
      userId: USER_ID,
      status: RunStatus.processing,
      jdText: 'TypeScript Engineer\nRequirements:\n- TypeScript',
      jdParsed: null,
      fitResult: { decision: 'proceed' },
      cvVersions: [],
    })
    mockPrisma.profile.findUnique.mockResolvedValueOnce({
      id: 'p-1',
      userId: USER_ID,
      header: { fullName: 'Ada Lovelace', email: 'ada@example.com' },
      entries: [
        {
          id: ENTRY_ID,
          profileId: 'p-1',
          type: EntryType.experience,
          title: 'TypeScript Engineer',
          organization: 'Acme',
          start: '2022-01',
          end: null,
          visibility: Visibility.always,
          placement: null,
          displayOrder: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
          facts: [
            {
              id: FACT_ID,
              entryId: ENTRY_ID,
              text: 'Shipped TypeScript backend reducing latency by 3.5%',
              kind: FactKind.locked_number,
              evidenceNote: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          ],
        },
      ],
    })
    mockPrisma.cvVersion.create.mockResolvedValueOnce({
      id: '55555555-5555-4555-8555-555555555555',
      runId: RUN_ID,
      versionNumber: 1,
      source: Source.generated,
    })
    mockPrisma.checkLog.createMany.mockResolvedValueOnce({ count: 2 })
    mockPrisma.run.update.mockResolvedValueOnce({ id: RUN_ID, status: RunStatus.completed })

    const res = await generateDraftForRun(USER_ID, RUN_ID)
    expect(res.cvVersionId).toBe('55555555-5555-4555-8555-555555555555')
    expect(res.factCheckResult.status).toBe('passed')
    expect(mockPrisma.checkLog.createMany).toHaveBeenCalledTimes(1)
    expect(mockPrisma.run.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: RunStatus.completed, errorMessage: null } }),
    )
  })

  it('retries failed run cleanly', async () => {
    mockPrisma.run.findFirst.mockResolvedValueOnce({
      id: RUN_ID,
      userId: USER_ID,
      status: RunStatus.failed,
    })
    mockPrisma.run.update.mockResolvedValueOnce({ id: RUN_ID, status: RunStatus.processing })

    const updated = await retryFailedRun(USER_ID, RUN_ID)
    expect(updated.status).toBe(RunStatus.processing)
  })
})
