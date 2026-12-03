import { test, expect } from '@playwright/test'
import { seedAuthenticatedUser } from './fixtures/auth'

test('landing page loads and displays correct title', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/CV Generator/)
  await expect(page.locator('h1')).toContainText('CV Generator')
})

test('login page renders OAuth sign-in options', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Sign in to CV Generator' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Continue with GitHub/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Continue with Google/ })).toBeVisible()
})

test('authenticated user can run fit report, generate CV, reload editor from DB, fact-check, and export DOCX', async ({
  page,
  context,
}) => {
  const seeded = await seedAuthenticatedUser(context)
  test.skip(!seeded, 'Requires reachable PostgreSQL DATABASE_URL for DB-backed session E2E')
  if (!seeded) return

  try {
    await page.goto('/profile')
    await expect(page.getByText('Ada Lovelace')).toBeVisible()

    await page.goto('/fit-report')
    await page
      .getByPlaceholder('Paste Job Description here...')
      .fill('Senior TypeScript Engineer\nRequired Skills:\n- TypeScript\n- React')
    await page.getByRole('button', { name: 'Generate Fit Report' }).click()
    await expect(page.getByText('Overall Assessment')).toBeVisible()

    await page.getByLabel('Proceed').click()
    await page.getByRole('button', { name: 'Save Decision' }).click()
    await expect(page.getByText('Decision saved successfully!')).toBeVisible()

    await page.getByRole('button', { name: 'Generate CV Draft' }).click()
    await page.waitForURL(/\/cv\/editor\?runId=/)

    // Prove editor hydrates from PostgreSQL rather than localStorage
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await expect(page.getByText('Ada Lovelace')).toBeVisible()

    await page.getByRole('button', { name: 'Run Fact Check' }).click()
    await expect(page.getByText('Status: PASSED')).toBeVisible()

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export DOCX' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toBe('resume.docx')
  } finally {
    await seeded.cleanup()
  }
})
