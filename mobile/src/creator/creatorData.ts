// Story creator: shared types + catalogs. The SAME file lives in web/src/creator and mobile/src/creator
// (keep them identical). Everything here is demo content: songs, places, charities, effects and
// accounts are made up.

// ----------------------------------------------------------------------------- document
export type TextFont = 'classic' | 'modern' | 'signature' | 'typewriter' | 'strong' | 'editor' | 'poster' | 'neon'
export type TextAlign = 'center' | 'left' | 'right'
export type TextBg = 'none' | 'solid' | 'soft'
export type TextEffect = 'none' | 'outline' | 'glow' | 'shadow'
export type MusicStyle = 'none' | 'card' | 'compact' | 'vinyl' | 'wave'
export type BrushTool = 'pen' | 'arrow' | 'marker' | 'neon' | 'eraser'

export interface StickerBase {
  id: string
  x: number // centre, 0..1 of the story width
  y: number // centre, 0..1 of the story height
  scale: number
  rot: number // degrees
}

export type StickerData =
  | { kind: 'text'; text: string; font: TextFont; color: string; align: TextAlign; bg: TextBg; effect: TextEffect; animate: boolean; size: number }
  | { kind: 'poll'; question: string; options: string[] }
  | { kind: 'questions'; prompt: string; avatar?: string }
  | { kind: 'slider'; question: string; emoji: string }
  | { kind: 'countdown'; name: string; end: number; reminders: boolean; color: string }
  | { kind: 'add_yours'; prompt: string; avatar?: string }
  | { kind: 'location'; name: string }
  | { kind: 'mention'; username: string }
  | { kind: 'hashtag'; tag: string }
  | { kind: 'emoji'; emoji: string }
  | { kind: 'gif'; gif: string }
  | { kind: 'music'; title: string; artist: string; art: string; style: MusicStyle }
  | { kind: 'photo' | 'cutout' | 'frame' | 'photostrip'; src: string; upload_id?: string; caption?: string }
  | { kind: 'avatar'; url: string }
  | { kind: 'highlight'; name: string; cover: string }
  | { kind: 'donation'; org: string }
  | { kind: 'time'; ts: number; style: 'digital' | 'date' }

export type CreatorSticker = StickerBase & StickerData
export type StickerKind = StickerData['kind']

export interface Stroke {
  tool: Exclude<BrushTool, 'eraser'>
  color: string
  size: number // fraction of story width
  points: [number, number][] // normalised 0..1
}

export interface CreatorMusic {
  id: string
  title: string
  artist: string
  art: string
  style: MusicStyle
  clip_start: number
  clip_len: 15 | 30
}

/** What the poster built on top of the photo; stored on the story as `story_creator`. */
export interface CreatorDoc {
  v?: 1
  background?: string[] // gradient colours behind the media
  media_fit?: 'cover' | 'contain'
  caption?: string
  comments_off?: boolean
  ai_label?: boolean
  boomerang?: boolean
  create_mode?: boolean
  effect?: string
  mentions_hidden?: string[]
  music?: CreatorMusic
  drawings?: Stroke[]
  stickers?: CreatorSticker[]
}

// ----------------------------------------------------------------------------- catalogs
export const PALETTE: string[][] = [
  ['#ffffff', '#000000', '#3897f0', '#70c050', '#fdcb5c', '#fd8d32', '#ed4956', '#d10869', '#a307ba'],
  ['#ed0013', '#ed858e', '#ffd2d3', '#ffdbb4', '#ffc382', '#d28f47', '#996439', '#432324', '#1c4a28'],
  ['#262626', '#363636', '#555555', '#737373', '#999999', '#b2b2b2', '#c7c7c7', '#dbdbdb', '#efefef'],
]

export const GRADIENTS: string[][] = [
  ['#e1306c', '#f77737', '#fcaf45'],
  ['#833ab4', '#fd1d1d', '#fcb045'],
  ['#4f5bd5', '#962fbf', '#d62976'],
  ['#0bab64', '#3bb78f'],
  ['#2193b0', '#6dd5ed'],
  ['#ee9ca7', '#ffdde1'],
  ['#232526', '#414345'],
  ['#f12711', '#f5af19'],
  ['#8e2de2', '#4a00e0'],
  ['#56ab2f', '#a8e063'],
]

export const FONTS: { id: TextFont; label: string }[] = [
  { id: 'classic', label: 'Classic' },
  { id: 'modern', label: 'Modern' },
  { id: 'signature', label: 'Signature' },
  { id: 'neon', label: 'Neon' },
  { id: 'typewriter', label: 'Typewriter' },
  { id: 'strong', label: 'Strong' },
  { id: 'editor', label: 'Editor' },
  { id: 'poster', label: 'Poster' },
]

/** "A+" (AI styles): one tap applies a curated look. */
export const TEXT_PRESETS: { font: TextFont; color: string; bg: TextBg; effect: TextEffect; animate: boolean }[] = [
  { font: 'neon', color: '#ff4fd8', bg: 'none', effect: 'glow', animate: true },
  { font: 'strong', color: '#fdcb5c', bg: 'none', effect: 'outline', animate: false },
  { font: 'typewriter', color: '#000000', bg: 'solid', effect: 'none', animate: true },
  { font: 'signature', color: '#ffffff', bg: 'none', effect: 'shadow', animate: false },
  { font: 'poster', color: '#ffffff', bg: 'soft', effect: 'none', animate: true },
  { font: 'editor', color: '#ed4956', bg: 'solid', effect: 'none', animate: false },
]

export const STICKER_CHIPS: { kind: StickerKind | 'link'; label: string; color: string; icon: string }[] = [
  { kind: 'location', label: 'Location', color: '#8a3ab9', icon: '📍' },
  { kind: 'mention', label: 'mention', color: '#f56040', icon: '@' },
  { kind: 'music', label: 'Music', color: '#e1306c', icon: '♫' },
  { kind: 'add_yours', label: 'Add Yours', color: '#e1306c', icon: '⊕' },
  { kind: 'frame', label: 'Frames', color: '#262626', icon: '🖼' },
  { kind: 'photostrip', label: 'Photostrip', color: '#262626', icon: '🎞' },
  { kind: 'cutout', label: 'Cutouts', color: '#3bb78f', icon: '✂' },
  { kind: 'photo', label: 'Photo', color: '#3bb78f', icon: '🖼' },
  { kind: 'highlight', label: 'Highlight', color: '#e1306c', icon: '♡' },
  { kind: 'questions', label: 'Questions', color: '#a307ba', icon: '?' },
  { kind: 'avatar', label: 'Avatar', color: '#f77737', icon: '☺' },
  { kind: 'emoji', label: '', color: '#262626', icon: '😍' },
  { kind: 'poll', label: 'Poll', color: '#a307ba', icon: '≡' },
  { kind: 'slider', label: '', color: '#e1306c', icon: '😍' },
  { kind: 'link', label: 'Link', color: '#3897f0', icon: '🔗' },
  { kind: 'hashtag', label: 'hashtag', color: '#a307ba', icon: '#' },
  { kind: 'donation', label: 'Donation', color: '#3897f0', icon: '♡' },
  { kind: 'countdown', label: 'Countdown', color: '#a307ba', icon: '◔' },
]

export const EMOJIS = ['😍', '😂', '😀', '🔥', '😡', '😱', '😢', '🙌', '👏', '💯', '🎉', '❤️', '😮', '🥹', '😎', '🤩']

export const GIFS: { id: string; emoji: string; text: string; anim: 'bounce' | 'spin' | 'pulse' | 'wiggle' | 'float' }[] = [
  { id: 'party', emoji: '🎉', text: 'YAY', anim: 'bounce' },
  { id: 'fire', emoji: '🔥', text: 'LIT', anim: 'pulse' },
  { id: 'hearts', emoji: '💕', text: 'LOVE', anim: 'float' },
  { id: 'wow', emoji: '🤯', text: 'WOW', anim: 'wiggle' },
  { id: 'star', emoji: '⭐', text: 'NICE', anim: 'spin' },
  { id: 'coffee', emoji: '☕', text: 'MONDAY', anim: 'wiggle' },
  { id: 'sun', emoji: '🌞', text: 'GM', anim: 'spin' },
  { id: 'cat', emoji: '🐱', text: 'MEOW', anim: 'bounce' },
  { id: 'rocket', emoji: '🚀', text: 'LETS GO', anim: 'float' },
  { id: 'sparkle', emoji: '✨', text: 'SPARKLE', anim: 'pulse' },
  { id: 'clap', emoji: '👏', text: 'BRAVO', anim: 'bounce' },
  { id: 'sleep', emoji: '😴', text: 'ZZZ', anim: 'float' },
]

export interface Song {
  id: string
  title: string
  artist: string
  reels: string
  duration: string
  art: string // gradient pair "c1,c2"
  tabs: ('foryou' | 'trending' | 'original' | 'saved')[]
}
export const SONGS: Song[] = [
  { id: 's1', title: 'Neon Harbor', artist: 'The Velvet Static', reels: '6.1K', duration: '1:02', art: '#1d4ed8,#60a5fa', tabs: ['foryou', 'trending'] },
  { id: 's2', title: 'Overcast (Instrumental)', artist: 'Mono Lake', reels: '53K', duration: '2:47', art: '#f97316,#7c2d12', tabs: ['foryou'] },
  { id: 's3', title: 'Pixel Picnic', artist: 'Arcade Avenue', reels: '73K', duration: '3:26', art: '#38bdf8,#e0f2fe', tabs: ['foryou', 'trending'] },
  { id: 's4', title: 'Homeward (Instrumental)', artist: 'Mono Lake', reels: '2.7K', duration: '3:16', art: '#be185d,#111827', tabs: ['foryou'] },
  { id: 's5', title: 'Paper Planes at Dusk', artist: 'June Arbor', reels: '18K', duration: '2:58', art: '#fcd34d,#f472b6', tabs: ['trending'] },
  { id: 's6', title: 'Midnight Laundromat', artist: 'Sofa Kings Club', reels: '9.4K', duration: '3:41', art: '#4c1d95,#a78bfa', tabs: ['trending', 'saved'] },
  { id: 's7', title: 'Golden Hour Parking Lot', artist: 'Lumen Bay', reels: '120K', duration: '2:21', art: '#f59e0b,#ef4444', tabs: ['foryou', 'saved'] },
  { id: 's8', title: 'Original audio', artist: 'ishan.p_08', reels: '12', duration: '0:15', art: '#262626,#525252', tabs: ['original'] },
  { id: 's9', title: 'Original audio', artist: 'maya.chen', reels: '340', duration: '0:28', art: '#0f766e,#5eead4', tabs: ['original'] },
]
export const FEATURED_SONGS = ['s7', 's5', 's1', 's6']

export const PLACES = [
  'Piedmont Park', 'Ponce City Market', 'Atlanta, Georgia', 'Midtown Atlanta', 'Georgia Tech',
  'Krog Street Market', 'Beltline Eastside Trail', 'Little Five Points', 'Botanical Garden', 'Home',
]
export const HASHTAGS = ['weekend', 'goldenhour', 'foodie', 'travel', 'gameday', 'ootd', 'tbt', 'sunset', 'atl', 'coffee']
export const CHARITIES = ['Ocean Cleanup Crew', 'Readers for Tomorrow', 'City Food Bank', 'Paws & Shelter', 'Trees for Streets']
export const HIGHLIGHTS: { name: string; cover: string }[] = [
  { name: 'Travel', cover: '#2193b0,#6dd5ed' },
  { name: 'Food', cover: '#f12711,#f5af19' },
  { name: 'Friends', cover: '#e1306c,#fcaf45' },
  { name: 'Music', cover: '#8e2de2,#4a00e0' },
]

export interface CameraEffect {
  id: string
  name: string
  creator: string
  tabs: ('foryou' | 'spotlight' | 'personalized' | 'film')[]
  swatch: string // gradient pair for the tile
}
export const EFFECTS: CameraEffect[] = [
  { id: 'golden', name: 'Golden Hour', creator: 'lumenlab', tabs: ['foryou', 'spotlight'], swatch: '#f59e0b,#fde68a' },
  { id: 'noir', name: 'Noir', creator: 'studio.mono', tabs: ['foryou', 'film'], swatch: '#111827,#9ca3af' },
  { id: 'film', name: 'Film Grain', creator: 'grainhouse', tabs: ['film', 'personalized'], swatch: '#365314,#a3a380' },
  { id: 'dreamy', name: 'Dreamy', creator: 'softfocus.fx', tabs: ['foryou', 'personalized'], swatch: '#f9a8d4,#e9d5ff' },
  { id: 'vivid', name: 'Vivid', creator: 'popcolor', tabs: ['spotlight'], swatch: '#22c55e,#e11d48' },
  { id: 'cool', name: 'Cool Tone', creator: 'bluehour.fx', tabs: ['foryou', 'film'], swatch: '#1e3a8a,#7dd3fc' },
  { id: 'retro', name: 'Retro 77', creator: 'grainhouse', tabs: ['film', 'spotlight'], swatch: '#b45309,#fcd34d' },
  { id: 'fade', name: 'Faded', creator: 'studio.mono', tabs: ['personalized'], swatch: '#d6d3d1,#78716c' },
  { id: 'neon', name: 'Neon Night', creator: 'popcolor', tabs: ['spotlight', 'personalized'], swatch: '#7e22ce,#ec4899' },
]

/** Layout grids: normalised [x, y, w, h] cells (same table as backend/stories/creator.py). */
export const LAYOUTS: Record<string, number[][]> = {
  '2x2': [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
  '2rows': [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]],
  '3rows': [[0, 0, 1, 1 / 3], [0, 1 / 3, 1, 1 / 3], [0, 2 / 3, 1, 1 / 3]],
  '1+2': [[0, 0, 1, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
  '3x2': [[0, 0, 0.5, 1 / 3], [0.5, 0, 0.5, 1 / 3], [0, 1 / 3, 0.5, 1 / 3], [0.5, 1 / 3, 0.5, 1 / 3], [0, 2 / 3, 0.5, 1 / 3], [0.5, 2 / 3, 0.5, 1 / 3]],
  '2cols': [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]],
  '2+1': [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 1, 0.5]],
}
export const LAYOUT_ORDER = ['2x2', '2rows', '3rows', '1+2', '3x2', '2cols', '2+1']

// ----------------------------------------------------------------------------- helpers
let seq = 0
export const newId = () => `s${Date.now().toString(36)}${(seq++).toString(36)}`

export function defaultSticker(data: StickerData, x = 0.5, y = 0.45): CreatorSticker {
  return { id: newId(), x, y, scale: 1, rot: 0, ...data } as CreatorSticker
}

export const songById = (id: string) => SONGS.find((s) => s.id === id)
export const artColors = (art: string) => art.split(',')

/** "2d 4h", "3h 12m", "45m 10s" — what the countdown sticker shows. */
export function countdownParts(end: number, now = Date.now()) {
  const s = Math.max(0, Math.floor((end - now) / 1000))
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60, done: s === 0 }
}
const pad = (n: number) => String(n).padStart(2, '0')
export function countdownLabel(end: number, now = Date.now()) {
  const p = countdownParts(end, now)
  return p.d ? [`${pad(p.d)}`, `${pad(p.h)}`, `${pad(p.m)}`] : [`${pad(p.h)}`, `${pad(p.m)}`, `${pad(p.s)}`]
}
export const countdownUnits = (end: number, now = Date.now()) => (countdownParts(end, now).d ? ['days', 'hours', 'mins'] : ['hours', 'mins', 'secs'])

/** Stable pseudo-random poll/slider "results" so a viewer's vote lands among other votes. */
export function seededVotes(id: string, n: number) {
  // A 32-bit string hash: the bit operations keep it an unsigned int and slice 5 bits per option.
  let h = 0
  // eslint-disable-next-line no-bitwise
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  // eslint-disable-next-line no-bitwise
  return Array.from({ length: n }, (_, i) => 3 + ((h >> (i * 5)) % 17))
}

/** Is this point within `r` of the stroke? (eraser) */
export function strokeHit(s: Stroke, x: number, y: number, r: number) {
  return s.points.some(([px, py]) => Math.hypot(px - x, (py - y) * (16 / 9)) < r + s.size)
}
