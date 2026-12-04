// Stickers drawn on a story (text and link stickers), shared by the viewer and the composer.
import React from 'react'
import type { StickerBox, TextSticker } from '../api/types'
import { LinkIcon } from './Icons'

// ---------------------------------------------------------------- stickers on the story (viewer + composer)

/** Text sticker. Sized in container-query units so it looks identical in the composer and the viewer. */
export function TextStickerView({ s, onPointerDown }: { s: TextSticker; onPointerDown?: (e: React.PointerEvent) => void }) {
  return (
    <div className="text-sticker" style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%` }} onPointerDown={onPointerDown}>
      {s.text}
    </div>
  )
}

/** Visible link sticker (white chip, link icon, uppercase text), like Instagram's link sticker. */
export function LinkStickerView({
  text,
  box,
  href,
  onPointerDown,
}: {
  text: string
  box: Pick<StickerBox, 'x' | 'y'>
  href?: string
  onPointerDown?: (e: React.PointerEvent) => void
}) {
  const body = (
    <>
      <LinkIcon size={14} />
      <span>{text}</span>
    </>
  )
  const style = { left: `${box.x * 100}%`, top: `${box.y * 100}%` }
  return href ? (
    <a className="link-sticker" style={style} href={href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
      {body}
    </a>
  ) : (
    <div className="link-sticker" style={style} onPointerDown={onPointerDown}>
      {body}
    </div>
  )
}
