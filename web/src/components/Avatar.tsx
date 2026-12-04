import type { Reel } from '../api/types'
import { storyStore } from '../api/storyStore'

interface Props {
  url: string
  size: number
  ring?: 'unseen' | 'seen' | 'besties' | 'none'
  onClick?: () => void
  label?: string
}

/** Profile picture with the story ring (gradient = unseen, grey = seen, green = close friends). */
export function Avatar({ url, size, ring = 'none', onClick, label }: Props) {
  const ringWidth = size > 50 ? 3 : 2
  // 89px ring -> 74px photo on instagram.com (3px ring + 4.5px gap each side)
  const gap = size > 80 ? 4.5 : size > 50 ? 3 : 2
  return (
    <button
      type="button"
      className={`avatar ring-${ring}`}
      onClick={onClick}
      aria-label={label}
      style={{ width: size, height: size, padding: ring === 'none' ? 0 : ringWidth, cursor: onClick ? 'pointer' : 'default' }}
    >
      <span className="avatar-inner" style={{ padding: ring === 'none' ? 0 : gap }}>
        <img src={url} alt="" draggable={false} />
      </span>
    </button>
  )
}

export function ringFor(reel: Reel): Props['ring'] {
  if (storyStore.isSeen(reel)) return 'seen'
  return reel.has_besties_media ? 'besties' : 'unseen'
}
