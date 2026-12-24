import { describe, expect, it } from 'vitest'
import { readXlsx } from '../../files/xlsx'
import { readPptx } from '../../files/pptx'
import { exportAs } from '../export'

const BODY = '# Plan\n\nRead the chapter.\n\n| Item | Cost |\n| --- | --- |\n| Fish | 5 |\n'

describe('saving a document into a folder', () => {
  it('writes the kind its name ends in', async () => {
    expect((await exportAs('a.md', 'Plan', BODY)).toString()).toBe(`${BODY}\n`)
    expect((await exportAs('a.docx', 'Plan', BODY)).subarray(0, 2).toString()).toBe('PK')
    expect(readXlsx(await exportAs('a.xlsx', 'Plan', BODY)).sheets[0].rows[1].map((c) => c?.v)).toEqual(['Fish', 5])
    expect(JSON.stringify(readPptx(await exportAs('a.pptx', 'Plan', BODY)))).toContain('Read the chapter.')
  })

  it('says what it can’t make', async () => {
    await expect(exportAs('a.pdf', 'Plan', BODY)).rejects.toThrow('on a Mac')
    await expect(exportAs('a.exe', 'Plan', BODY)).rejects.toThrow('can be saved as')
    await expect(exportAs('a.xlsx', 'Plan', 'no table')).rejects.toThrow('no tables')
  })
})
