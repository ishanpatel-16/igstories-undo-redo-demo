import type { EditDescription } from './EditEvent'

type StickerLike = { id: string; kind: string }
type LinkLike = { id: string }

/**
 * The parts of a story the poster edits. They are layers over the photo or video, which is never
 * modified, so restoring these fields restores the story exactly.
 */
export type StoryEditDoc<Sticker extends StickerLike = StickerLike, Link extends LinkLike = LinkLike, Stroke = unknown, Music = unknown> = {
  stickers: Sticker[]
  links: Link[]
  drawings: Stroke[]
  background: string[] | undefined
  music: Music | undefined
  caption: string
}

const STICKER_NAMES: Record<string, string> = {
  text: 'text', poll: 'poll', questions: 'questions', slider: 'emoji slider', countdown: 'countdown',
  add_yours: 'Add Yours', location: 'location', mention: 'mention', hashtag: 'hashtag', emoji: 'emoji',
  gif: 'GIF', music: 'music sticker', photo: 'photo', cutout: 'cutout', frame: 'frame', photostrip: 'photostrip',
  avatar: 'avatar', highlight: 'highlight', donation: 'donation', time: 'time',
}
const POSITION_FIELDS = ['x', 'y']
const TRANSFORM_FIELDS = new Set([...POSITION_FIELDS, 'scale', 'rot'])

/** Names a story edit for the undo / redo buttons ("Move poll"). */
export function describeStoryEdit<S extends StickerLike, L extends LinkLike, St, M>(
  prev: StoryEditDoc<S, L, St, M>,
  next: StoryEditDoc<S, L, St, M>,
  changedKeys: string[],
): EditDescription {
  if (changedKeys.includes('stickers')) return describeStickerEdit(prev.stickers, next.stickers)
  if (changedKeys.includes('drawings')) return { label: next.drawings.length > prev.drawings.length ? 'Draw' : 'Erase drawing' }
  if (changedKeys.includes('links')) return { label: describeLinkEdit(prev.links, next.links) }
  if (changedKeys.includes('background')) return { label: 'Change background' }
  if (changedKeys.includes('music')) return { label: describeMusicEdit(prev.music, next.music) }
  // Typing a caption is one edit, not one per character.
  if (changedKeys.includes('caption')) return { label: 'Edit caption', mergeKey: 'caption' }
  return { label: 'Edit' }
}

function describeStickerEdit<S extends StickerLike>(prev: S[], next: S[]): EditDescription {
  const prevById = new Map(prev.map((sticker) => [sticker.id, sticker]))
  const nextIds = new Set(next.map((sticker) => sticker.id))

  const added = next.find((sticker) => !prevById.has(sticker.id))
  if (added) return { label: `Add ${stickerName(added)}` }
  const removed = prev.find((sticker) => !nextIds.has(sticker.id))
  if (removed) return { label: `Delete ${stickerName(removed)}` }

  const changed = next.find((sticker) => prevById.get(sticker.id) !== sticker)
  const before = changed && prevById.get(changed.id)
  if (!changed || !before) return { label: 'Reorder stickers' }

  const fields = changedFields(before, changed)
  if (!fields.every((field) => TRANSFORM_FIELDS.has(field))) return { label: `Edit ${stickerName(changed)}` }
  // Scroll-wheel resizing on web is not a paused gesture, so its steps merge by sticker instead.
  return { label: `${transformVerb(fields)} ${stickerName(changed)}`, mergeKey: `transform:${changed.id}` }
}

function transformVerb(fields: string[]): string {
  if (fields.some((field) => POSITION_FIELDS.includes(field))) return 'Move'
  return fields.includes('scale') ? 'Resize' : 'Rotate'
}

function describeLinkEdit(prev: LinkLike[], next: LinkLike[]): string {
  if (next.length > prev.length) return 'Add link'
  if (next.length < prev.length) return 'Delete link'
  return 'Move link'
}

function describeMusicEdit(prev: unknown, next: unknown): string {
  if (!next) return 'Remove music'
  return prev ? 'Change music' : 'Add music'
}

function stickerName(sticker: StickerLike): string {
  return STICKER_NAMES[sticker.kind] ?? sticker.kind
}

function changedFields(before: object, after: object): string[] {
  const old = before as Record<string, unknown>
  const now = after as Record<string, unknown>
  return Object.keys(now).filter((field) => !Object.is(old[field], now[field]))
}
