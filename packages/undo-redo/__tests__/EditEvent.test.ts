import { EditEvent } from '../src/EditEvent'

type Doc = { caption: string; stickers: string[] }

const empty: Doc = { caption: '', stickers: [] }

describe('EditEvent.between', () => {
  it('returns null when nothing changed', () => {
    expect(EditEvent.between(empty, { ...empty }, { at: 0 })).toBeNull()
  })

  it('keeps only the changed fields, before and after', () => {
    const next = { ...empty, caption: 'hi' }
    const edit = EditEvent.between(empty, next, { at: 0 })

    expect(edit?.before).toEqual({ caption: '' })
    expect(edit?.after).toEqual({ caption: 'hi' })
    expect(edit?.changedKeys).toEqual(['caption'])
  })

  it('compares fields by reference, so a new array with the same items is a change', () => {
    const edit = EditEvent.between(empty, { ...empty, stickers: [] }, { at: 0 })
    expect(edit?.changedKeys).toEqual(['stickers'])
  })

  it('uses the describer for the label', () => {
    const next = { ...empty, caption: 'hi' }
    const edit = EditEvent.between(empty, next, { at: 0, describe: () => ({ label: 'Edit caption' }) })

    expect(edit?.label).toBe('Edit caption')
  })

  it('falls back to a generic label', () => {
    expect(EditEvent.between(empty, { ...empty, caption: 'hi' }, { at: 0 })?.label).toBe('Edit')
  })
})
