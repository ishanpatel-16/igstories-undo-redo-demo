/* eslint-disable react-native/no-inline-styles -- sticker sizes scale with the story card (u = 1% of its width) */
// Story editor panels (React Native): everything the right-hand tool rail opens — Text, Stickers, Audio,
// Mention, Background, Draw, More — plus the sticker editors, the share sheet and the discard dialog.
// Mirrors web/src/creator/panels.tsx.
import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated, Easing, Image, KeyboardAvoidingView, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Switch, Text,
  TextInput, View, type StyleProp, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import {
  artColors, CHARITIES, defaultSticker, EMOJIS, FEATURED_SONGS, FONTS, GIFS, GRADIENTS, HASHTAGS, HIGHLIGHTS,
  PALETTE, PLACES, songById, SONGS, STICKER_CHIPS, TEXT_PRESETS,
  type BrushTool, type CreatorMusic, type MusicStyle, type Song, type StickerData, type StickerKind,
  type TextAlign, type TextBg, type TextEffect,
} from './creatorData';
import { FONT_STYLE, fmtTime, Grad, StickerBody, Swatch, textStyles } from './render';

export interface Person {
  username: string;
  full_name: string;
  avatar: string;
}

// ----------------------------------------------------------------------------- small shared bits
/** Fades its children in when mounted. JS-driven on purpose: a native-driven opacity that starts inside a
 *  Modal is sometimes never applied, leaving the content invisible. */
export function FadeIn({ children, ms = 180, style }: { children: ReactNode; ms?: number; style?: React.ComponentProps<typeof Animated.View>['style'] }) {
  const o = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(o, { toValue: 1, duration: ms, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
  }, [o, ms]);
  return <Animated.View style={[style, { opacity: o }]}>{children}</Animated.View>;
}

export function Sheet({ children, onClose, tall, footer }: { children: ReactNode; onClose: () => void; tall?: boolean; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const y = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(y, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [y]);
  return (
    <KeyboardAvoidingView behavior="padding" style={[StyleSheet.absoluteFill, { zIndex: 50 }]}>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <Animated.View
        style={[s.sheet, tall && s.sheetTall, { paddingBottom: insets.bottom + 8, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, 500] }) }] }]}
      >
        <View style={s.grabber} />
        <View style={{ flexShrink: 1 }}>{children}</View>
        {footer}
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

function SearchIcon() {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#a8a8a8" strokeWidth={2.4}>
      <Circle cx={11} cy={11} r={7} />
      <Path d="m20 20-3.5-3.5" />
    </Svg>
  );
}


/** TextInput that takes focus once mounted. `autoFocus` is unreliable on Android inside a Modal
 *  (the keyboard never opens), so focus through the ref after the open animation instead. */
export function AutoInput(props: React.ComponentProps<typeof TextInput>) {
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    const id = setTimeout(() => ref.current?.focus(), Platform.OS === 'android' ? 250 : 0);
    return () => clearTimeout(id);
  }, []);
  return <TextInput ref={ref} {...props} />;
}

export function SearchBox({ value, onChange, placeholder = 'Search' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <View style={s.search}>
      <SearchIcon />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#a8a8a8" style={s.searchInput} autoCorrect={false} />
    </View>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <Switch value={on} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: '#0095f6', false: '#3a3a3c' }} thumbColor="#fff" />;
}

export function TopBar({ left, mid, right, style }: { left?: ReactNode; mid?: ReactNode; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.topbar, style]} pointerEvents="box-none">
      <View style={s.topSide}>{left}</View>
      <View>{mid}</View>
      <View style={[s.topSide, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  );
}
export const BarBtn = ({ label, onPress, bold, disabled }: { label: string; onPress: () => void; bold?: boolean; disabled?: boolean }) => (
  <Pressable onPress={onPress} disabled={disabled} hitSlop={10} accessibilityRole="button">
    <Text style={[s.barBtn, bold && { fontWeight: '800' }, disabled && { opacity: 0.4 }]}>{label}</Text>
  </Pressable>
);

/** Vertical size slider on the left edge (text size, brush size). */
export function VSlider({ value, min, max, onChange, top = 90 }: { value: number; min: number; max: number; onChange: (v: number) => void; top?: number }) {
  const H = 200;
  const start = useRef(0);
  const cur = useRef(value);
  cur.current = value;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => (start.current = cur.current),
        onPanResponderMove: (_, g) => onChange(Math.min(max, Math.max(min, start.current - (g.dy / H) * (max - min)))),
      }),
    [min, max, onChange],
  );
  const frac = (value - min) / (max - min);
  return (
    <View {...pan.panHandlers} style={[s.vslider, { top, height: H + 24 }]} accessibilityLabel="Size" accessibilityRole="adjustable">
      <View style={s.vtrack} />
      <View style={[s.vthumb, { top: 12 + (1 - frac) * H - 9 }]} />
    </View>
  );
}

/** Eyedropper + swatches, paged like the app (3 pages of 9). */
export function Palette({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const [page, setPage] = useState(0);
  const pick = () => {
    const all = PALETTE.flat();
    onChange(all[Math.floor(Math.random() * all.length)]);
  };
  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <View style={s.paletteRow}>
        <Pressable onPress={pick} style={s.eyedrop} accessibilityLabel="Eyedropper">
          <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth={2}><Path d="m14 7 3 3M5 19l1-4 8.5-8.5a2.1 2.1 0 0 1 3 3L9 18z" /></Svg>
        </Pressable>
        {PALETTE[page].map(c => (
          <Pressable key={c} onPress={() => onChange(c)} accessibilityLabel={c} style={[s.swatch, { backgroundColor: c }, value.toLowerCase() === c && s.swatchSel]} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[0, 1, 2].map(i => (
          <Pressable key={i} hitSlop={8} onPress={() => setPage(i)} style={[s.dot, i === page && s.dotOn]} accessibilityLabel={`Colours page ${i + 1}`} />
        ))}
      </View>
    </View>
  );
}

const next = <T,>(arr: T[], v: T) => arr[(arr.indexOf(v) + 1) % arr.length];

// ----------------------------------------------------------------------------- Text
export type TextDraft = Extract<StickerData, { kind: 'text' }>;
export const newTextDraft = (): TextDraft => ({ kind: 'text', text: '', font: 'classic', color: '#ffffff', align: 'center', bg: 'none', effect: 'none', animate: false, size: 8 });
const ALIGNS: TextAlign[] = ['center', 'left', 'right'];
const BGS: TextBg[] = ['none', 'solid', 'soft'];
const TEXT_FX: TextEffect[] = ['none', 'outline', 'glow', 'shadow'];

function AlignIcon({ a }: { a: TextAlign }) {
  const rows = a === 'left' ? ['M3 5h14', 'M3 10h9', 'M3 15h12'] : a === 'right' ? ['M3 5h14', 'M8 10h9', 'M5 15h12'] : ['M3 5h14', 'M5 10h10', 'M4 15h12'];
  return (
    <Svg width={20} height={20} viewBox="0 0 20 20" stroke="#fff" strokeWidth={2} strokeLinecap="round">
      {rows.map(d => <Path key={d} d={d} />)}
    </Svg>
  );
}

export function TextEditor({ initial, u, onDone, onLocation }: { initial: TextDraft; u: number; onDone: (t: TextDraft) => void; onLocation: () => void }) {
  const insets = useSafeAreaInsets();
  const [t, setT] = useState<TextDraft>(initial);
  const [tab, setTab] = useState<'font' | 'color'>('font');
  const [preset, setPreset] = useState(0);
  const set = (p: Partial<TextDraft>) => setT(x => ({ ...x, ...p }));
  const st = textStyles(t, u);
  const tool = (key: string, on: boolean, child: ReactNode, press: () => void, label: string) => (
    <Pressable key={key} onPress={press} style={[s.tTool, on && s.tToolOn]} accessibilityLabel={label}>
      {child}
    </Pressable>
  );
  return (
    <FadeIn style={s.overlay}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, paddingTop: insets.top }}>
      <TopBar right={<BarBtn label="Done" bold onPress={() => onDone(t)} />} />
      <VSlider value={t.size} min={4} max={16} onChange={size => set({ size })} />
      <View style={s.textStage}>
        <View style={st.box}>
          <AutoInput
            multiline
            autoCapitalize="none"
            value={t.text}
            onChangeText={text => set({ text })}
            maxLength={200}
            style={[st.text, { padding: 0, width: 80 * u }]}
            selectionColor="#fff"
            scrollEnabled={false}
            accessibilityLabel="Story text"
          />
        </View>
      </View>
      <View style={s.textBottom}>
        {tab === 'font' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 12 }} keyboardShouldPersistTaps="always">
            {FONTS.map(f => (
              <Pressable key={f.id} onPress={() => set({ font: f.id })} style={[s.fontChip, t.font === f.id && s.fontChipSel]}>
                <Text style={[{ color: t.font === f.id ? '#000' : '#fff', fontSize: 14 }, FONT_STYLE[f.id], { textTransform: 'none' }]}>{f.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <Palette value={t.color} onChange={color => set({ color })} />
        )}
        <View style={s.tTools}>
          {tool('font', tab === 'font', <Text style={s.tToolTxt}>Aa</Text>, () => setTab('font'), 'Font')}
          {tool('color', tab === 'color', <Swatch colors={['#fcaf45', '#e1306c', '#833ab4', '#3897f0']} size={20} round angle={90} />, () => setTab('color'), 'Colour')}
          {tool('anim', t.animate, <Text style={[s.tToolTxt, { fontStyle: 'italic' }]}>{'//A'}</Text>, () => set({ animate: !t.animate }), 'Animate text')}
          {tool('fx', t.effect !== 'none', <Text style={[s.tToolTxt, { textShadowColor: '#fff', textShadowRadius: 4 }]}>A</Text>, () => set({ effect: next(TEXT_FX, t.effect) }), `Text effect: ${t.effect}`)}
          {tool('align', false, <AlignIcon a={t.align} />, () => set({ align: next(ALIGNS, t.align) }), `Align ${t.align}`)}
          {tool('bg', t.bg !== 'none', <View style={s.boxedA}><Text style={[s.tToolTxt, { fontSize: 12 }]}>A</Text></View>, () => set({ bg: next(BGS, t.bg) }), `Background: ${t.bg}`)}
          {tool('ai', false, <Text style={s.tToolTxt}>A<Text style={{ fontSize: 9 }}>✦</Text></Text>, () => {
            set(TEXT_PRESETS[preset % TEXT_PRESETS.length]);
            setPreset(preset + 1);
          }, 'AI text styles')}
        </View>
        <View style={s.tActions}>
          <Pressable style={s.tAction} onPress={() => set({ text: t.text + (t.text && !t.text.endsWith(' ') ? ' @' : '@') })}>
            <Text style={s.tActionTxt}>@ Mention</Text>
          </Pressable>
          <Pressable style={s.tAction} onPress={onLocation}>
            <Text style={s.tActionTxt}>📍 Location</Text>
          </Pressable>
        </View>
      </View>
      </KeyboardAvoidingView>
    </FadeIn>
  );
}

// ----------------------------------------------------------------------------- Sticker tray
export type TrayPick = StickerKind | 'link' | 'gifs';

export function StickerTray({ onPick, onClose }: { onPick: (k: TrayPick) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const chips = STICKER_CHIPS.filter(c => !q || (c.label || c.kind).toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet onClose={onClose} tall>
      <View style={s.pad}><SearchBox value={q} onChange={setQ} /></View>
      <ScrollView contentContainerStyle={{ paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        <View style={s.chipGrid}>
          {chips.map(c => (
            <Pressable key={c.kind} style={s.trayChip} onPress={() => onPick(c.kind)} accessibilityLabel={c.label || c.kind}>
              <Text style={[s.trayChipIcon, { color: c.color }]}>{c.icon}</Text>
              {c.kind === 'slider' && <View style={s.chipSlider}><Grad colors={['#fcaf45', '#e1306c', '#833ab4']} angle={90} /></View>}
              {!!c.label && <Text style={[s.trayChipTxt, { color: c.color }]}>{c.label}</Text>}
            </Pressable>
          ))}
        </View>
        {!q && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 14, paddingTop: 12 }}>
            <Pressable style={s.trayCard} onPress={() => onPick('cutout')}>
              <View style={s.cardArt}><Text style={{ fontSize: 30 }}>✂️ 🧍 🧍‍♀️</Text></View>
              <Text style={s.cardLabel}>Cutouts</Text>
            </Pressable>
            <Pressable style={s.trayCard} onPress={() => onPick('gifs')}>
              <View style={s.cardArt}><Text style={{ fontSize: 30 }}>{GIFS.slice(0, 4).map(g => g.emoji).join(' ')}</Text></View>
              <Text style={s.cardLabel}>GIFs</Text>
            </Pressable>
            <Pressable style={s.trayCard} onPress={() => onPick('time')}>
              <View style={s.cardArt}><Text style={{ fontSize: 26, color: '#fff', fontWeight: '800' }}>{fmtTime(new Date())}</Text></View>
              <Text style={s.cardLabel}>Time</Text>
            </Pressable>
          </ScrollView>
        )}
      </ScrollView>
    </Sheet>
  );
}

/** Generic list picker sheet (Location, mention sticker, Donation, Highlight). */
export function ListPicker<T>({ title, items, render, keyOf, filter, onPick, onClose, placeholder }: {
  title: string; items: T[]; render: (t: T) => ReactNode; keyOf: (t: T) => string; filter: (t: T, q: string) => boolean;
  onPick: (t: T) => void; onClose: () => void; placeholder?: string;
}) {
  const [q, setQ] = useState('');
  return (
    <Sheet onClose={onClose} tall>
      <Text style={s.sheetTitle}>{title}</Text>
      <View style={s.pad}><SearchBox value={q} onChange={setQ} placeholder={placeholder} /></View>
      <ScrollView keyboardShouldPersistTaps="handled">
        {items.filter(t => !q || filter(t, q.toLowerCase())).map(t => (
          <Pressable key={keyOf(t)} style={s.row} onPress={() => onPick(t)}>{render(t)}</Pressable>
        ))}
      </ScrollView>
    </Sheet>
  );
}

const RowText = ({ b, small }: { b: string; small?: string }) => (
  <View style={{ flex: 1 }}>
    <Text style={s.rowB} numberOfLines={1}>{b}</Text>
    {!!small && <Text style={s.rowSmall} numberOfLines={1}>{small}</Text>}
  </View>
);
const RowIcon = ({ c }: { c: string }) => <View style={s.rowIcon}><Text style={{ fontSize: 18, color: '#fff' }}>{c}</Text></View>;
const Avatar = ({ uri }: { uri: string }) => (uri ? <Image source={{ uri }} style={s.rowAvatar} /> : <View style={[s.rowAvatar, { backgroundColor: '#333' }]} />);

export const pickers = {
  location: (onPick: (name: string) => void, onClose: () => void) => (
    <ListPicker title="Location" items={PLACES} keyOf={p => p} filter={(p, q) => p.toLowerCase().includes(q)} onPick={onPick} onClose={onClose} placeholder="Search locations"
      render={p => <><RowIcon c="📍" /><RowText b={p} small="Atlanta, Georgia" /></>} />
  ),
  charity: (onPick: (name: string) => void, onClose: () => void) => (
    <ListPicker title="Choose a nonprofit" items={CHARITIES} keyOf={p => p} filter={(p, q) => p.toLowerCase().includes(q)} onPick={onPick} onClose={onClose}
      render={p => <><RowIcon c="♡" /><RowText b={p} small="Nonprofit organization · demo" /></>} />
  ),
  highlight: (onPick: (h: { name: string; cover: string }) => void, onClose: () => void) => (
    <ListPicker title="Highlights" items={HIGHLIGHTS} keyOf={h => h.name} filter={(h, q) => h.name.toLowerCase().includes(q)} onPick={onPick} onClose={onClose}
      render={h => <><Swatch colors={artColors(h.cover)} size={44} round /><RowText b={h.name} /></>} />
  ),
  person: (people: Person[], onPick: (p: Person) => void, onClose: () => void) => (
    <ListPicker title="Mention" items={people} keyOf={p => p.username} filter={(p, q) => (p.username + p.full_name).toLowerCase().includes(q)} onPick={onPick} onClose={onClose}
      render={p => <><Avatar uri={p.avatar} /><RowText b={p.full_name || p.username} small={p.username} /></>} />
  ),
};

export function EmojiPicker({ onPick, onClose, title = 'Emoji reaction' }: { onPick: (e: string) => void; onClose: () => void; title?: string }) {
  return (
    <Sheet onClose={onClose}>
      <Text style={s.sheetTitle}>{title}</Text>
      <View style={s.emojiGrid}>
        {EMOJIS.map(e => (
          <Pressable key={e} onPress={() => onPick(e)} style={s.emojiCell}><Text style={{ fontSize: 34 }}>{e}</Text></Pressable>
        ))}
      </View>
    </Sheet>
  );
}

export function GifPicker({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  return (
    <Sheet onClose={onClose} tall>
      <View style={s.pad}><SearchBox value={q} onChange={setQ} placeholder="Search GIFs" /></View>
      <ScrollView contentContainerStyle={s.gifGrid} keyboardShouldPersistTaps="handled">
        {GIFS.filter(g => !q || g.text.toLowerCase().includes(q.toLowerCase()) || g.id.includes(q.toLowerCase())).map(g => (
          <Pressable key={g.id} style={s.gifCell} onPress={() => onPick(g.id)} accessibilityLabel={g.text}>
            <StickerBody s={{ ...defaultSticker({ kind: 'gif', gif: g.id }), id: g.id }} mode="edit" u={2.4} />
          </Pressable>
        ))}
      </ScrollView>
    </Sheet>
  );
}

// ----------------------------------------------------------------------------- interactive sticker editors
export type Editable = Extract<StickerData, { kind: 'poll' | 'questions' | 'slider' | 'countdown' | 'add_yours' | 'hashtag' }>;

export function newEditable(kind: Editable['kind'], avatar?: string): Editable {
  switch (kind) {
    case 'poll': return { kind, question: '', options: ['Yes', 'No'] };
    case 'questions': return { kind, prompt: 'Ask me a question', avatar };
    case 'slider': return { kind, question: '', emoji: '😍' };
    case 'countdown': return { kind, name: '', end: Date.now() + 24 * 3600 * 1000, reminders: true, color: '#a307ba' };
    case 'add_yours': return { kind, prompt: '', avatar };
    case 'hashtag': return { kind, tag: '' };
  }
}

const CD_COLORS = ['#a307ba', '#e1306c', '#3897f0', '#262626', '#f77737'];
const CD_PRESETS: [string, number][] = [['1 hour', 3600e3], ['6 hours', 6 * 3600e3], ['Tomorrow', 24 * 3600e3], ['3 days', 3 * 24 * 3600e3], ['1 week', 7 * 24 * 3600e3]];

export function StickerEditor({ initial, u, onDone, onCancel }: { initial: Editable; u: number; onDone: (d: Editable) => void; onCancel: () => void }) {
  const insets = useSafeAreaInsets();
  const [d, setD] = useState<Editable>(initial);
  const set = (p: Partial<Editable>) => setD(x => ({ ...x, ...p }) as Editable);
  const ok = d.kind === 'poll' ? d.options.filter(o => o.trim()).length >= 2 : d.kind === 'hashtag' ? !!d.tag.trim() : true;
  const white = { backgroundColor: '#fff', borderRadius: 3 * u };
  return (
    <FadeIn style={s.overlay}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, paddingTop: insets.top }}>
      <TopBar
        left={<BarBtn label="Cancel" onPress={onCancel} />}
        mid={d.kind === 'countdown' ? <Pressable onPress={() => set({ color: next(CD_COLORS, d.color) })} style={[s.colorCycle, { backgroundColor: d.color }]} accessibilityLabel="Change colour" /> : null}
        right={<BarBtn label="Done" bold disabled={!ok} onPress={() => onDone(d)} />}
      />
      <ScrollView contentContainerStyle={s.editorStage} keyboardShouldPersistTaps="handled">
        {d.kind === 'poll' && (
          <View style={[white, { width: 58 * u, overflow: 'hidden' }]}>
            <AutoInput placeholder="ASK A QUESTION…" placeholderTextColor="rgba(255,255,255,0.5)" value={d.question} maxLength={60} onChangeText={question => set({ question })}
              style={{ backgroundColor: '#1a1a1a', color: '#fff', textAlign: 'center', fontWeight: '800', fontSize: 4.4 * u, padding: 3 * u }} />
            <View style={{ padding: 2.6 * u, gap: 2 * u }}>
              {d.options.map((o, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#efeff2', borderRadius: 2.6 * u }}>
                  <TextInput value={o} maxLength={24} onChangeText={v => set({ options: d.options.map((x, j) => (j === i ? v : x)) })}
                    style={{ flex: 1, padding: 3 * u, fontWeight: '700', fontSize: 4 * u, color: '#262626' }} />
                  {d.options.length > 2 && <Pressable hitSlop={8} onPress={() => set({ options: d.options.filter((_, j) => j !== i) })} style={{ paddingHorizontal: 3 * u }}><Text style={{ fontSize: 5 * u, color: '#999' }}>×</Text></Pressable>}
                </View>
              ))}
              {d.options.length < 4 && (
                <Pressable onPress={() => set({ options: [...d.options, ''] })} style={{ borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#c7c7c7', borderRadius: 2.6 * u, padding: 3 * u }}>
                  <Text style={{ color: '#8e8e8e', fontWeight: '600', fontSize: 3.8 * u }}>Add another option…</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}
        {d.kind === 'questions' && (
          <View style={{ alignItems: 'center' }}>
            <View style={[white, { width: 62 * u, padding: 4 * u, paddingTop: 7 * u, alignItems: 'center' }]}>
              {!!d.avatar && <Image source={{ uri: d.avatar }} style={{ position: 'absolute', top: -5.5 * u, width: 11 * u, height: 11 * u, borderRadius: 5.5 * u, borderWidth: 0.8 * u, borderColor: '#fff' }} />}
              <AutoInput value={d.prompt} maxLength={60} onChangeText={prompt => set({ prompt })} multiline
                style={{ fontWeight: '700', fontSize: 5.2 * u, color: '#262626', textAlign: 'center', marginBottom: 3 * u, padding: 0 }} />
              <View style={{ alignSelf: 'stretch', backgroundColor: '#efefef', borderRadius: 2 * u, padding: 3 * u }}><Text style={{ color: '#8e8e8e', textAlign: 'center', fontSize: 3.8 * u }}>Type something…</Text></View>
            </View>
            <Text style={s.hint}>Viewers can respond with text, a photo or a video.</Text>
          </View>
        )}
        {d.kind === 'slider' && (
          <View style={{ alignItems: 'center', gap: 16 }}>
            <View style={[white, { width: 60 * u, padding: 4 * u }]}>
              <AutoInput placeholder="Ask a question…" placeholderTextColor="#a8a8a8" value={d.question} maxLength={60} onChangeText={question => set({ question })}
                style={{ fontWeight: '700', fontSize: 4.8 * u, color: '#262626', textAlign: 'center', marginBottom: 4 * u, padding: 0 }} />
              <View style={{ height: 2 * u, borderRadius: u, backgroundColor: '#efefef', marginHorizontal: 2 * u, marginVertical: 3 * u }}>
                <Text style={{ position: 'absolute', left: '2%', top: -4.5 * u, fontSize: 8 * u }}>{d.emoji}</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {EMOJIS.slice(0, 8).map(e => (
                <Pressable key={e} onPress={() => set({ emoji: e })} style={[s.emojiPick, e === d.emoji && { backgroundColor: 'rgba(255,255,255,0.25)' }]}><Text style={{ fontSize: 26 }}>{e}</Text></Pressable>
              ))}
            </View>
          </View>
        )}
        {d.kind === 'countdown' && (
          <View style={{ width: 70 * u, backgroundColor: d.color, borderRadius: 3 * u, padding: 4 * u, alignItems: 'center' }}>
            <AutoInput placeholder="COUNTDOWN NAME" placeholderTextColor="rgba(255,255,255,0.55)" value={d.name} maxLength={40} onChangeText={name => set({ name })}
              style={{ color: '#fff', fontWeight: '800', fontSize: 4.6 * u, textAlign: 'center', marginBottom: 2 * u, padding: 0 }} />
            <StickerBody s={{ ...defaultSticker({ ...d, name: ' ' }), id: 'cd-preview' }} mode="edit" u={u * 0.95} />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 3.4 * u, marginTop: 3 * u, marginBottom: 2 * u }}>Set end date and time</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
              {CD_PRESETS.map(([label, ms]) => (
                <Pressable key={label} onPress={() => set({ end: Date.now() + ms })} style={s.cdPreset}><Text style={s.cdPresetTxt}>{label}</Text></Pressable>
              ))}
              <Pressable onPress={() => set({ end: Math.max(Date.now() + 60e3, d.end - 3600e3) })} style={s.cdPreset}><Text style={s.cdPresetTxt}>− 1h</Text></Pressable>
              <Pressable onPress={() => set({ end: d.end + 3600e3 })} style={s.cdPreset}><Text style={s.cdPresetTxt}>+ 1h</Text></Pressable>
            </View>
          </View>
        )}
        {d.kind === 'add_yours' && (
          <View style={[white, { width: 62 * u, padding: 4 * u, alignItems: 'center' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 * u, marginBottom: 2 * u }}>
              {!!d.avatar && <Image source={{ uri: d.avatar }} style={{ width: 7 * u, height: 7 * u, borderRadius: 3.5 * u }} />}
              <Text style={{ color: '#e1306c', fontWeight: '800', fontSize: 3.6 * u }}>Add Yours</Text>
            </View>
            <AutoInput placeholder="Show your…" placeholderTextColor="#a8a8a8" value={d.prompt} maxLength={60} onChangeText={prompt => set({ prompt })}
              style={{ fontWeight: '700', fontSize: 5.4 * u, color: '#262626', textAlign: 'center', marginBottom: 3 * u, padding: 0 }} />
            <View style={{ alignSelf: 'stretch', backgroundColor: '#efefef', borderRadius: 2 * u, padding: 2.6 * u, alignItems: 'center' }}><Text style={{ fontWeight: '700', fontSize: 3.8 * u, color: '#262626' }}>⊕ Add yours</Text></View>
          </View>
        )}
        {d.kind === 'hashtag' && (
          <View style={{ alignItems: 'center', gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 2 * u, paddingHorizontal: 3 * u, paddingVertical: 1.6 * u }}>
              <Text style={{ color: '#a307ba', fontWeight: '800', fontSize: 6 * u }}>#</Text>
              <AutoInput value={d.tag} maxLength={30} placeholder="HASHTAG" placeholderTextColor="#d9a5e6" autoCapitalize="characters" autoCorrect={false}
                onChangeText={v => set({ tag: v.replace(/[^\p{L}\p{N}_]/gu, '') })}
                style={{ color: '#a307ba', fontWeight: '800', fontSize: 6 * u, minWidth: 30 * u, padding: 0 }} />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
              {HASHTAGS.filter(h => h.startsWith(d.tag.toLowerCase())).slice(0, 6).map(h => (
                <Pressable key={h} onPress={() => set({ tag: h })} style={s.suggest}><Text style={{ color: '#fff', fontWeight: '600' }}>#{h}</Text></Pressable>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
      {d.kind === 'countdown' && (
        <View style={[s.editorFooter, { paddingBottom: insets.bottom + 12 }]}>
          <Text style={{ color: '#fff', flex: 1, fontSize: 13 }}>Let people turn on reminders and share this countdown in their story</Text>
          <Toggle on={d.reminders} onChange={reminders => set({ reminders })} label="Reminders" />
        </View>
      )}
      </KeyboardAvoidingView>
    </FadeIn>
  );
}

// ----------------------------------------------------------------------------- Audio
export function SongArt({ art, size = 44 }: { art: string; size?: number }) {
  return <Swatch colors={artColors(art)} size={size}><Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: size * 0.3 }}>♪</Text></Swatch>;
}

function EqBars() {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const l = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]));
    l.start();
    return () => l.stop();
  }, [v]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 12, marginRight: 5 }}>
      {[0, 1, 2].map(i => (
        <Animated.View key={i} style={{ width: 3, height: 12, backgroundColor: '#0095f6', transform: [{ scaleY: v.interpolate({ inputRange: [0, 1], outputRange: i === 1 ? [1, 0.3] : [0.3, 1] }) }] }} />
      ))}
    </View>
  );
}

const AUDIO_TABS = [['foryou', 'For you'], ['trending', 'Trending'], ['original', 'Original audio'], ['saved', 'Saved']] as const;

export function AudioPicker({ onChoose, onClose }: { onChoose: (s: Song) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<(typeof AUDIO_TABS)[number][0]>('foryou');
  const [saved, setSaved] = useState<string[]>(() => SONGS.filter(x => x.tabs.includes('saved')).map(x => x.id));
  const [playing, setPlaying] = useState<Song | null>(null);
  const [paused, setPaused] = useState(false);
  const [feat, setFeat] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setFeat(f => (f + 1) % FEATURED_SONGS.length), 3500);
    return () => clearInterval(t);
  }, []);
  const list = SONGS.filter(x => (q ? (x.title + x.artist).toLowerCase().includes(q.toLowerCase()) : tab === 'saved' ? saved.includes(x.id) : x.tabs.includes(tab)));
  const featured = songById(FEATURED_SONGS[feat])!;
  return (
    <Sheet
      onClose={onClose}
      tall
      footer={playing ? (
        <View style={s.miniPlayer}>
          <SongArt art={playing.art} size={36} />
          <RowText b={playing.title} small={playing.artist} />
          <Pressable hitSlop={8} onPress={() => setPaused(!paused)} accessibilityLabel={paused ? 'Play' : 'Pause'}><Text style={{ color: '#fff', fontSize: 18 }}>{paused ? '▶' : '❚❚'}</Text></Pressable>
          <Pressable onPress={() => onChoose(playing)} style={s.nextBtn} accessibilityLabel="Use this audio"><Text style={{ color: '#000', fontSize: 18, fontWeight: '800' }}>→</Text></Pressable>
        </View>
      ) : null}
    >
      <View style={s.pad}><SearchBox value={q} onChange={setQ} placeholder="Search…" /></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs} style={{ flexGrow: 0 }}>
        {AUDIO_TABS.map(([id, label]) => (
          <Pressable key={id} onPress={() => setTab(id)} style={[s.tab, tab === id && s.tabSel]}><Text style={[s.tabTxt, tab === id && { color: '#000' }]}>{label}</Text></Pressable>
        ))}
      </ScrollView>
      <ScrollView keyboardShouldPersistTaps="handled">
        {!q && (
          <>
            <Pressable style={s.featured} onPress={() => { setPlaying(featured); setPaused(false); }}>
              <Grad colors={artColors(featured.art)} angle={100} radius={12} />
              <SongArt art={featured.art} size={56} />
              <View><Text style={s.rowB}>{featured.title}</Text><Text style={[s.rowSmall, { color: '#fff' }]}>{featured.artist}</Text></View>
            </Pressable>
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 5, marginBottom: 6 }}>
              {FEATURED_SONGS.map((id, i) => <View key={id} style={[s.dot, { width: 5, height: 5 }, i === feat && s.dotOn]} />)}
            </View>
          </>
        )}
        {list.map(x => (
          <View key={x.id} style={[s.row, playing?.id === x.id && { backgroundColor: 'rgba(255,255,255,0.06)' }]}>
            <Pressable style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }} onPress={() => { setPlaying(x); setPaused(false); }}>
              <SongArt art={x.art} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {playing?.id === x.id && !paused && <EqBars />}
                  <Text style={[s.rowB, playing?.id === x.id && { color: '#0095f6' }]} numberOfLines={1}>{x.title}</Text>
                </View>
                <Text style={s.rowSmall} numberOfLines={1}>{x.artist} · {x.reels} reels · {x.duration}</Text>
              </View>
            </Pressable>
            <Pressable hitSlop={8} accessibilityLabel="Save audio" onPress={() => setSaved(v => (v.includes(x.id) ? v.filter(y => y !== x.id) : [...v, x.id]))}>
              <Svg width={22} height={22} viewBox="0 0 24 24" fill={saved.includes(x.id) ? '#fff' : 'none'} stroke="#fff" strokeWidth={2}><Path d="M19 21 12 16 5 21V3h14z" /></Svg>
            </Pressable>
          </View>
        ))}
        {!list.length && <Text style={s.empty}>No audio found</Text>}
      </ScrollView>
    </Sheet>
  );
}

const MUSIC_STYLES: { id: MusicStyle; label: string }[] = [
  { id: 'none', label: 'None' }, { id: 'card', label: 'Card' }, { id: 'compact', label: 'Compact' }, { id: 'vinyl', label: 'Vinyl' }, { id: 'wave', label: 'Wave' },
];

export function ClipEditor({ song, initial, u, onDone, onCancel }: { song: Song; initial?: CreatorMusic; u: number; onDone: (m: CreatorMusic) => void; onCancel: () => void }) {
  const insets = useSafeAreaInsets();
  const [style, setStyle] = useState<MusicStyle>(initial?.style ?? 'card');
  const [len, setLen] = useState<15 | 30>(initial?.clip_len ?? 15);
  const [start, setStart] = useState(initial?.clip_start ?? 0);
  const [playing, setPlaying] = useState(true);
  const [pos, setPos] = useState(0);
  const total = useMemo(() => {
    const [m, sec] = song.duration.split(':').map(Number);
    return m * 60 + sec;
  }, [song]);
  useEffect(() => {
    if (!playing) {
      return;
    }
    const t = setInterval(() => setPos(p => (p + 0.1) % len), 100);
    return () => clearInterval(t);
  }, [playing, len]);
  const bars = useMemo(() => Array.from({ length: 48 }, (_, i) => 0.3 + Math.abs(Math.sin(i * 1.7 + song.id.length)) * 0.7), [song]);
  const waveW = useRef(1);
  const span = Math.max(total, len);
  const drag = (x: number) => setStart(Math.round(Math.min(Math.max(0, total - len), (Math.min(1, Math.max(0, x / waveW.current))) * total)));
  const pan = useMemo(
    () => PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => drag(e.nativeEvent.locationX),
      onPanResponderMove: e => drag(e.nativeEvent.locationX),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [total, len],
  );
  return (
    <View style={[s.overlay, { paddingTop: insets.top, backgroundColor: 'rgba(0,0,0,0.35)' }]}>
      <TopBar
        left={<BarBtn label="Cancel" onPress={onCancel} />}
        mid={<SongArt art={song.art} size={32} />}
        right={<BarBtn label="Done" bold onPress={() => onDone({ id: song.id, title: song.title, artist: song.artist, art: song.art, style, clip_start: start, clip_len: len })} />}
      />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        {style !== 'none' ? (
          <StickerBody s={{ ...defaultSticker({ kind: 'music', title: song.title, artist: song.artist, art: song.art, style }), id: 'clip' }} mode="edit" u={u} />
        ) : (
          <View style={{ alignItems: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>♫ {song.artist} · {song.title}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, marginTop: 4 }}>Shown next to your name</Text>
          </View>
        )}
      </View>
      <View style={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 14, gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
          {MUSIC_STYLES.map(m => (
            <Pressable key={m.id} onPress={() => setStyle(m.id)} style={[s.styleChip, style === m.id && s.styleChipSel]}><Text style={[s.styleChipTxt, style === m.id && { color: '#000' }]}>{m.label}</Text></Pressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable onPress={() => setLen(len === 15 ? 30 : 15)} style={s.lenBtn} accessibilityLabel="Clip length"><Text style={s.lenTxt}>{len}</Text></Pressable>
          <View style={s.progress}><View style={[s.progressFill, { width: `${(pos / len) * 100}%` }]} /></View>
          <Pressable onPress={() => setPlaying(!playing)} style={s.lenBtn} accessibilityLabel={playing ? 'Pause' : 'Play'}><Text style={s.lenTxt}>{playing ? '❚❚' : '▶'}</Text></Pressable>
        </View>
        <View {...pan.panHandlers} onLayout={e => (waveW.current = e.nativeEvent.layout.width)} style={s.waveEdit}>
          {bars.map((h, i) => <View key={i} pointerEvents="none" style={{ flex: 1, marginHorizontal: 1, height: `${h * 100}%`, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.85)' }} />)}
          <View pointerEvents="none" style={[s.waveWindow, { left: `${(start / span) * 100}%`, width: `${Math.min(1, len / span) * 100}%` }]} />
        </View>
        <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12, textAlign: 'center' }}>
          {Math.floor(start / 60)}:{String(start % 60).padStart(2, '0')} · drag to choose the part of the song
        </Text>
      </View>
    </View>
  );
}

// ----------------------------------------------------------------------------- Mention (hidden mentions)
export function MentionSheet({ people, initial, onDone }: { people: Person[]; initial: string[]; onDone: (u: string[]) => void }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string[]>(initial);
  const [allowReshare, setAllowReshare] = useState(true);
  return (
    <Sheet
      onClose={() => onDone(sel)}
      tall
      footer={
        <View style={s.sheetFoot}>
          <View style={s.settingRow}><Text style={s.settingTxt}>Allow people you mention to add this to their story</Text><Toggle on={allowReshare} onChange={setAllowReshare} /></View>
          <Pressable style={s.primary} onPress={() => onDone(sel)}><Text style={s.primaryTxt}>Done</Text></Pressable>
        </View>
      }
    >
      <View style={s.pad}><SearchBox value={q} onChange={setQ} /></View>
      <Text style={s.note}>People added here will be mentioned in your story but their username won't be visible.</Text>
      <ScrollView keyboardShouldPersistTaps="handled">
        {people.filter(p => !q || (p.username + p.full_name).toLowerCase().includes(q.toLowerCase())).map(p => (
          <Pressable key={p.username} style={s.row} onPress={() => setSel(v => (v.includes(p.username) ? v.filter(x => x !== p.username) : [...v, p.username]))}>
            <Avatar uri={p.avatar} />
            <RowText b={p.full_name || p.username} small={p.username} />
            <View style={[s.radio, sel.includes(p.username) && s.radioOn]} />
          </Pressable>
        ))}
      </ScrollView>
    </Sheet>
  );
}

// ----------------------------------------------------------------------------- Background
export function BackgroundBar({ value, allowNone, onChange, onDone, onCancel }: {
  value?: string[]; allowNone: boolean; onChange: (g?: string[]) => void; onDone: () => void; onCancel: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[StyleSheet.absoluteFill, { paddingTop: insets.top, zIndex: 40 }]} pointerEvents="box-none">
      <TopBar left={<BarBtn label="Cancel" onPress={onCancel} />} mid={<Text style={[s.barBtn, { fontWeight: '800' }]}>Background</Text>} right={<BarBtn label="Done" bold onPress={onDone} />} />
      <View style={{ flex: 1 }} pointerEvents="none" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginBottom: insets.bottom + 90 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 14, alignItems: 'center' }}>
        <Pressable style={s.eyedrop} accessibilityLabel="Random colours" onPress={() => onChange(GRADIENTS[Math.floor(Math.random() * GRADIENTS.length)])}>
          <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth={2}><Path d="m14 7 3 3M5 19l1-4 8.5-8.5a2.1 2.1 0 0 1 3 3L9 18z" /></Svg>
        </Pressable>
        {allowNone && (
          <Pressable onPress={() => onChange(undefined)} style={[s.bgSwatch, { backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }, !value && s.bgSwatchSel]} accessibilityLabel="No background">
            <View style={{ width: 30, height: 2, backgroundColor: '#ed4956', transform: [{ rotate: '-45deg' }] }} />
          </Pressable>
        )}
        {GRADIENTS.map(g => (
          <Pressable key={g.join()} onPress={() => onChange(g)} style={[s.bgSwatch, value?.join() === g.join() && s.bgSwatchSel]} accessibilityLabel="Gradient">
            <Grad colors={g} angle={135} radius={18} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

// ----------------------------------------------------------------------------- Draw
export const BRUSHES: { id: BrushTool; label: string; glyph: string }[] = [
  { id: 'pen', label: 'Pen', glyph: '✎' }, { id: 'arrow', label: 'Arrow', glyph: '↑' }, { id: 'marker', label: 'Marker', glyph: '▮' },
  { id: 'neon', label: 'Neon', glyph: '✺' }, { id: 'eraser', label: 'Eraser', glyph: '⌫' },
];

export function DrawToolbar({ tool, setTool, color, setColor, size, setSize, canUndo, onUndo, onDone }: {
  tool: BrushTool; setTool: (t: BrushTool) => void; color: string; setColor: (c: string) => void;
  size: number; setSize: (n: number) => void; canUndo: boolean; onUndo: () => void; onDone: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <>
      <View style={[s.drawTop, { top: insets.top + 6 }]}>
        <Pressable onPress={onUndo} disabled={!canUndo} hitSlop={8} accessibilityLabel="Undo"><Text style={[s.undo, !canUndo && { opacity: 0.35 }]}>↶</Text></Pressable>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {BRUSHES.map(b => (
            <Pressable key={b.id} onPress={() => setTool(b.id)} style={[s.brush, tool === b.id && s.brushSel]} accessibilityLabel={b.label}>
              <Text style={{ color: tool === b.id ? '#000' : '#fff', fontSize: 15 }}>{b.glyph}</Text>
            </Pressable>
          ))}
        </View>
        <BarBtn label="Done" bold onPress={onDone} />
      </View>
      <VSlider value={size} min={0.004} max={0.05} onChange={setSize} top={insets.top + 80} />
      {tool !== 'eraser' && <View style={[s.drawBottom, { bottom: insets.bottom + 84 }]}><Palette value={color} onChange={setColor} /></View>}
    </>
  );
}

// ----------------------------------------------------------------------------- More / Share / Discard
export function MoreMenu({ aiLabel, commentsOff, top, onToggleAi, onToggleComments, onClose }: {
  aiLabel: boolean; commentsOff: boolean; top: number; onToggleAi: () => void; onToggleComments: () => void; onClose: () => void;
}) {
  return (
    <Pressable style={[StyleSheet.absoluteFill, { zIndex: 60 }]} onPress={onClose}>
      <View style={[s.popover, { top }]}>
        <Pressable style={s.popRow} onPress={onToggleAi}><Text style={s.popIcon}>🏷</Text><Text style={s.popTxt}>Label AI</Text>{aiLabel && <Text style={{ color: '#0095f6', fontWeight: '800' }}>✓</Text>}</Pressable>
        <View style={s.sep} />
        <Pressable style={s.popRow} onPress={onToggleComments}><Text style={s.popIcon}>⊘</Text><Text style={s.popTxt}>{commentsOff ? 'Turn on commenting' : 'Turn off commenting'}</Text></Pressable>
      </View>
    </Pressable>
  );
}

export function ShareSheet({ people, avatar, closeFriendsCount, onShare, onClose }: {
  people: Person[]; avatar?: string; closeFriendsCount: number; onShare: (closeFriends: boolean, sentTo: string[]) => void; onClose: () => void;
}) {
  const [aud, setAud] = useState<'story' | 'cf' | null>('story');
  const [sent, setSent] = useState<string[]>([]);
  return (
    <Sheet
      onClose={onClose}
      tall
      footer={
        <View style={s.sheetFoot}>
          <Pressable style={[s.primary, !aud && { opacity: 0.4 }]} disabled={!aud} onPress={() => aud && onShare(aud === 'cf', sent)}><Text style={s.primaryTxt}>Share</Text></Pressable>
        </View>
      }
    >
      <Text style={s.sheetTitle}>Share</Text>
      <ScrollView>
        <Pressable style={s.row} onPress={() => setAud(aud === 'story' ? null : 'story')}>
          <Avatar uri={avatar ?? ''} />
          <RowText b="Your story" />
          <View style={[s.radio, aud === 'story' && s.radioOn]} />
        </Pressable>
        <Pressable style={s.row} onPress={() => setAud(aud === 'cf' ? null : 'cf')}>
          <View style={[s.rowIcon, { backgroundColor: '#1fb141' }]}><Text style={{ color: '#fff', fontSize: 18 }}>★</Text></View>
          <RowText b="Close Friends" small={`${closeFriendsCount} ${closeFriendsCount === 1 ? 'person' : 'people'}`} />
          <View style={[s.radio, aud === 'cf' && s.radioOn]} />
        </Pressable>
        <Text style={s.listHead}>Messages</Text>
        {people.map(p => (
          <View key={p.username} style={s.row}>
            <Avatar uri={p.avatar} />
            <RowText b={p.full_name || p.username} small={p.username} />
            <Pressable onPress={() => setSent(v => (v.includes(p.username) ? v : [...v, p.username]))} style={[s.send, sent.includes(p.username) && s.sent]}>
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{sent.includes(p.username) ? 'Sent' : 'Send'}</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </Sheet>
  );
}

export function DiscardDialog({ onDiscard, onSave, onKeep }: { onDiscard: () => void; onSave: () => void; onKeep: () => void }) {
  return (
    <Pressable style={[StyleSheet.absoluteFill, s.dialogBackdrop]} onPress={onKeep}>
      <Pressable style={s.dialog} onPress={() => {}}>
        <View style={s.dialogHead}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 17 }}>Discard media?</Text>
          <Text style={{ color: '#a8a8a8', fontSize: 13, textAlign: 'center', marginTop: 6 }}>If you go back now, you will lose any changes you've made.</Text>
        </View>
        {[['Discard', onDiscard, '#ed4956'], ['Save draft', onSave, '#fff'], ['Keep editing', onKeep, '#fff']].map(([label, fn, color]) => (
          <Pressable key={label as string} style={s.dialogRow} onPress={fn as () => void}>
            <Text style={{ color: color as string, fontWeight: label === 'Discard' ? '700' : '500', fontSize: 15 }}>{label as string}</Text>
          </Pressable>
        ))}
      </Pressable>
    </Pressable>
  );
}

// ----------------------------------------------------------------------------- styles
const s = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '62%', backgroundColor: '#262626', borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 8 },
  sheetTall: { height: '78%', maxHeight: '78%' },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#5c5c5c', marginBottom: 8 },
  sheetTitle: { color: '#fff', fontWeight: '700', fontSize: 16, textAlign: 'center', marginBottom: 8 },
  pad: { paddingHorizontal: 14, paddingBottom: 10 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#3a3a3c', borderRadius: 10, paddingHorizontal: 10, height: 38 },
  searchInput: { flex: 1, height: 38, color: '#fff', fontSize: 15, paddingVertical: 0, paddingHorizontal: 0 },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)', zIndex: 40 },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, height: 48 },
  topSide: { minWidth: 70 },
  barBtn: { color: '#fff', fontSize: 16, fontWeight: '600' },
  vslider: { position: 'absolute', left: 6, width: 36, alignItems: 'center', zIndex: 5 },
  vtrack: { position: 'absolute', top: 12, bottom: 12, width: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.55)' },
  vthumb: { position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 3, elevation: 3 },
  paletteRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  eyedrop: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: '#fff' },
  swatchSel: { transform: [{ scale: 1.22 }] },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.4)' },
  dotOn: { backgroundColor: '#fff' },
  textStage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
  textBottom: { paddingBottom: 10, gap: 10 },
  fontChip: { paddingHorizontal: 14, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.6)', justifyContent: 'center' },
  fontChipSel: { backgroundColor: '#fff', borderColor: '#fff' },
  tTools: { flexDirection: 'row', justifyContent: 'space-around', marginHorizontal: 12, backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 12, paddingVertical: 4 },
  tTool: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tToolOn: { backgroundColor: 'rgba(255,255,255,0.22)' },
  tToolTxt: { color: '#fff', fontWeight: '800', fontSize: 15 },
  boxedA: { width: 20, height: 20, borderRadius: 4, borderWidth: 1.6, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  tActions: { flexDirection: 'row', marginHorizontal: 12, gap: 8 },
  tAction: { flex: 1, height: 38, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  tActionTxt: { color: '#fff', fontWeight: '700' },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, paddingHorizontal: 12 },
  trayChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#fff', borderRadius: 8, paddingHorizontal: 10, height: 34, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 2, elevation: 2 },
  trayChipIcon: { fontSize: 15, fontWeight: '800' },
  trayChipTxt: { fontWeight: '800', fontSize: 14 },
  chipSlider: { width: 40, height: 5, borderRadius: 3, overflow: 'hidden' },
  trayCard: { width: 150, gap: 6, alignItems: 'center' },
  cardArt: { width: 150, height: 130, borderRadius: 12, backgroundColor: '#3a3a3c', alignItems: 'center', justifyContent: 'center' },
  cardLabel: { color: '#fff', fontWeight: '700', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  rowB: { color: '#fff', fontWeight: '700', fontSize: 15 },
  rowSmall: { color: '#a8a8a8', fontSize: 13, marginTop: 1 },
  rowIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#3a3a3c', alignItems: 'center', justifyContent: 'center' },
  rowAvatar: { width: 44, height: 44, borderRadius: 22 },
  emojiGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', paddingHorizontal: 8, paddingBottom: 12 },
  emojiCell: { width: '25%', alignItems: 'center', paddingVertical: 10 },
  gifGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', paddingHorizontal: 8, paddingBottom: 20 },
  gifCell: { width: '30%', height: 110, alignItems: 'center', justifyContent: 'center' },
  editorStage: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 30 },
  hint: { color: 'rgba(255,255,255,0.75)', fontSize: 13, marginTop: 14 },
  colorCycle: { width: 28, height: 28, borderRadius: 14, borderWidth: 2.5, borderColor: '#fff' },
  emojiPick: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  cdPreset: { backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  cdPresetTxt: { color: '#fff', fontWeight: '700', fontSize: 12.5 },
  suggest: { backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  editorFooter: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, backgroundColor: 'rgba(0,0,0,0.5)' },
  tabs: { gap: 8, paddingHorizontal: 14, paddingBottom: 10 },
  tab: { paddingHorizontal: 14, height: 32, borderRadius: 8, backgroundColor: '#3a3a3c', justifyContent: 'center' },
  tabSel: { backgroundColor: '#fff' },
  tabTxt: { color: '#fff', fontWeight: '700', fontSize: 13.5 },
  featured: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 14, padding: 12, borderRadius: 12, overflow: 'hidden', marginBottom: 6 },
  miniPlayer: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 10, marginTop: 6, padding: 10, borderRadius: 12, backgroundColor: '#4f5bd5' },
  nextBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  empty: { color: '#a8a8a8', textAlign: 'center', marginTop: 30 },
  styleChip: { paddingHorizontal: 12, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center' },
  styleChipSel: { backgroundColor: '#fff' },
  styleChipTxt: { color: '#fff', fontWeight: '700', fontSize: 13 },
  lenBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  lenTxt: { color: '#fff', fontWeight: '800', fontSize: 12 },
  progress: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)', overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#fff' },
  waveEdit: { flexDirection: 'row', alignItems: 'center', height: 54, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.35)', paddingHorizontal: 4 },
  waveWindow: { position: 'absolute', top: 0, bottom: 0, borderWidth: 3, borderColor: '#fff', borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.12)' },
  note: { color: '#a8a8a8', fontSize: 13, paddingHorizontal: 16, paddingBottom: 8 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#737373' },
  radioOn: { borderWidth: 7, borderColor: '#0095f6' },
  sheetFoot: { paddingHorizontal: 16, paddingTop: 10, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#3a3a3c' },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  settingTxt: { color: '#fff', flex: 1, fontSize: 14 },
  primary: { height: 44, borderRadius: 10, backgroundColor: '#0095f6', alignItems: 'center', justifyContent: 'center' },
  primaryTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
  bgSwatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: '#fff', overflow: 'hidden' },
  bgSwatchSel: { transform: [{ scale: 1.2 }], borderWidth: 3 },
  drawTop: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', zIndex: 40 },
  undo: { color: '#fff', fontSize: 26, fontWeight: '700' },
  brush: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
  brushSel: { backgroundColor: '#fff' },
  drawBottom: { position: 'absolute', left: 0, right: 0, zIndex: 40 },
  popover: { position: 'absolute', right: 56, minWidth: 220, backgroundColor: '#262626', borderRadius: 14, paddingVertical: 4, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 12, elevation: 10 },
  popRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  popIcon: { color: '#fff', fontSize: 16, width: 22, textAlign: 'center' },
  popTxt: { color: '#fff', fontSize: 15, flex: 1 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: '#3a3a3c' },
  listHead: { color: '#fff', fontWeight: '700', fontSize: 15, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  send: { backgroundColor: '#0095f6', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 7 },
  sent: { backgroundColor: '#3a3a3c' },
  dialogBackdrop: { backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', zIndex: 70 },
  dialog: { width: 280, backgroundColor: '#262626', borderRadius: 14, overflow: 'hidden' },
  dialogHead: { padding: 20, alignItems: 'center' },
  dialogRow: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#3a3a3c', paddingVertical: 13, alignItems: 'center' },
});
