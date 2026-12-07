// Simple stroke icons drawn for this demo (24x24 grid).
import type { SVGProps } from 'react'

type P = SVGProps<SVGSVGElement> & { size?: number; filled?: boolean }

const base = (size = 24): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
})

export const CameraGlyph = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4.2" />
    <circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" />
  </svg>
)
export const HomeIcon = ({ size, filled, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6.5H9V21H4.5a1 1 0 0 1-1-1z" fill={filled ? 'currentColor' : 'none'} />
  </svg>
)
export const ReelsIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <path d="M10 8.8v6.4l5.2-3.2z" fill="currentColor" />
  </svg>
)
export const SendIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M21.5 3 10 13.2" />
    <path d="M21.5 3 15 21l-5-7.8L2.5 9z" />
  </svg>
)
export const SearchIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <circle cx="10.5" cy="10.5" r="7" />
    <path d="m16 16 5 5" />
  </svg>
)
export const HeartIcon = ({ size, filled, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path
      d="M12 20.5s-8.5-5-8.5-11A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.5 2.9c0 6-8.5 11-8.5 11z"
      fill={filled ? 'currentColor' : 'none'}
    />
  </svg>
)
export const PlusIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M12 4v16M4 12h16" />
  </svg>
)
export const MenuIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M3.5 5.5h17M3.5 12h17M3.5 18.5h17" />
  </svg>
)
export const GridIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <rect x="4" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
  </svg>
)
export const CommentIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M20.6 16.5A9 9 0 1 0 17 20l3.9 1z" />
  </svg>
)
export const RepostIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M17 2.5 20.5 6 17 9.5" />
    <path d="M3.5 12V9a3 3 0 0 1 3-3h14" />
    <path d="M7 21.5 3.5 18 7 14.5" />
    <path d="M20.5 12v3a3 3 0 0 1-3 3h-14" />
  </svg>
)
export const BookmarkIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M19 21 12 15.5 5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1z" />
  </svg>
)
export const MoreIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="19" cy="12" r="1.3" fill="currentColor" stroke="none" />
  </svg>
)
export const CloseIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M4 4l16 16M20 4 4 20" />
  </svg>
)
export const ChevronRight = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="m9 5 7 7-7 7" />
  </svg>
)
export const ChevronLeft = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="m15 5-7 7 7 7" />
  </svg>
)
export const PauseIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <rect x="6" y="4.5" width="3.2" height="15" rx="1" fill="currentColor" stroke="none" />
    <rect x="14.8" y="4.5" width="3.2" height="15" rx="1" fill="currentColor" stroke="none" />
  </svg>
)
export const PlayIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none" />
  </svg>
)
export const MusicIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M9 18V5l11-2v13" />
    <circle cx="6.5" cy="18" r="2.5" fill="currentColor" />
    <circle cx="17.5" cy="16" r="2.5" fill="currentColor" />
  </svg>
)
export const PinIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z" />
    <circle cx="12" cy="10" r="2.3" />
  </svg>
)
export const VerifiedBadge = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-label="Verified">
    <path
      fill="#0095f6"
      d="M12 1.5l2.5 1.8 3.1-.1 1 2.9 2.5 1.8-.9 3 .9 3-2.5 1.8-1 2.9-3.1-.1L12 22.5l-2.5-1.8-3.1.1-1-2.9-2.5-1.8.9-3-.9-3 2.5-1.8 1-2.9 3.1.1z"
    />
    <path d="m7.8 12.2 2.8 2.8 5.6-5.8" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
export const LinkIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L11.6 6" />
    <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.6-1.6" />
  </svg>
)
export const UndoIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.4} {...p}>
    <path d="M8.5 4.5 3.5 9.5l5 5M3.5 9.5h11a5 5 0 0 1 0 10H10" />
  </svg>
)
export const RedoIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} strokeWidth={2.4} {...p}>
    <path d="M15.5 4.5l5 5-5 5M20.5 9.5h-11a5 5 0 0 0 0 10H14" />
  </svg>
)
export const ChevronIcon = ({ size, up, ...p }: P & { up?: boolean }) => (
  <svg {...base(size)} strokeWidth={2.4} {...p}>
    <path d={up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
  </svg>
)

// ---- story editor rail (line icons in the style of the in-app tool rail)
export const StickerIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M21 12V8a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v8a5 5 0 0 0 5 5h4" />
    <path d="M12 21c0-5 4-9 9-9" />
    <path d="M8.5 14.6c.9.9 2.1 1.4 3.5 1.4" />
    <circle cx="9" cy="9.6" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="15" cy="9.6" r="1.1" fill="currentColor" stroke="none" />
  </svg>
)
export const RailMusicIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M9 18V5.5l11-2.5v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="17" cy="16" r="3" />
  </svg>
)
export const AtIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <circle cx="12" cy="12" r="3.8" />
    <path d="M15.8 8v5.2a2.6 2.6 0 0 0 5.2 0V12a9 9 0 1 0-3.6 7.2" />
  </svg>
)
export const SquiggleIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M3 15.5c2-4 3.8-6.4 5.6-4.2s2.4 4.6 4.4 2.2 3.4-6.4 5.2-4.6 1.4 3.2 2.8 2.4" />
  </svg>
)
export const DownloadIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M12 3.5v12M6.5 10.5 12 16l5.5-5.5M4.5 20.5h15" />
  </svg>
)
export const RailMoreIcon = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p} fill="currentColor" stroke="none">
    <circle cx="5" cy="12" r="1.9" />
    <circle cx="12" cy="12" r="1.9" />
    <circle cx="19" cy="12" r="1.9" />
  </svg>
)
