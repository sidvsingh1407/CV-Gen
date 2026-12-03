import { PDFParse } from 'pdf-parse'

export async function extractPdfText(
  buffer: Buffer,
): Promise<{ text: string; numpages: number }> {
  const parser = new PDFParse({ data: buffer })
  try {
    const result = await parser.getText()
    return {
      text: result.text ?? '',
      numpages: result.total ?? 0,
    }
  } finally {
    await parser.destroy().catch(() => undefined)
  }
}
