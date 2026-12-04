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

  it('uses the describer for the label and merge key', () => {
    const next = { ...empty, caption: 'hi' }
    const edit = EditEvent.between(empty, next, { at: 0, describe: () => ({ label: 'Edit caption', mergeKey: 'caption' }) })

    expect(edit?.label).toBe('Edit caption')
    expect(edit?.mergeKey).toBe('caption')
  })

  it('falls back to a generic label', () => {
    expect(EditEvent.between(empty, { ...empty, caption: 'hi' }, { at: 0 })?.label).toBe('Edit')
  })
})

describe('EditEvent.absorb', () => {
  it('spans from the first step’s before to the last step’s after', () => {
    const first = new EditEvent<Doc>({ label: 'Type', before: { caption: '' }, after: { caption: 'h' }, at: 0 })
    const second = new EditEvent<Doc>({ label: 'Type', before: { caption: 'h' }, after: { caption: 'hi' }, at: 100 })
    const merged = first.absorb(second)

    expect(merged.before).toEqual({ caption: '' })
    expect(merged.after).toEqual({ caption: 'hi' })
    expect(merged.at).toBe(100)
  })

  it('takes the old value of a field only the later step changed', () => {
    const first = new EditEvent<Doc>({ label: 'Edit', before: { caption: '' }, after: { caption: 'h' }, at: 0 })
    const second = new EditEvent<Doc>({ label: 'Edit', before: { stickers: [] }, after: { stickers: ['poll'] }, at: 100 })

    expect(first.absorb(second).before).toEqual({ caption: '', stickers: [] })
  })
})

describe('EditEvent.withoutMergeKey', () => {
  it('keeps the edit and drops the merge key', () => {
    const edit = new EditEvent<Doc>({ label: 'Move', mergeKey: 'transform:1', before: {}, after: {}, at: 5 })
    const standalone = edit.withoutMergeKey()

    expect(standalone.mergeKey).toBeUndefined()
    expect(standalone.label).toBe('Move')
    expect(standalone.at).toBe(5)
  })
})
