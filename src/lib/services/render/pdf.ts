import { execFile } from 'child_process'
import { promisify } from 'util'
import os from 'os'
import path from 'path'
import fs from 'fs/promises'
import { pathToFileURL } from 'url'
import { v4 as uuidv4 } from 'uuid'

const execFileAsync = promisify(execFile)

const LIBREOFFICE_TIMEOUT_MS = 15_000
const LIBREOFFICE_MAX_BUFFER_BYTES = 20 * 1024 * 1024
const MAX_CONCURRENT_CONVERSIONS = 2

let activeConversions = 0

export class LibreOfficeBusyError extends Error {
  constructor(message = 'PDF converter is temporarily busy. Please retry shortly.') {
    super(message)
    this.name = 'LibreOfficeBusyError'
  }
}

export async function isLibreOfficeAvailable(): Promise<boolean> {
  try {
    await execFileAsync('libreoffice', ['--version'], { timeout: 5_000 })
    return true
  } catch {
    return false
  }
}

export async function convertDocxToPdf(docxBuffer: Buffer): Promise<Buffer> {
  const isAvailable = await isLibreOfficeAvailable()
  if (!isAvailable) {
    throw new Error(
      'PDF conversion is currently unavailable in this environment (LibreOffice not found).',
    )
  }

  if (activeConversions >= MAX_CONCURRENT_CONVERSIONS) {
    throw new LibreOfficeBusyError()
  }

  activeConversions++
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cv-gen-'))
  const loProfileDir = path.join(tmpDir, 'lo-profile')
  const inputFileName = `${uuidv4()}.docx`
  const inputFilePath = path.join(tmpDir, inputFileName)

  try {
    await fs.mkdir(loProfileDir, { recursive: true })
    await fs.writeFile(inputFilePath, docxBuffer)

    await execFileAsync(
      'libreoffice',
      [
        `--headless`,
        `--norestore`,
        `--nodefault`,
        `-env:UserInstallation=${pathToFileURL(loProfileDir).href}`,
        '--convert-to',
        'pdf',
        inputFilePath,
        '--outdir',
        tmpDir,
      ],
      {
        timeout: LIBREOFFICE_TIMEOUT_MS,
        maxBuffer: LIBREOFFICE_MAX_BUFFER_BYTES,
      },
    )

    const outputFileName = inputFileName.replace('.docx', '.pdf')
    const outputFilePath = path.join(tmpDir, outputFileName)

    const pdfBuffer = await fs.readFile(outputFilePath)
    return pdfBuffer
  } finally {
    activeConversions = Math.max(0, activeConversions - 1)
    try {
      await fs.rm(tmpDir, { recursive: true, force: true })
    } catch (cleanupErr) {
      console.error('Failed to clean up temporary directory:', cleanupErr)
    }
  }
}
