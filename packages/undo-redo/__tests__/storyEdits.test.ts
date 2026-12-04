import { describeStoryEdit, type StoryEditDoc } from '../src/storyEdits'

type Sticker = { id: string; kind: string; x: number; y: number; scale: number; rot: number; text?: string }

const poll: Sticker = { id: '1', kind: 'poll', x: 0, y: 0, scale: 1, rot: 0 }
const empty: StoryEditDoc<Sticker> = { stickers: [], links: [], drawings: [], background: undefined, music: undefined, caption: '' }
const withPoll = { ...empty, stickers: [poll] }

const describeStickers = (before: Sticker[], after: Sticker[]) =>
  describeStoryEdit({ ...empty, stickers: before }, { ...empty, stickers: after }, ['stickers'])

describe('describeStoryEdit', () => {
  it('names added and deleted stickers', () => {
    expect(describeStoryEdit(empty, withPoll, ['stickers']).label).toBe('Add poll')
    expect(describeStoryEdit(withPoll, empty, ['stickers']).label).toBe('Delete poll')
  })

  it('names a move, resize and rotate, merging steps per sticker', () => {
    expect(describeStickers([poll], [{ ...poll, x: 5 }])).toEqual({ label: 'Move poll', mergeKey: 'transform:1' })
    expect(describeStickers([poll], [{ ...poll, scale: 2 }]).label).toBe('Resize poll')
    expect(describeStickers([poll], [{ ...poll, rot: 45 }]).label).toBe('Rotate poll')
  })

  it('names a content change as an edit, without merging', () => {
    expect(describeStickers([poll], [{ ...poll, text: 'Beach?' }])).toEqual({ label: 'Edit poll' })
  })

  it('uses the sticker kind when it has no display name', () => {
    expect(describeStickers([], [{ ...poll, kind: 'quiz' }]).label).toBe('Add quiz')
  })

  it('names drawing, link and music edits', () => {
    expect(describeStoryEdit(empty, { ...empty, drawings: [{}] }, ['drawings']).label).toBe('Draw')
    expect(describeStoryEdit(empty, { ...empty, links: [{ id: 'L1' }] }, ['links']).label).toBe('Add link')
    expect(describeStoryEdit(empty, { ...empty, music: { song: 'a' } }, ['music']).label).toBe('Add music')
    expect(describeStoryEdit({ ...empty, music: { song: 'a' } }, empty, ['music']).label).toBe('Remove music')
  })

  it('merges caption typing into one edit', () => {
    expect(describeStoryEdit(empty, { ...empty, caption: 'h' }, ['caption'])).toEqual({ label: 'Edit caption', mergeKey: 'caption' })
  })
})
