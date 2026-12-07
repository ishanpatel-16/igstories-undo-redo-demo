// Stroke icons drawn for this demo (24x24 grid), rendered with react-native-svg.
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

interface P {
  size?: number;
  color?: string;
  filled?: boolean;
  strokeWidth?: number;
}

const S = ({ size = 24, color = '#fff', strokeWidth = 2, children }: P & { children: React.ReactNode }) => (
  <Svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round">
    {children}
  </Svg>
);

export const HomeIcon = (p: P) => (
  <S {...p}>
    <Path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6.5H9V21H4.5a1 1 0 0 1-1-1z" fill={p.filled ? p.color ?? '#fff' : 'none'} />
  </S>
);
export const ReelsIcon = (p: P) => (
  <S {...p}>
    <Rect x="3" y="3" width="18" height="18" rx="5" />
    <Path d="M10 8.8v6.4l5.2-3.2z" fill={p.color ?? '#fff'} />
  </S>
);
export const SendIcon = (p: P) => (
  <S {...p}>
    <Path d="M21.5 3 10 13.2" />
    <Path d="M21.5 3 15 21l-5-7.8L2.5 9z" />
  </S>
);
export const SearchIcon = (p: P) => (
  <S {...p}>
    <Circle cx="10.5" cy="10.5" r="7" />
    <Path d="m16 16 5 5" />
  </S>
);
export const HeartIcon = (p: P) => (
  <S {...p}>
    <Path
      d="M12 20.5s-8.5-5-8.5-11A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.5 2.9c0 6-8.5 11-8.5 11z"
      fill={p.filled ? p.color ?? '#fff' : 'none'}
    />
  </S>
);
export const PlusIcon = (p: P) => (
  <S {...p}>
    <Path d="M12 4v16M4 12h16" />
  </S>
);
export const CommentIcon = (p: P) => (
  <S {...p}>
    <Path d="M20.6 16.5A9 9 0 1 0 17 20l3.9 1z" />
  </S>
);
export const RepostIcon = (p: P) => (
  <S {...p}>
    <Path d="M17 2.5 20.5 6 17 9.5" />
    <Path d="M3.5 12V9a3 3 0 0 1 3-3h14" />
    <Path d="M7 21.5 3.5 18 7 14.5" />
    <Path d="M20.5 12v3a3 3 0 0 1-3 3h-14" />
  </S>
);
export const BookmarkIcon = (p: P) => (
  <S {...p}>
    <Path d="M19 21 12 15.5 5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1z" />
  </S>
);
export const CloseIcon = (p: P) => (
  <S {...p}>
    <Path d="M5 5l14 14M19 5 5 19" />
  </S>
);
export const MenuLinesIcon = (p: P) => (
  <S {...p}>
    <Path d="M4 8h16M4 16h11" />
  </S>
);
export const MoreIcon = ({ color = '#fff', size = 24 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx="5" cy="12" r="1.6" fill={color} />
    <Circle cx="12" cy="12" r="1.6" fill={color} />
    <Circle cx="19" cy="12" r="1.6" fill={color} />
  </Svg>
);
export const MusicBarsIcon = ({ color = '#fff', size = 14 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Rect x="4" y="6" width="3.4" height="13" rx="1" fill={color} />
    <Rect x="10.3" y="3" width="3.4" height="16" rx="1" fill={color} />
    <Rect x="16.6" y="9" width="3.4" height="10" rx="1" fill={color} />
  </Svg>
);
export const PinIcon = (p: P) => (
  <S {...p}>
    <Path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z" />
    <Circle cx="12" cy="10" r="2.3" />
  </S>
);
export const ChevronRight = (p: P) => (
  <S {...p}>
    <Path d="m9 5 7 7-7 7" />
  </S>
);
export const VerifiedBadge = ({ size = 13 }: { size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      fill="#0095f6"
      d="M12 1.5l2.5 1.8 3.1-.1 1 2.9 2.5 1.8-.9 3 .9 3-2.5 1.8-1 2.9-3.1-.1L12 22.5l-2.5-1.8-3.1.1-1-2.9-2.5-1.8.9-3-.9-3 2.5-1.8 1-2.9 3.1.1z"
    />
    <Path d="m7.8 12.2 2.8 2.8 5.6-5.8" stroke="#fff" strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);
export const LinkIcon = (p: P) => (
  <S {...p}>
    <Path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L11.6 6" />
    <Path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.6-1.6" />
  </S>
);
export const UndoIcon = (p: P) => (
  <S strokeWidth={2.4} {...p}>
    <Path d="M8.5 4.5 3.5 9.5l5 5M3.5 9.5h11a5 5 0 0 1 0 10H10" />
  </S>
);
export const RedoIcon = (p: P) => (
  <S strokeWidth={2.4} {...p}>
    <Path d="M15.5 4.5l5 5-5 5M20.5 9.5h-11a5 5 0 0 0 0 10H14" />
  </S>
);
export const ChevronIcon = ({ up, ...p }: P & { up?: boolean }) => (
  <S strokeWidth={2.4} {...p}>
    <Path d={up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
  </S>
);

// ---- story editor rail (line icons in the style of the in-app tool rail)
export const StickerIcon = (p: P) => (
  <S {...p}>
    <Path d="M21 12V8a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v8a5 5 0 0 0 5 5h4" />
    <Path d="M12 21c0-5 4-9 9-9" />
    <Path d="M8.5 14.6c.9.9 2.1 1.4 3.5 1.4" />
    <Circle cx={9} cy={9.6} r={1.1} fill={p.color ?? '#fff'} stroke="none" />
    <Circle cx={15} cy={9.6} r={1.1} fill={p.color ?? '#fff'} stroke="none" />
  </S>
);
export const RailMusicIcon = (p: P) => (
  <S {...p}>
    <Path d="M9 18V5.5l11-2.5v13" />
    <Circle cx={6} cy={18} r={3} />
    <Circle cx={17} cy={16} r={3} />
  </S>
);
export const AtIcon = (p: P) => (
  <S {...p}>
    <Circle cx={12} cy={12} r={3.8} />
    <Path d="M15.8 8v5.2a2.6 2.6 0 0 0 5.2 0V12a9 9 0 1 0-3.6 7.2" />
  </S>
);
export const SquiggleIcon = (p: P) => (
  <S {...p}>
    <Path d="M3 15.5c2-4 3.8-6.4 5.6-4.2s2.4 4.6 4.4 2.2 3.4-6.4 5.2-4.6 1.4 3.2 2.8 2.4" />
  </S>
);
export const DownloadIcon = (p: P) => (
  <S {...p}>
    <Path d="M12 3.5v12M6.5 10.5 12 16l5.5-5.5M4.5 20.5h15" />
  </S>
);
export const RailMoreIcon = (p: P) => (
  <S {...p}>
    <Circle cx={5} cy={12} r={1.9} fill={p.color ?? '#fff'} stroke="none" />
    <Circle cx={12} cy={12} r={1.9} fill={p.color ?? '#fff'} stroke="none" />
    <Circle cx={19} cy={12} r={1.9} fill={p.color ?? '#fff'} stroke="none" />
  </S>
);
