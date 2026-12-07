/* eslint-disable react-native/no-inline-styles -- sticker sizes scale with the story card (u = 1% of its width) */
// Story editor ("Add to story"): the media (photo / Create-mode gradient / Layout grid) plus everything from the
// right-hand tool rail — Text, Stickers, Audio, Mention, Background, Draw, Download, More — then Your story /
// Close Friends / Share.
// Mirrors web/src/components/StoryComposer.tsx; the creator layer is stored as JSON (`story_creator`).
import { describeStoryEdit, useUndoRedo, type StoryEditDoc } from '@stories/undo-redo';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Image, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, Share, StyleSheet, Text,
  TextInput, View, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import NativeIGPhotoPicker from '../../specs/NativeIGPhotoPicker';
import {
  defaultSticker, LAYOUTS, SONGS, strokeHit,
  type BrushTool, type CreatorDoc, type CreatorMusic, type CreatorSticker, type Song, type StickerData, type Stroke,
} from '../creator/creatorData';
import {
  AudioPicker, AutoInput, BackgroundBar, ClipEditor, DiscardDialog, DrawToolbar, EmojiPicker, GifPicker, MentionSheet, MoreMenu,
  newEditable, newTextDraft, pickers, ShareSheet, SongArt, StickerEditor, StickerTray, TextEditor,
  type Editable, type Person, type TextDraft, type TrayPick,
} from '../creator/panels';
import { Boomerang, DrawingLayer, EFFECT_TINT, Grad, Placed, StickerBody, Swatch } from '../creator/render';
import { DeletedToast, UndoRedoButtons } from '../creator/UndoRedoControls';
import { AtIcon, ChevronIcon, CloseIcon, DownloadIcon, RailMoreIcon, RailMusicIcon, SquiggleIcon, StickerIcon } from './Icons';
import { CenteredAt, LinkChip } from './StoryLinks';

export type ComposeSource =
  | { kind: 'photo'; uri: string; boomerang?: boolean; effect?: string }
  | { kind: 'create'; background: string[] }
  | { kind: 'layout'; layout: string; cells: (string | null)[]; effect?: string };

export interface ComposeResult {
  link_stickers?: { url: string; text: string; x: number; y: number; w: number; h: number }[];
  creator: CreatorDoc;
  close_friends: boolean;
  photo_uris: Record<string, string>; // sticker id -> picked photo (uploaded before configure)
}

/** Everything needed to reopen the editor (Save draft). */
export interface ComposeDraft {
  source: ComposeSource;
  stickers: CreatorSticker[];
  links: LinkSt[];
  drawings: Stroke[];
  background?: string[];
  music?: CreatorMusic;
  caption: string;
  savedAt: number;
}

type LinkSt = { id: string; url: string; text: string; x: number; y: number; w: number; h: number };
type StoryDoc = StoryEditDoc<CreatorSticker, LinkSt, Stroke, CreatorMusic>;
type Panel =
  | null
  | { t: 'text'; id?: string }
  | { t: 'stickers' | 'audio' | 'mention' | 'draw' | 'more' | 'share' | 'discard' | 'link' | 'location' | 'charity' | 'highlight' | 'person' | 'emoji' | 'gifs' }
  | { t: 'edit'; data: Editable; id?: string }
  | { t: 'clip'; song: Song }
  | { t: 'background'; prev?: string[] };

const EDITABLE = new Set(['poll', 'questions', 'slider', 'countdown', 'add_yours', 'hashtag']);
const shortUrl = (u: string) => {
  const m = u.match(/^https?:\/\/(?:www\.)?([^/?#]+)([^?#]*)/i);
  return m ? m[1] + (m[2] && m[2] !== '/' ? '/…' : '') : u;
};
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

// ----------------------------------------------------------------------------- editable creator sticker
/** Drag with one finger, pinch/rotate with two, tap to edit, drop on the trash to delete. */
function EditableSticker({ s, W, H, u, hidden, meAvatar, onChange, onTap, onDrag, onGesture, onSize }: {
  s: CreatorSticker; W: number; H: number; u: number; hidden?: boolean; meAvatar?: string;
  onChange: (p: Partial<CreatorSticker>) => void; onTap: () => void;
  onDrag: (state: null | { overTrash: boolean }) => void; onGesture: (active: boolean) => void; onDelete?: () => void; onSize?: (w: number, h: number) => void;
}) {
  const latest = useRef({ s, onChange, onTap, onDrag, onGesture, W, H });
  latest.current = { s, onChange, onTap, onDrag, onGesture, W, H };
  const g0 = useRef({ x: 0, y: 0, scale: 1, rot: 0, t: 0, moved: false, dist: 0, ang: 0, pinch: false });
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          const c = latest.current.s;
          g0.current = { x: c.x, y: c.y, scale: c.scale, rot: c.rot, t: Date.now(), moved: false, dist: 0, ang: 0, pinch: false };
          latest.current.onGesture(true);
        },
        onPanResponderMove: (e, g) => {
          const { onChange: change, onDrag: drag, W: w, H: h, s: c } = latest.current;
          const t = e.nativeEvent.touches;
          if (t.length >= 2) {
            const dx = t[1].pageX - t[0].pageX;
            const dy = t[1].pageY - t[0].pageY;
            const dist = Math.hypot(dx, dy);
            const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
            if (!g0.current.pinch) {
              g0.current = { ...g0.current, pinch: true, dist, ang, scale: c.scale, rot: c.rot, moved: true };
              return;
            }
            change({ scale: clamp(g0.current.scale * (dist / g0.current.dist), 0.3, 4), rot: g0.current.rot + ang - g0.current.ang });
            return;
          }
          if (Math.abs(g.dx) + Math.abs(g.dy) > 6) {
            g0.current.moved = true;
          }
          if (!g0.current.moved || g0.current.pinch) {
            return;
          }
          const x = clamp(g0.current.x + g.dx / w, 0.02, 0.98);
          const y = clamp(g0.current.y + g.dy / h, 0.02, 0.98);
          change({ x, y });
          drag({ overTrash: y > 0.88 && Math.abs(x - 0.5) < 0.14 });
        },
        onPanResponderRelease: (_, g) => {
          const { onTap: tap, onDrag: drag, W: w, H: h } = latest.current;
          if (!g0.current.moved && Date.now() - g0.current.t < 300) {
            tap();
          }
          const y = g0.current.y + g.dy / h;
          const x = g0.current.x + g.dx / w;
          drag(null);
          if (g0.current.moved && !g0.current.pinch && y > 0.88 && Math.abs(x - 0.5) < 0.14) {
            latest.current.onChange({ id: '__delete__' } as Partial<CreatorSticker>);
          }
          latest.current.onGesture(false);
        },
        onPanResponderTerminate: () => {
          latest.current.onDrag(null);
          latest.current.onGesture(false);
        },
      }),
    [],
  );
  return (
    <Placed x={s.x} y={s.y} W={W} H={H} rot={s.rot} scale={s.scale} hidden={hidden}>
      <View {...pan.panHandlers} onLayout={e => onSize?.(e.nativeEvent.layout.width / W, e.nativeEvent.layout.height / H)} pointerEvents="box-only">
        <StickerBody s={s} mode="edit" u={u} meAvatar={meAvatar} />
      </View>
    </Placed>
  );
}

/** A link sticker the poster can drag; reports its measured size so the server knows its box. */
function DraggableLink({ l, width, height, onMove, onGesture, onSize }: {
  l: LinkSt; width: number; height: number; onMove: (x: number, y: number) => void; onGesture: (active: boolean) => void; onSize: (w: number, h: number) => void;
}) {
  const start = useRef({ x: l.x, y: l.y });
  const pos = useRef({ x: l.x, y: l.y });
  pos.current = { x: l.x, y: l.y };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        start.current = { ...pos.current };
        onGesture(true);
      },
      onPanResponderMove: (_, g) => onMove(clamp(start.current.x + g.dx / width, 0.05, 0.95), clamp(start.current.y + g.dy / height, 0.05, 0.95)),
      onPanResponderRelease: () => onGesture(false),
      onPanResponderTerminate: () => onGesture(false),
    }),
  ).current;
  return (
    <CenteredAt x={l.x} y={l.y} width={width} height={height} onSize={onSize} pointerEvents="auto">
      <View {...pan.panHandlers}><LinkChip text={l.text} width={width} /></View>
    </CenteredAt>
  );
}

// ----------------------------------------------------------------------------- editor
export function StoryComposer({ source, draft, avatarUrl, people = [], closeFriendsCount = 0, onCancel, onSaveDraft, onShare }: {
  source: ComposeSource;
  draft?: ComposeDraft;
  avatarUrl?: string;
  people?: Person[];
  closeFriendsCount?: number;
  onCancel: () => void;
  onSaveDraft?: (d: ComposeDraft) => void;
  onShare: (r: ComposeResult) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const uri = source.kind === 'photo' ? source.uri : null;
  const [stickers, setStickers] = useState<CreatorSticker[]>(draft?.stickers ?? []);
  const [links, setLinks] = useState<LinkSt[]>(draft?.links ?? []);
  const [drawings, setDrawings] = useState<Stroke[]>(draft?.drawings ?? []);
  const [background, setBackground] = useState<string[] | undefined>(source.kind === 'create' ? source.background : draft?.background);
  const [music, setMusic] = useState<CreatorMusic | undefined>(draft?.music);
  const [caption, setCaption] = useState(draft?.caption ?? '');
  const [aiLabel, setAiLabel] = useState(false);
  const [commentsOff, setCommentsOff] = useState(false);
  const [mentionsHidden, setMentionsHidden] = useState<string[]>([]);
  const [panel, setPanel] = useState<Panel>(source.kind === 'create' && !draft ? { t: 'text' } : null);
  const [railOpen, setRailOpen] = useState(false);
  const [suggestDismissed, setSuggestDismissed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [deletedToastKey, setDeletedToastKey] = useState(0); // 0 = hidden; a new key restarts the toast
  const [linkDraft, setLinkDraft] = useState({ url: '', text: '' });
  const [dragging, setDragging] = useState<null | { overTrash: boolean }>(null);
  const [gesturing, setGesturing] = useState(false); // a finger is down on a sticker / link
  const linkSizes = useRef<Record<string, [number, number]>>({}); // measured, not an edit
  // draw
  const [brush, setBrush] = useState<BrushTool>('pen');
  const [brushColor, setBrushColor] = useState('#ffffff');
  const [brushSize, setBrushSize] = useState(0.012);
  const [liveStroke, setLiveStroke] = useState<Stroke | null>(null);
  const linkSeq = useRef(1);
  const photoUris = useRef<Record<string, string>>({});

  const cardH = Math.min((width * 16) / 9, height - insets.top - insets.bottom - 70);
  const cardW = (cardH * 9) / 16;
  const u = cardW / 100;
  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 2200);
  };

  // ---- undo / redo (@stories/undo-redo): the story's editable layers, and how to write them back
  const storyDoc: StoryDoc = { stickers, links, drawings, background, music, caption };
  const applyStoryPatch = useCallback((patch: Partial<StoryDoc>) => {
    if (patch.stickers) { setStickers(patch.stickers); }
    if (patch.links) { setLinks(patch.links); }
    if (patch.drawings) { setDrawings(patch.drawings); }
    if (patch.caption !== undefined) { setCaption(patch.caption); }
    // "No background" and "no music" are undefined values, so these check for the key instead.
    if ('background' in patch) { setBackground(patch.background); }
    if ('music' in patch) { setMusic(patch.music); }
  }, []);
  // A drag, pinch or background preview is recorded once, when it ends.
  const history = useUndoRedo(storyDoc, applyStoryPatch, { describe: describeStoryEdit, paused: gesturing || panel?.t === 'background' });
  const hideDeletedToast = () => setDeletedToastKey(0);
  // The draw toolbar has its own undo. When the newest edit is a stroke it goes through the shared
  // stacks, so redo still works; otherwise it just erases the last stroke.
  const undoStroke = () => {
    if (history.nextUndo?.changedKeys.includes('drawings')) { return history.undo(); }
    setDrawings(strokes => strokes.slice(0, -1));
  };

  // ---- sticker ops
  const update = (id: string, p: Partial<CreatorSticker>) => {
    if ((p as { id?: string }).id === '__delete__') {
      setDeletedToastKey(key => key + 1);
      return remove(id);
    }
    setStickers(l => l.map(s => (s.id === id ? ({ ...s, ...p } as CreatorSticker) : s)));
  };
  const remove = (id: string) => {
    setStickers(l => l.filter(s => s.id !== id));
    delete photoUris.current[id];
    if (stickers.find(s => s.id === id)?.kind === 'music') {
      setMusic(undefined);
    }
  };
  const add = (data: StickerData, x?: number, y?: number) => {
    // a new sticker lands in the middle — nudged to a free slot so it doesn't hide another
    if (x === undefined && y === undefined) {
      const slots = [0.5, 0.32, 0.68, 0.22, 0.78, 0.4, 0.6];
      y = slots.find(sy => stickers.every(o => Math.abs(o.y - sy) > 0.12 || Math.abs(o.x - 0.5) > 0.3)) ?? 0.5;
    }
    const s = defaultSticker(data, x, y);
    setStickers(l => [...l, s]);
    return s;
  };
  const tapSticker = (s: CreatorSticker) => {
    if (s.kind === 'text') {
      return setPanel({ t: 'text', id: s.id });
    }
    if (EDITABLE.has(s.kind)) {
      return setPanel({ t: 'edit', data: s as unknown as Editable, id: s.id });
    }
    if (s.kind === 'time') {
      return update(s.id, { style: s.style === 'digital' ? 'date' : 'digital' } as Partial<CreatorSticker>);
    }
    if (s.kind === 'music' && music) {
      const song = SONGS.find(x => x.id === music.id);
      if (song) {
        setPanel({ t: 'clip', song });
      }
    }
  };
  const finishText = (t: TextDraft, id?: string) => {
    setPanel(null);
    if (!t.text.trim()) {
      if (id) {
        remove(id);
      }
      return;
    }
    if (id) {
      setStickers(l => l.map(s => (s.id === id ? ({ ...s, ...t } as CreatorSticker) : s)));
    } else {
      add(t);
    }
  };
  const pickPhotoSticker = async (kind: 'photo' | 'cutout' | 'frame' | 'photostrip') => {
    setPanel(null);
    try {
      const p = await NativeIGPhotoPicker.pickImage();
      if (p) {
        const s = add({ kind, src: p.uri } as StickerData);
        photoUris.current[s.id] = p.uri;
      }
    } catch {
      flash("Couldn't open photos");
    }
  };
  const pickFromTray = (k: TrayPick) => {
    switch (k) {
      case 'location': case 'emoji': case 'gifs': case 'link': case 'highlight':
        return setPanel({ t: k });
      case 'mention': return setPanel({ t: 'person' });
      case 'donation': return setPanel({ t: 'charity' });
      case 'music': return setPanel({ t: 'audio' });
      case 'poll': case 'questions': case 'slider': case 'countdown': case 'add_yours': case 'hashtag':
        return setPanel({ t: 'edit', data: newEditable(k, avatarUrl) });
      case 'photo': case 'cutout': case 'frame': case 'photostrip':
        return pickPhotoSticker(k);
      case 'avatar':
        setPanel(null);
        return avatarUrl ? add({ kind: 'avatar', url: avatarUrl }) : flash('No profile photo yet');
      case 'time':
        setPanel(null);
        return add({ kind: 'time', ts: Date.now(), style: 'digital' });
      case 'text':
        return setPanel({ t: 'text' });
    }
  };
  const addLink = () => {
    const raw = linkDraft.url.trim();
    if (raw) {
      const full = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      setLinks(l => [...l, { id: `L${linkSeq.current++}`, url: full, text: linkDraft.text.trim() || shortUrl(full), x: 0.5, y: 0.75, w: 0, h: 0 }]);
    }
    setLinkDraft({ url: '', text: '' });
    setPanel(null);
  };
  const chooseMusic = (m: CreatorMusic) => {
    setMusic(m);
    setPanel(null);
    setStickers(l => {
      const rest = l.filter(s => s.kind !== 'music');
      if (m.style === 'none') {
        return rest;
      }
      const old = l.find(s => s.kind === 'music');
      return [...rest, { ...(old ?? defaultSticker({ kind: 'music', title: '', artist: '', art: '', style: 'card' }, 0.5, 0.3)), title: m.title, artist: m.artist, art: m.art, style: m.style } as CreatorSticker];
    });
  };

  // ---- drawing
  const drawRef = useRef({ brush, brushColor, brushSize, cardW, cardH });
  drawRef.current = { brush, brushColor, brushSize, cardW, cardH };
  const strokeRef = useRef<Stroke | null>(null);
  const drawPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: e => {
          const d = drawRef.current;
          const p: [number, number] = [e.nativeEvent.locationX / d.cardW, e.nativeEvent.locationY / d.cardH];
          if (d.brush === 'eraser') {
            setDrawings(l => l.filter(s => !strokeHit(s, p[0], p[1], 0.03)));
            return;
          }
          strokeRef.current = { tool: d.brush, color: d.brushColor, size: d.brushSize, points: [p] };
          setLiveStroke(strokeRef.current);
        },
        onPanResponderMove: e => {
          const d = drawRef.current;
          const p: [number, number] = [r3(e.nativeEvent.locationX / d.cardW), r3(e.nativeEvent.locationY / d.cardH)];
          if (d.brush === 'eraser') {
            setDrawings(l => l.filter(s => !strokeHit(s, p[0], p[1], 0.03)));
            return;
          }
          if (strokeRef.current) {
            strokeRef.current = { ...strokeRef.current, points: [...strokeRef.current.points, p] };
            setLiveStroke(strokeRef.current);
          }
        },
        onPanResponderRelease: () => {
          const s = strokeRef.current;
          if (s) {
            setDrawings(l => [...l, s]);
          }
          strokeRef.current = null;
          setLiveStroke(null);
        },
      }),
    [],
  );

  // ---- share / draft / download
  const dirty = stickers.length + links.length + drawings.length > 0 || !!music || !!caption || (source.kind !== 'create' && !!background);
  const share = (closeFriends: boolean) => {
    const creator: CreatorDoc = {
      v: 1,
      background,
      caption: caption.trim() || undefined,
      comments_off: commentsOff || undefined,
      ai_label: aiLabel || undefined,
      boomerang: (source.kind === 'photo' && source.boomerang) || undefined,
      effect: (source.kind !== 'create' && source.effect) || undefined,
      mentions_hidden: mentionsHidden.length ? mentionsHidden : undefined,
      music,
      drawings: drawings.length ? drawings : undefined,
      stickers: stickers.length ? stickers : undefined,
    };
    onShare(
      {
        link_stickers: links.map(({ id, url: l, text, x, y }) => {
          const [w, h] = linkSizes.current[id] ?? [0, 0];
          return { url: l, text, x: r3(x), y: r3(y), w: r3(w), h: r3(h) };
        }),
        creator,
        close_friends: closeFriends,
        photo_uris: { ...photoUris.current },
      },
    );
  };
  const saveDraft = () => {
    onSaveDraft?.({ source, stickers, links, drawings, background, music, caption, savedAt: Date.now() });
    onCancel();
  };
  const download = async () => {
    if (Platform.OS === 'ios' && uri) {
      try {
        await Share.share({ url: uri });
      } catch {
        flash("Couldn't save");
      }
    } else {
      flash('Download saves the photo on iOS; stickers stay in the story');
    }
  };
  const close = () => (dirty ? setPanel({ t: 'discard' }) : onCancel());

  const inset = !!background && source.kind !== 'create';
  const effect = source.kind !== 'create' ? source.effect : undefined;
  // rail discs scale with the card like the in-app editor (~10.8% of its width, icons at ~half)
  const disc = 10.8 * u;
  const ico = disc * 0.52;
  const discStyle = { width: disc, height: disc, borderRadius: disc / 2 };
  const rail: { id: string; label: string; icon: React.ReactNode; on: () => void }[] = [
    { id: 'text', label: 'Text', icon: <Text style={[styles.railTxt, { fontSize: 5 * u }]}>Aa</Text>, on: () => setPanel({ t: 'text' }) },
    { id: 'stickers', label: 'Stickers', icon: <StickerIcon size={ico} />, on: () => setPanel({ t: 'stickers' }) },
    { id: 'audio', label: 'Audio', icon: <RailMusicIcon size={ico} />, on: () => setPanel({ t: 'audio' }) },
    { id: 'mention', label: 'Mention', icon: <AtIcon size={ico} />, on: () => setPanel({ t: 'mention' }) },
    { id: 'background', label: 'Background', icon: <Swatch colors={background ?? ['#fcaf45', '#e1306c', '#833ab4']} size={6.4 * u} round style={styles.bgRing} />, on: () => setPanel({ t: 'background', prev: background }) },
    { id: 'draw', label: 'Draw', icon: <SquiggleIcon size={ico} />, on: () => { setPanel({ t: 'draw' }); setRailOpen(false); } },
    { id: 'download', label: 'Download', icon: <DownloadIcon size={ico} />, on: download },
    { id: 'more', label: 'More', icon: <RailMoreIcon size={ico} />, on: () => setPanel({ t: 'more' }) },
  ];
  const visibleRail = railOpen ? rail : rail.slice(0, 5);
  const editingId = panel?.t === 'text' || panel?.t === 'edit' ? panel.id : undefined;
  const editingText = panel?.t === 'text' && panel.id ? (stickers.find(s => s.id === panel.id) as Extract<CreatorSticker, { kind: 'text' }> | undefined) : undefined;
  const chrome = !panel || panel.t === 'more';
  const suggested = SONGS[0];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={[styles.card, { width: cardW, height: cardH }]}>
          {/* ---- media */}
          {(inset || source.kind === 'create') && <Grad colors={background ?? ['#e1306c', '#f77737']} />}
          {source.kind === 'photo' && (
            <Boomerang on={!!source.boomerang}>
              <Image source={{ uri: source.uri }} resizeMode="cover" style={inset ? styles.insetMedia : StyleSheet.absoluteFill} />
            </Boomerang>
          )}
          {source.kind === 'layout' && (
            <View style={inset ? styles.insetMedia : StyleSheet.absoluteFill}>
              {LAYOUTS[source.layout].map(([x, y, w, h], i) => (
                <View key={i} style={{ position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%`, backgroundColor: '#121212', borderWidth: 0.5, borderColor: '#000', overflow: 'hidden' }}>
                  {source.cells[i] && <Image source={{ uri: source.cells[i]! }} style={StyleSheet.absoluteFill} />}
                </View>
              ))}
            </View>
          )}
          {effect && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: EFFECT_TINT[effect] }]} />}

          {/* ---- creator layer */}
          <DrawingLayer strokes={drawings} live={liveStroke} />
          {stickers.map(s => (
            <EditableSticker
              key={s.id}
              s={s}
              W={cardW}
              H={cardH}
              u={u}
              meAvatar={avatarUrl}
              hidden={editingId === s.id}
              onChange={p => update(s.id, p)}
              onTap={() => tapSticker(s)}
              onDrag={setDragging}
              onGesture={setGesturing}
            />
          ))}
          {links.map(l => (
            <DraggableLink
              key={l.id}
              l={l}
              width={cardW}
              height={cardH}
              onMove={(x, y) => setLinks(list => list.map(k => (k.id === l.id ? { ...k, x, y } : k)))}
              onGesture={setGesturing}
              onSize={(w, h) => (linkSizes.current[l.id] = [w / cardW, h / cardH])}
            />
          ))}
          {panel?.t === 'draw' && <View {...drawPan.panHandlers} style={[StyleSheet.absoluteFill, { zIndex: 20 }]} />}
          {dragging && (
            <View pointerEvents="none" style={[styles.trash, dragging.overTrash && styles.trashHot]}>
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2}>
                <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
                <Rect x={10} y={10} width={0.1} height={7} />
                <Rect x={14} y={10} width={0.1} height={7} />
              </Svg>
            </View>
          )}

          {/* ---- chrome */}
          {chrome && !dragging && (
            <>
              <Pressable onPress={close} hitSlop={12} style={[styles.close, { top: 2.8 * u, left: 3 * u }]} accessibilityLabel="Discard">
                <View style={[styles.railIcon, discStyle]}><CloseIcon size={disc * 0.48} /></View>
              </Pressable>
              {!music && !suggestDismissed && (
                <View style={styles.suggested}>
                  <Pressable style={styles.suggestedMain} onPress={() => setPanel({ t: 'clip', song: suggested })} accessibilityLabel="Use suggested audio">
                    <SongArt art={suggested.art} size={24} />
                    <Text numberOfLines={1} style={styles.suggestedTxt}>{suggested.artist} · {suggested.title}</Text>
                    <Pressable hitSlop={8} onPress={() => setSuggestDismissed(true)} style={styles.suggestedX} accessibilityLabel="Dismiss suggestion"><Text style={{ fontWeight: '800', fontSize: 11 }}>✕</Text></Pressable>
                  </Pressable>
                  <Text style={styles.suggestedSub}>Suggested audio</Text>
                </View>
              )}
              <View style={[styles.rail, { top: 2.8 * u, right: 3 * u, gap: 2.2 * u }]}>
                {visibleRail.map(r => (
                  <Pressable key={r.id} onPress={r.on} style={styles.railBtn} accessibilityLabel={r.label}>
                    {railOpen && <Text style={[styles.railLabel, { fontSize: 3.4 * u }]}>{r.label}</Text>}
                    <View style={[styles.railIcon, discStyle]}>{r.icon}</View>
                  </Pressable>
                ))}
                <Pressable onPress={() => setRailOpen(!railOpen)} style={styles.railBtn} accessibilityLabel={railOpen ? 'Show fewer tools' : 'Show more tools'}>
                  <View style={[styles.railIcon, { width: disc, height: 6.6 * u, borderRadius: 3.3 * u }]}><ChevronIcon size={4.6 * u} up={railOpen} /></View>
                </Pressable>
                <UndoRedoButtons history={history} size={disc} />
              </View>
              <TextInput
                value={caption}
                onChangeText={setCaption}
                placeholder="Add a caption…"
                placeholderTextColor="#fff"
                maxLength={200}
                style={[styles.caption, { fontSize: 3.6 * u, paddingHorizontal: 5 * u, paddingTop: 9 * u, paddingBottom: 5.5 * u }]}
              />
            </>
          )}
          {aiLabel && <View pointerEvents="none" style={styles.aiLabel}><Text style={{ color: '#fff', fontWeight: '700', fontSize: 3 * u }}>AI info</Text></View>}
          {deletedToastKey > 0 && chrome && !dragging && (
            <DeletedToast key={deletedToastKey} bottom={22 * u} onExpire={hideDeletedToast} onUndo={() => { hideDeletedToast(); history.undo(); }} />
          )}
          {toast && <View style={styles.toast} pointerEvents="none"><Text style={{ color: '#fff', fontWeight: '600' }}>{toast}</Text></View>}
        </View>

        {/* ---- share bar */}
        <View style={[styles.bar, { paddingBottom: insets.bottom + 8 }]}>
          <Pressable onPress={() => share(false)} style={styles.shareBtn} accessibilityRole="button" accessibilityLabel="Share to your story">
            <View style={styles.shareIcon}>{avatarUrl ? <Image source={{ uri: avatarUrl }} style={styles.shareAvatar} /> : null}</View>
            <Text style={styles.shareTxt}>Your story</Text>
          </Pressable>
          <Pressable onPress={() => share(true)} style={styles.shareBtn} accessibilityRole="button" accessibilityLabel="Share to close friends">
            <View style={[styles.shareIcon, styles.cfStar]}>
              <Svg width={13} height={13} viewBox="0 0 24 24"><Path fill="#fff" d="M12 1.8l3.1 6.6 7.1.9-5.2 5 1.3 7.1L12 18l-6.3 3.4L7 14.3l-5.2-5 7.1-.9z" /></Svg>
            </View>
            <Text style={styles.shareTxt}>Close Friends</Text>
          </Pressable>
          <Pressable onPress={() => setPanel({ t: 'share' })} style={styles.arrowBtn} accessibilityLabel="More sharing options">
            <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round"><Path d="M4 12h15M13 5.5 19.5 12 13 18.5" /></Svg>
          </Pressable>
        </View>

        {/* ---- panels */}
        {panel?.t === 'text' && (
          <TextEditor
            initial={editingText ? { kind: 'text', text: editingText.text, font: editingText.font, color: editingText.color, align: editingText.align, bg: editingText.bg, effect: editingText.effect, animate: editingText.animate, size: editingText.size } : newTextDraft()}
            u={u}
            onDone={t => finishText(t, panel.id)}
            onLocation={() => setPanel({ t: 'location' })}
          />
        )}
        {panel?.t === 'stickers' && <StickerTray onPick={pickFromTray} onClose={() => setPanel(null)} />}
        {panel?.t === 'location' && pickers.location(name => { add({ kind: 'location', name }); setPanel(null); }, () => setPanel(null))}
        {panel?.t === 'charity' && pickers.charity(org => { add({ kind: 'donation', org }); setPanel(null); }, () => setPanel(null))}
        {panel?.t === 'highlight' && pickers.highlight(h => { add({ kind: 'highlight', name: h.name, cover: h.cover }); setPanel(null); }, () => setPanel(null))}
        {panel?.t === 'person' && pickers.person(people, p => { add({ kind: 'mention', username: p.username }); setPanel(null); }, () => setPanel(null))}
        {panel?.t === 'emoji' && <EmojiPicker onPick={e => { add({ kind: 'emoji', emoji: e }); setPanel(null); }} onClose={() => setPanel(null)} />}
        {panel?.t === 'gifs' && <GifPicker onPick={gif => { add({ kind: 'gif', gif }); setPanel(null); }} onClose={() => setPanel(null)} />}
        {panel?.t === 'edit' && (
          <StickerEditor
            initial={panel.data}
            u={u}
            onCancel={() => setPanel(null)}
            onDone={d => {
              if (panel.id) {
                update(panel.id, d as Partial<CreatorSticker>);
              } else {
                add(d);
              }
              setPanel(null);
            }}
          />
        )}
        {panel?.t === 'audio' && <AudioPicker onChoose={song => setPanel({ t: 'clip', song })} onClose={() => setPanel(null)} />}
        {panel?.t === 'clip' && <ClipEditor song={panel.song} initial={music?.id === panel.song.id ? music : undefined} u={u} onDone={chooseMusic} onCancel={() => setPanel(null)} />}
        {panel?.t === 'mention' && <MentionSheet people={people} initial={mentionsHidden} onDone={m => { setMentionsHidden(m); setPanel(null); if (m.length) { flash(`${m.length} hidden mention${m.length > 1 ? 's' : ''} added`); } }} />}
        {panel?.t === 'background' && (
          <BackgroundBar
            value={background}
            allowNone={source.kind !== 'create'}
            onChange={setBackground}
            onDone={() => setPanel(null)}
            onCancel={() => { setBackground(panel.prev); setPanel(null); }}
          />
        )}
        {panel?.t === 'draw' && (
          <DrawToolbar
            tool={brush} setTool={setBrush} color={brushColor} setColor={setBrushColor} size={brushSize} setSize={setBrushSize}
            canUndo={drawings.length > 0} onUndo={undoStroke} onDone={() => setPanel(null)}
          />
        )}
        {panel?.t === 'more' && (
          <MoreMenu
            top={insets.top + (railOpen ? 330 : 250)}
            aiLabel={aiLabel}
            commentsOff={commentsOff}
            onToggleAi={() => { setAiLabel(!aiLabel); setPanel(null); }}
            onToggleComments={() => { setCommentsOff(!commentsOff); setPanel(null); flash(commentsOff ? 'Commenting turned on' : 'Commenting turned off'); }}
            onClose={() => setPanel(null)}
          />
        )}
        {panel?.t === 'share' && (
          <ShareSheet
            people={people}
            avatar={avatarUrl}
            closeFriendsCount={closeFriendsCount}
            onClose={() => setPanel(null)}
            onShare={cf => { setPanel(null); share(cf); }}
          />
        )}
        {panel?.t === 'discard' && <DiscardDialog onDiscard={onCancel} onSave={saveDraft} onKeep={() => setPanel(null)} />}
        {panel?.t === 'link' && (
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.inputLayer}>
            <AutoInput style={styles.input} placeholder="URL (e.g. example.com)" placeholderTextColor="rgba(255,255,255,0.5)" autoCapitalize="none" keyboardType="url"
              value={linkDraft.url} onChangeText={v => setLinkDraft(d => ({ ...d, url: v }))} />
            <TextInput style={styles.input} placeholder="Sticker text (optional)" placeholderTextColor="rgba(255,255,255,0.5)" maxLength={40}
              value={linkDraft.text} onChangeText={v => setLinkDraft(d => ({ ...d, text: v }))} onSubmitEditing={addLink} />
            <View style={styles.inputRow}>
              <Pressable style={[styles.inputBtn, styles.inputGhost]} onPress={() => setPanel(null)}><Text style={styles.inputGhostText}>Cancel</Text></Pressable>
              <Pressable style={styles.inputBtn} onPress={addLink}><Text style={styles.inputBtnText}>Done</Text></Pressable>
            </View>
          </KeyboardAvoidingView>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000', alignItems: 'center' },
  card: { borderRadius: 12, overflow: 'hidden', backgroundColor: '#111' },
  insetMedia: { position: 'absolute', left: '8%', right: '8%', top: '12%', bottom: '12%', borderRadius: 10, overflow: 'hidden' },
  close: { position: 'absolute', top: 14, left: 14, zIndex: 10 },
  suggested: { position: 'absolute', top: 12, alignSelf: 'center', alignItems: 'center', zIndex: 10 },
  suggestedMain: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(0,0,0,0.45)', paddingVertical: 4, paddingLeft: 4, paddingRight: 30, borderRadius: 9, maxWidth: 210 },
  suggestedTxt: { color: '#fff', fontWeight: '700', fontSize: 12, flexShrink: 1 },
  suggestedX: { position: 'absolute', right: 6, width: 17, height: 17, borderRadius: 9, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  suggestedSub: { color: 'rgba(255,255,255,0.85)', fontSize: 10.5, fontWeight: '600', marginTop: 2 },
  rail: { position: 'absolute', top: 12, right: 10, alignItems: 'flex-end', gap: 9, zIndex: 10 },
  railBtn: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  railIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(28,28,28,0.45)', alignItems: 'center', justifyContent: 'center' },
  railTxt: { color: '#fff', fontWeight: '400', fontSize: 15, letterSpacing: -0.3 },
  bgRing: { borderWidth: 2, borderColor: '#fff' },
  railLabel: { color: '#fff', fontWeight: '700', fontSize: 13, textShadowColor: 'rgba(0,0,0,0.85)', textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  trash: { position: 'absolute', bottom: '4%', alignSelf: 'center', width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: '#fff', backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center', zIndex: 30 },
  trashHot: { backgroundColor: '#ed4956', transform: [{ scale: 1.25 }] },
  caption: { position: 'absolute', left: 0, right: 0, bottom: 0, color: '#fff', fontWeight: '700', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  aiLabel: { position: 'absolute', left: '3.5%', top: '15%', backgroundColor: 'rgba(0,0,0,0.35)', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  toast: { position: 'absolute', top: '44%', alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.8)', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, zIndex: 60, maxWidth: '85%' },
  bar: { flex: 1, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingTop: 12, paddingLeft: 9, paddingRight: 12 },
  shareBtn: { flex: 1, height: 44, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, backgroundColor: '#2f3030', borderRadius: 22 },
  shareIcon: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: '#fff', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  shareAvatar: { width: '100%', height: '100%' },
  shareTxt: { flex: 1, textAlign: 'center', color: '#fff', fontWeight: '700', fontSize: 13.5 },
  cfStar: { backgroundColor: '#58c34f' },
  arrowBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#4d5cf3', alignItems: 'center', justifyContent: 'center' },
  inputLayer: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 24, gap: 14, zIndex: 50 },
  input: { color: '#fff', fontSize: 20, fontWeight: '700', textAlign: 'center', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.5)', paddingVertical: 8 },
  inputRow: { flexDirection: 'row', justifyContent: 'center', gap: 12 },
  inputBtn: { backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 18, paddingVertical: 9 },
  inputBtnText: { color: '#000', fontWeight: '700', fontSize: 15 },
  inputGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' },
  inputGhostText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
