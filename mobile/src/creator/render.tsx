/* eslint-disable react-native/no-inline-styles -- sticker sizes scale with the story card (u = 1% of its width) */
// Renders a story's creator layer (drawings + stickers) natively. Shared by the editor (mode 'edit') and the
// viewer (mode 'view': vote in polls, drag sliders, answer questions …). Every size is in `u` = 1% of the
// story width (the web build uses cqw), so the composer and the viewer render identically at any size.
import React, { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated, Easing, Image, PanResponder, Platform, Pressable, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop, Circle } from 'react-native-svg';
import {
  artColors, countdownLabel, countdownUnits, GIFS, seededVotes,
  type CreatorDoc, type CreatorSticker, type StickerData, type Stroke, type TextFont,
} from './creatorData';

// ----------------------------------------------------------------------------- gradients
let gradSeq = 0;
/** CSS-style linear gradient (angle in degrees, 0 = up, 90 = right) filling its parent. */
export function Grad({ colors, angle = 160, style, radius }: { colors: string[]; angle?: number; style?: StyleProp<ViewStyle>; radius?: number }) {
  const id = useMemo(() => `g${gradSeq++}`, []);
  const a = (angle * Math.PI) / 180;
  const dx = Math.sin(a) / 2;
  const dy = -Math.cos(a) / 2;
  const cols = colors.length > 1 ? colors : [colors[0] ?? '#000', colors[0] ?? '#000'];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: radius ? 'hidden' : undefined }, style]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1={0.5 - dx} y1={0.5 - dy} x2={0.5 + dx} y2={0.5 + dy}>
            {cols.map((c, i) => <Stop key={i} offset={i / (cols.length - 1)} stopColor={c} />)}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** A small square/round swatch with a gradient (song art, highlight covers, background chips). */
export function Swatch({ colors, size, round, angle = 135, children, style }: { colors: string[]; size: number; round?: boolean; angle?: number; children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ width: size, height: size, borderRadius: round ? size / 2 : size * 0.14, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, style]}>
      <Grad colors={colors} angle={angle} />
      {children}
    </View>
  );
}

// ----------------------------------------------------------------------------- animation helpers
/** 0 → 1 forever (or 0 → 1 → 0 when `bounce`). Native driver: transforms/opacity only. */
function useLoop(ms: number, enabled = true, bounce = false) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const anim = bounce
      ? Animated.sequence([
          Animated.timing(v, { toValue: 1, duration: ms / 2, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(v, { toValue: 0, duration: ms / 2, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ])
      : Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true });
    const loop = Animated.loop(anim);
    loop.start();
    return () => loop.stop();
  }, [v, ms, enabled, bounce]);
  return v;
}

type Anim = 'bounce' | 'spin' | 'pulse' | 'wiggle' | 'float' | 'pop';
function Animate({ kind, children, enabled = true, u = 4 }: { kind: Anim; children: ReactNode; enabled?: boolean; u?: number }) {
  const ms = { bounce: 1400, spin: 2400, pulse: 900, wiggle: 1000, float: 1600, pop: 1600 }[kind];
  const v = useLoop(ms, enabled, kind !== 'spin');
  const transform =
    kind === 'spin' ? [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }]
      : kind === 'bounce' ? [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -2.4 * u] }) }]
        : kind === 'pulse' ? [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.15] }) }]
          : kind === 'wiggle' ? [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['-10deg', '10deg'] }) }]
            : kind === 'float' ? [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -2 * u] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '4deg'] }) }]
              : [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-1deg'] }) }];
  return <Animated.View style={enabled ? { transform } : undefined}>{children}</Animated.View>;
}

// ----------------------------------------------------------------------------- drawings
const VB_W = 900;
const VB_H = 1600;

export function StrokePath({ s }: { s: Stroke }) {
  const pts = s.points.map(([x, y]) => [x * VB_W, y * VB_H]);
  const w = s.size * VB_W;
  if (!pts.length) {
    return null;
  }
  const d = pts.length === 1 ? `M${pts[0][0]},${pts[0][1]} l0.1,0` : 'M' + pts.map(p => p.join(',')).join(' L');
  if (s.tool === 'marker') {
    return <Path d={d} fill="none" stroke={s.color} strokeWidth={w * 1.6} strokeOpacity={0.55} strokeLinecap="square" strokeLinejoin="round" />;
  }
  if (s.tool === 'neon') {
    // glow without an SVG filter: two soft halos under a bright core
    return (
      <G>
        <Path d={d} fill="none" stroke={s.color} strokeWidth={w * 3.4} strokeOpacity={0.18} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={d} fill="none" stroke={s.color} strokeWidth={w * 2} strokeOpacity={0.45} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={d} fill="none" stroke="#fff" strokeWidth={w * 0.7} strokeLinecap="round" strokeLinejoin="round" />
      </G>
    );
  }
  if (s.tool === 'arrow' && pts.length > 1) {
    const [x1, y1] = pts[pts.length - 1];
    const [x0, y0] = pts[Math.max(0, pts.length - 6)];
    const a = Math.atan2(y1 - y0, x1 - x0);
    const L = Math.max(28, w * 4);
    const head = `M${x1 - L * Math.cos(a - 0.5)},${y1 - L * Math.sin(a - 0.5)} L${x1},${y1} L${x1 - L * Math.cos(a + 0.5)},${y1 - L * Math.sin(a + 0.5)}`;
    return (
      <G>
        <Path d={d} fill="none" stroke={s.color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={head} fill="none" stroke={s.color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
      </G>
    );
  }
  return <Path d={d} fill="none" stroke={s.color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;
}

export function DrawingLayer({ strokes, live }: { strokes: Stroke[]; live?: Stroke | null }) {
  if (!strokes.length && !live) {
    return null;
  }
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="none">
        {strokes.map((s, i) => <StrokePath key={i} s={s} />)}
        {live && <StrokePath s={live} />}
      </Svg>
    </View>
  );
}

// ----------------------------------------------------------------------------- text
const ios = Platform.OS === 'ios';
export const FONT_STYLE: Record<TextFont, TextStyle> = {
  classic: { fontWeight: '700' },
  modern: { fontFamily: ios ? 'AvenirNextCondensed-Heavy' : 'sans-serif-condensed', fontWeight: ios ? undefined : '800', textTransform: 'uppercase', letterSpacing: 0.4 },
  signature: { fontFamily: ios ? 'SnellRoundhand-Bold' : 'cursive', fontStyle: ios ? undefined : 'italic' },
  neon: { fontFamily: ios ? 'Futura-Medium' : 'sans-serif-medium' },
  typewriter: { fontFamily: ios ? 'AmericanTypewriter-Semibold' : 'monospace', fontWeight: ios ? undefined : '700' },
  strong: { fontFamily: ios ? 'Futura-CondensedExtraBold' : 'sans-serif-black', fontStyle: 'italic', textTransform: 'uppercase', fontWeight: ios ? undefined : '900' },
  editor: { fontFamily: ios ? 'Georgia-Bold' : 'serif', fontWeight: ios ? undefined : '700' },
  poster: { fontFamily: ios ? 'Didot-Bold' : 'serif', textTransform: 'uppercase', letterSpacing: 1.6, fontWeight: ios ? undefined : '700' },
};
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
const LIGHT = ['#ffffff', '#fdcb5c', '#ffd2d3', '#ffdbb4', '#efefef', '#dbdbdb', '#c7c7c7'];

export function textStyles(s: Extract<StickerData, { kind: 'text' }>, u: number): { box: ViewStyle; text: TextStyle } {
  const light = LIGHT.includes(s.color.toLowerCase());
  const text: Mutable<TextStyle> = {
    ...FONT_STYLE[s.font],
    fontSize: s.size * u,
    lineHeight: s.size * u * 1.18,
    textAlign: s.align,
    color: s.color,
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowRadius: 2,
    textShadowOffset: { width: 0, height: 1 },
  };
  const box: Mutable<ViewStyle> = { maxWidth: 86 * u, paddingHorizontal: 1.6 * u, paddingVertical: 0.4 * u, borderRadius: 1.6 * u };
  if (s.bg === 'solid') {
    box.backgroundColor = s.color;
    text.color = light ? '#000' : '#fff';
  } else if (s.bg === 'soft') {
    box.backgroundColor = 'rgba(0,0,0,0.45)';
  }
  if (s.bg !== 'none') {
    box.paddingHorizontal = 2.6 * u;
    box.paddingVertical = 1 * u;
    text.textShadowColor = 'transparent';
  }
  if (s.effect === 'outline') {
    text.textShadowColor = light ? '#000' : '#fff';
    text.textShadowRadius = 0.8 * u;
    text.textShadowOffset = { width: 0, height: 0 };
  }
  if (s.effect === 'glow' || (s.font === 'neon' && s.effect === 'none')) {
    text.textShadowColor = s.color;
    text.textShadowRadius = 3 * u;
    text.textShadowOffset = { width: 0, height: 0 };
    if (s.font === 'neon') {
      text.color = s.bg === 'solid' ? text.color : '#fff';
    }
  }
  if (s.effect === 'shadow') {
    text.textShadowColor = 'rgba(0,0,0,0.55)';
    text.textShadowRadius = 0.1;
    text.textShadowOffset = { width: 0.6 * u, height: 0.6 * u };
  }
  return { box, text };
}

// ----------------------------------------------------------------------------- formatting (no Intl needed)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const fmtTime = (d: Date) => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
export const fmtDay = (d: Date) => DAYS[d.getDay()];
export const fmtDate = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;
export const fmtShort = (d: Date) => `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;

// ----------------------------------------------------------------------------- stickers
export type Mode = 'edit' | 'view';
/** Lets interactive stickers tell the viewer "hold the story" (typing a reply, dragging the slider). */
export const CreatorBusy = createContext<(busy: boolean) => void>(() => {});

const card = (u: number): ViewStyle => ({
  backgroundColor: '#fff', borderRadius: 3 * u, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 2 * u,
  shadowOffset: { width: 0, height: u * 0.6 }, elevation: 6,
});

function Poll({ s, mode, u }: { s: Extract<CreatorSticker, { kind: 'poll' }>; mode: Mode; u: number }) {
  const [vote, setVote] = useState<number | null>(null);
  const counts = seededVotes(s.id, s.options.length).map((c, i) => c + (vote === i ? 1 : 0));
  const total = counts.reduce((a, b) => a + b, 0);
  return (
    <View style={[card(u), { width: 58 * u, overflow: 'hidden' }]}>
      {!!s.question && (
        <View style={{ backgroundColor: '#1a1a1a', padding: 3 * u }}>
          <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '800', fontSize: 4.4 * u, textTransform: 'uppercase' }}>{s.question}</Text>
        </View>
      )}
      <View style={{ padding: 2.6 * u, gap: 2 * u }}>
        {s.options.map((o, i) => (
          <Pressable
            key={i}
            disabled={mode === 'edit' || vote !== null}
            onPress={() => setVote(i)}
            accessibilityRole="button"
            accessibilityLabel={`Vote ${o}`}
            style={{ borderRadius: 2.6 * u, backgroundColor: '#efeff2', paddingVertical: 3 * u, paddingHorizontal: 3.6 * u, overflow: 'hidden', flexDirection: 'row', justifyContent: 'space-between' }}
          >
            {vote !== null && (
              <View style={[StyleSheet.absoluteFill, { width: `${(counts[i] / total) * 100}%`, opacity: vote === i ? 0.55 : 0.3 }]}>
                <Grad colors={['#c13584', '#e1306c']} angle={90} />
              </View>
            )}
            <Text style={{ fontWeight: '700', fontSize: 4 * u, color: '#262626' }}>{o}</Text>
            {vote !== null && <Text style={{ fontWeight: '700', fontSize: 4 * u, color: '#262626' }}>{Math.round((counts[i] / total) * 100)}%</Text>}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Slider({ s, mode, u }: { s: Extract<CreatorSticker, { kind: 'slider' }>; mode: Mode; u: number }) {
  const [val, setVal] = useState<number | null>(null);
  const busy = useContext(CreatorBusy);
  const w = useRef(1);
  const avg = (seededVotes(s.id, 1)[0] * 5) % 100;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => mode === 'view',
        onMoveShouldSetPanResponder: () => mode === 'view',
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: e => {
          busy(true);
          setVal(Math.min(1, Math.max(0, e.nativeEvent.locationX / w.current)));
        },
        onPanResponderMove: e => setVal(Math.min(1, Math.max(0, e.nativeEvent.locationX / w.current))),
        onPanResponderRelease: () => busy(false),
        onPanResponderTerminate: () => busy(false),
      }),
    [mode, busy],
  );
  const v = val ?? 0.08;
  return (
    <View style={[card(u), { width: 60 * u, padding: 4 * u }]}>
      {!!s.question && <Text style={{ fontWeight: '700', fontSize: 4.8 * u, color: '#262626', textAlign: 'center', marginBottom: 4 * u }}>{s.question}</Text>}
      <View {...pan.panHandlers} onLayout={e => (w.current = e.nativeEvent.layout.width)} style={{ height: 10 * u, justifyContent: 'center', marginHorizontal: 2 * u }}>
        <View pointerEvents="none" style={{ height: 2 * u, borderRadius: u, backgroundColor: '#efefef', overflow: 'hidden' }}>
          <View style={{ width: `${(val ?? 0) * 100}%`, height: '100%' }}><Grad colors={['#fcaf45', '#e1306c', '#833ab4']} angle={90} /></View>
        </View>
        {val !== null && (
          <View pointerEvents="none" style={{ position: 'absolute', left: `${avg}%`, top: 1 * u, width: 4 * u, height: 4 * u, marginLeft: -2 * u, borderRadius: 2 * u, backgroundColor: '#262626', borderWidth: 0.6 * u, borderColor: '#fff' }} />
        )}
        <Text pointerEvents="none" style={{ position: 'absolute', left: `${v * 100}%`, marginLeft: -4.5 * u, fontSize: 8 * u, lineHeight: 10 * u }}>{s.emoji}</Text>
      </View>
    </View>
  );
}

function Questions({ s, mode, u }: { s: Extract<CreatorSticker, { kind: 'questions' }>; mode: Mode; u: number }) {
  const [draft, setDraft] = useState('');
  const [sent, setSent] = useState(false);
  const busy = useContext(CreatorBusy);
  return (
    <View style={[card(u), { width: 62 * u, paddingTop: 7 * u, padding: 4 * u, alignItems: 'center' }]}>
      {!!s.avatar && <Image source={{ uri: s.avatar }} style={{ position: 'absolute', top: -5.5 * u, width: 11 * u, height: 11 * u, borderRadius: 5.5 * u, borderWidth: 0.8 * u, borderColor: '#fff' }} />}
      <Text style={{ fontWeight: '700', fontSize: 5.2 * u, color: '#262626', marginBottom: 3 * u, textAlign: 'center' }}>{s.prompt || 'Ask me a question'}</Text>
      <View style={{ alignSelf: 'stretch', backgroundColor: '#efefef', borderRadius: 2 * u, padding: 3 * u }}>
        {mode === 'view' && !sent ? (
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Type something…"
            placeholderTextColor="#8e8e8e"
            maxLength={120}
            returnKeyType="send"
            onFocus={() => busy(true)}
            onBlur={() => busy(false)}
            onSubmitEditing={() => draft.trim() && setSent(true)}
            style={{ fontSize: 3.8 * u, color: '#262626', textAlign: 'center', padding: 0 }}
          />
        ) : (
          <Text style={{ color: '#8e8e8e', fontSize: 3.8 * u, textAlign: 'center' }}>{sent ? 'Sent ✓' : mode === 'edit' ? 'Viewers respond here' : 'Type something…'}</Text>
        )}
      </View>
    </View>
  );
}

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function Countdown({ s, mode, u }: { s: Extract<CreatorSticker, { kind: 'countdown' }>; mode: Mode; u: number }) {
  const now = useNow();
  const [remind, setRemind] = useState(false);
  const digits = countdownLabel(s.end, now);
  const units = countdownUnits(s.end, now);
  return (
    <View style={[card(u), { width: 64 * u, padding: 4 * u, backgroundColor: s.color, alignItems: 'center' }]}>
      <Text style={{ color: '#fff', fontWeight: '800', fontSize: 4.6 * u, textTransform: 'uppercase', marginBottom: 3 * u }}>{s.name || 'COUNTDOWN'}</Text>
      <View style={{ flexDirection: 'row', gap: 2 * u }}>
        {digits.map((d, i) => (
          <View key={i} style={{ backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 2 * u, paddingVertical: 2 * u, minWidth: 15 * u, alignItems: 'center' }}>
            <Text style={{ color: '#fff', fontSize: 8 * u, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{d}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 2.6 * u, marginTop: u }}>{units[i]}</Text>
          </View>
        ))}
      </View>
      {s.reminders && mode === 'view' && (
        <Pressable onPress={() => setRemind(!remind)} style={{ marginTop: 3 * u, alignSelf: 'stretch', padding: 2.4 * u, borderRadius: 2 * u, backgroundColor: remind ? '#fff' : 'rgba(255,255,255,0.22)', alignItems: 'center' }}>
          <Text style={{ color: remind ? '#262626' : '#fff', fontWeight: '700', fontSize: 3.6 * u }}>{remind ? '🔔 Reminder set' : '🔔 Remind me'}</Text>
        </Pressable>
      )}
    </View>
  );
}

function Burst({ emoji, u, onEnd }: { emoji: string; u: number; onEnd: () => void }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 1000, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(onEnd);
  }, [v, onEnd]);
  return (
    <Animated.Text
      pointerEvents="none"
      style={{
        position: 'absolute', top: 0, fontSize: 9 * u,
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -32 * u] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.4] }) }],
      }}
    >
      {emoji}
    </Animated.Text>
  );
}

function EmojiReaction({ s, mode, u }: { s: Extract<CreatorSticker, { kind: 'emoji' }>; mode: Mode; u: number }) {
  const [bursts, setBursts] = useState<number[]>([]);
  return (
    <Pressable
      disabled={mode === 'edit'}
      onPress={() => setBursts(b => [...b, Date.now()])}
      style={[card(u), { width: 24 * u, height: 24 * u, borderRadius: 12 * u, alignItems: 'center', justifyContent: 'center' }]}
    >
      <Text style={{ fontSize: 15 * u, lineHeight: 18 * u }}>{s.emoji}</Text>
      {bursts.map(b => <Burst key={b} emoji={s.emoji} u={u} onEnd={() => setBursts(l => l.filter(x => x !== b))} />)}
    </Pressable>
  );
}

function OnceButton({ mode, label, done, style, textStyle }: { mode: Mode; label: string; done: string; style: ViewStyle; textStyle: TextStyle }) {
  const [on, setOn] = useState(false);
  return (
    <Pressable disabled={mode === 'edit'} onPress={() => setOn(true)} style={style}>
      <Text style={textStyle}>{on ? done : label}</Text>
    </Pressable>
  );
}

const chip = (u: number, color: string): { box: ViewStyle; text: TextStyle } => ({
  box: { ...card(u), backgroundColor: '#fff', paddingVertical: 1.6 * u, paddingHorizontal: 3 * u, borderRadius: 2 * u },
  text: { color, fontWeight: '800', fontSize: 4.4 * u, letterSpacing: 0.3 },
});

const STRIP_TINTS = [null, 'rgba(120,120,120,0.55)', 'rgba(160,110,40,0.35)'];

export function StickerBody({ s, mode, u, meAvatar }: { s: CreatorSticker; mode: Mode; u: number; meAvatar?: string }) {
  switch (s.kind) {
    case 'text': {
      const st = textStyles(s, u);
      return (
        <Animate kind="pop" enabled={s.animate} u={u}>
          <View style={st.box}><Text style={st.text}>{s.text}</Text></View>
        </Animate>
      );
    }
    case 'poll':
      return <Poll s={s} mode={mode} u={u} />;
    case 'questions':
      return <Questions s={s} mode={mode} u={u} />;
    case 'slider':
      return <Slider s={s} mode={mode} u={u} />;
    case 'countdown':
      return <Countdown s={s} mode={mode} u={u} />;
    case 'add_yours': {
      const av = s.avatar || meAvatar;
      return (
        <View style={[card(u), { width: 62 * u, padding: 4 * u, alignItems: 'center' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 * u, marginBottom: 2 * u }}>
            {!!av && <Image source={{ uri: av }} style={{ width: 7 * u, height: 7 * u, borderRadius: 3.5 * u }} />}
            <Text style={{ color: '#e1306c', fontWeight: '800', fontSize: 3.6 * u }}>Add Yours</Text>
          </View>
          <Text style={{ fontWeight: '700', fontSize: 5.4 * u, color: '#262626', marginBottom: 3 * u, textAlign: 'center' }}>{s.prompt || 'Show your…'}</Text>
          <OnceButton mode={mode} label="⊕ Add yours" done="Added ✓" style={{ alignSelf: 'stretch', backgroundColor: '#efefef', borderRadius: 2 * u, padding: 2.6 * u, alignItems: 'center' }} textStyle={{ fontWeight: '700', fontSize: 3.8 * u, color: '#262626' }} />
        </View>
      );
    }
    case 'location':
    case 'mention':
    case 'hashtag': {
      const c = chip(u, s.kind === 'location' ? '#8a3ab9' : s.kind === 'mention' ? '#f56040' : '#a307ba');
      const label = s.kind === 'location' ? `📍 ${s.name}` : s.kind === 'mention' ? `@${s.username}` : `#${s.tag}`;
      return <View style={c.box}><Text style={c.text}>{label.toUpperCase()}</Text></View>;
    }
    case 'emoji':
      return <EmojiReaction s={s} mode={mode} u={u} />;
    case 'gif': {
      const g = GIFS.find(x => x.id === s.gif) ?? GIFS[0];
      return (
        <View style={{ alignItems: 'center' }}>
          <Animate kind={g.anim} u={u}><Text style={{ fontSize: 17 * u, lineHeight: 21 * u }}>{g.emoji}</Text></Animate>
          <Text style={{ marginTop: -2 * u, fontSize: 6 * u, fontWeight: '900', fontStyle: 'italic', color: '#fff', textShadowColor: '#e1306c', textShadowRadius: 0.8 * u, textShadowOffset: { width: 0, height: 0 } }}>{g.text}</Text>
        </View>
      );
    }
    case 'music':
      return <MusicSticker s={s} u={u} />;
    case 'photo':
      return <Image source={{ uri: s.src }} style={{ width: 42 * u, aspectRatio: 3 / 4, borderRadius: 3 * u }} />;
    case 'cutout':
      return <Image source={{ uri: s.src }} style={{ width: 44 * u, aspectRatio: 3 / 4, borderTopLeftRadius: 20 * u, borderTopRightRadius: 20 * u, borderBottomLeftRadius: 14 * u, borderBottomRightRadius: 14 * u, borderWidth: 1.4 * u, borderColor: '#fff' }} />;
    case 'frame':
      return (
        <View style={[card(u), { borderRadius: 0, backgroundColor: '#fdfdfb', padding: 3 * u, paddingBottom: u, transform: [{ rotate: '-3deg' }] }]}>
          <Image source={{ uri: s.src }} style={{ width: 44 * u, height: 44 * u }} />
          <Text style={{ textAlign: 'center', fontSize: 5 * u, color: '#333', paddingVertical: 1.6 * u, ...FONT_STYLE.signature }}>{s.caption || fmtShort(new Date())}</Text>
        </View>
      );
    case 'photostrip':
      return (
        <View style={{ backgroundColor: '#111', padding: 2 * u, gap: 1.6 * u }}>
          {STRIP_TINTS.map((tint, i) => (
            <View key={i}>
              <Image source={{ uri: s.src }} style={{ width: 30 * u, height: 22.5 * u }} />
              {tint && <View style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} />}
            </View>
          ))}
        </View>
      );
    case 'avatar':
      return (
        <View>
          <Image source={{ uri: s.url }} style={{ width: 30 * u, height: 30 * u, borderRadius: 15 * u, borderWidth: 1.4 * u, borderColor: '#fff' }} />
          <View style={{ position: 'absolute', right: -2 * u, bottom: 0 }}><Animate kind="wiggle" u={u}><Text style={{ fontSize: 10 * u }}>👋</Text></Animate></View>
        </View>
      );
    case 'highlight':
      return (
        <View style={[card(u), { flexDirection: 'row', alignItems: 'center', gap: 3 * u, paddingVertical: 2.4 * u, paddingLeft: 2.4 * u, paddingRight: 5 * u, borderRadius: 10 * u }]}>
          <Swatch colors={artColors(s.cover)} size={12 * u} round style={{ borderWidth: 0.6 * u, borderColor: '#dbdbdb' }} />
          <View>
            <Text style={{ fontSize: 2.6 * u, color: '#8e8e8e', fontWeight: '700', letterSpacing: 0.6 }}>HIGHLIGHT</Text>
            <Text style={{ fontSize: 4.6 * u, fontWeight: '700', color: '#262626' }}>{s.name}</Text>
          </View>
        </View>
      );
    case 'donation':
      return (
        <View style={[card(u), { width: 60 * u, padding: 4 * u, alignItems: 'center' }]}>
          <Text style={{ fontWeight: '800', fontSize: 4.6 * u, color: '#262626', marginBottom: 3 * u, textAlign: 'center' }}>♡ {s.org}</Text>
          <OnceButton mode={mode} label="Donate" done="Thanks for supporting! (demo)" style={{ alignSelf: 'stretch', padding: 2.6 * u, borderRadius: 2 * u, backgroundColor: '#3897f0', alignItems: 'center' }} textStyle={{ color: '#fff', fontWeight: '700', fontSize: 3.8 * u }} />
        </View>
      );
    case 'time': {
      const d = new Date(s.ts);
      return s.style === 'date' ? (
        <View style={[card(u), { paddingVertical: 3 * u, paddingHorizontal: 6 * u, alignItems: 'center' }]}>
          <Text style={{ fontSize: 3.6 * u, color: '#ed4956', fontWeight: '700', letterSpacing: 0.6 }}>{fmtDay(d).toUpperCase()}</Text>
          <Text style={{ fontSize: 7 * u, fontWeight: '800', color: '#262626' }}>{fmtDate(d)}</Text>
        </View>
      ) : (
        <Text style={{ fontSize: 12 * u, fontWeight: '800', color: '#fff', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 2 * u, textShadowOffset: { width: 0, height: 0.6 * u } }}>{fmtTime(d)}</Text>
      );
    }
  }
}

function MusicSticker({ s, u }: { s: Extract<CreatorSticker, { kind: 'music' }>; u: number }) {
  const [c1, c2] = artColors(s.art);
  const spin = useLoop(3000, s.style === 'vinyl');
  if (s.style === 'compact') {
    return (
      <View style={[card(u), { flexDirection: 'row', alignItems: 'center', gap: 2 * u, paddingVertical: 1.6 * u, paddingLeft: 1.6 * u, paddingRight: 3.4 * u, borderRadius: 6 * u }]}>
        <Swatch colors={[c1, c2]} size={7 * u} round />
        <Text style={{ fontSize: 3.6 * u, color: '#262626' }}><Text style={{ fontWeight: '800' }}>{s.title}</Text> · {s.artist}</Text>
      </View>
    );
  }
  if (s.style === 'vinyl' || s.style === 'wave') {
    return (
      <View style={{ backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 3 * u, paddingVertical: 4 * u, paddingHorizontal: 5 * u, alignItems: 'center', gap: 0.6 * u }}>
        {s.style === 'vinyl' ? (
          <Animated.View style={{ marginBottom: 2 * u, transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
            <Svg width={26 * u} height={26 * u} viewBox="0 0 100 100">
              <Defs>
                <RadialGradient id="vin" cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse">
                  <Stop offset="0.18" stopColor="#111" />
                  <Stop offset="0.19" stopColor={c1} />
                  <Stop offset="0.46" stopColor={c2} />
                  <Stop offset="0.47" stopColor="#111" />
                </RadialGradient>
              </Defs>
              <Circle cx="50" cy="50" r="49" fill="url(#vin)" stroke="#111" strokeWidth="2" />
              <Circle cx="50" cy="50" r="2.5" fill="#000" />
            </Svg>
          </Animated.View>
        ) : (
          <WaveBars u={u} />
        )}
        <Text style={{ color: '#fff', fontWeight: '800', fontSize: 3.6 * u }}>{s.title}</Text>
        <Text style={{ color: '#fff', fontSize: 3.4 * u }}>{s.artist}</Text>
      </View>
    );
  }
  return (
    <View style={[card(u), { flexDirection: 'row', alignItems: 'center', gap: 3 * u, padding: 2.6 * u, paddingRight: 4 * u, maxWidth: 72 * u }]}>
      <Swatch colors={[c1, c2]} size={12 * u} />
      <View style={{ flexShrink: 1 }}>
        <Text numberOfLines={1} style={{ fontWeight: '800', fontSize: 3.6 * u, color: '#262626' }}>{s.title}</Text>
        <Text numberOfLines={1} style={{ fontSize: 3.6 * u, color: '#262626' }}>{s.artist}</Text>
      </View>
    </View>
  );
}

function WaveBars({ u }: { u: number }) {
  const v = useLoop(800, true, true);
  return (
    <View style={{ flexDirection: 'row', gap: 0.8 * u, alignItems: 'center', height: 9 * u, marginBottom: 2 * u }}>
      {Array.from({ length: 14 }, (_, i) => (
        <Animated.View
          key={i}
          style={{
            width: 1.2 * u, height: 9 * u, borderRadius: u, backgroundColor: '#fff',
            transform: [{ scaleY: v.interpolate({ inputRange: [0, 1], outputRange: i % 2 ? [0.3, 1] : [1, 0.3] }) }],
          }}
        />
      ))}
    </View>
  );
}

// ----------------------------------------------------------------------------- placement
/**
 * Puts children centred on (x, y) of a W×H story without measuring: a big box-none square centred on the point.
 * Touches still reach the content, which sits inside the story bounds.
 */
export function Placed({ x, y, W, H, rot, scale, children, hidden }: { x: number; y: number; W: number; H: number; rot: number; scale: number; children: ReactNode; hidden?: boolean }) {
  const S = W * 2;
  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: x * W - S / 2, top: y * H - S / 2, width: S, height: S, alignItems: 'center', justifyContent: 'center', opacity: hidden ? 0 : 1 }}
    >
      <View style={{ transform: [{ rotate: `${rot}deg` }, { scale }] }}>{children}</View>
    </View>
  );
}

/** Read-only / interactive layer for the viewer. */
export function CreatorLayer({ doc, W, H, meAvatar, onBusy }: { doc: CreatorDoc; W: number; H: number; meAvatar?: string; onBusy?: (b: boolean) => void }) {
  const u = W / 100;
  return (
    <CreatorBusy.Provider value={onBusy ?? (() => {})}>
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <DrawingLayer strokes={doc.drawings ?? []} />
        {(doc.stickers ?? []).map(s => (
          <Placed key={s.id} x={s.x} y={s.y} W={W} H={H} rot={s.rot} scale={s.scale}>
            <StickerBody s={s} mode="view" u={u} meAvatar={meAvatar} />
          </Placed>
        ))}
        {!!doc.caption && (
          <Text pointerEvents="none" style={{ position: 'absolute', left: '4%', right: '4%', bottom: '12%', color: '#fff', fontSize: 3.6 * u, textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } }}>
            {doc.caption}
          </Text>
        )}
        {doc.ai_label && (
          <View pointerEvents="none" style={{ position: 'absolute', left: '3.5%', top: '15%', backgroundColor: 'rgba(0,0,0,0.35)', paddingHorizontal: 2 * u, paddingVertical: 0.8 * u, borderRadius: 1.6 * u }}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 3 * u }}>AI info</Text>
          </View>
        )}
      </View>
    </CreatorBusy.Provider>
  );
}

export const hasCreatorLayer = (doc?: CreatorDoc) => !!doc && !!(doc.stickers?.length || doc.drawings?.length || doc.caption || doc.ai_label);

/** Effects preview tint (the server bakes the real colour treatment into the posted image). */
export const EFFECT_TINT: Record<string, string> = {
  golden: 'rgba(255,170,40,0.22)', noir: 'rgba(0,0,0,0.35)', film: 'rgba(120,110,60,0.22)', dreamy: 'rgba(255,190,230,0.25)',
  vivid: 'rgba(255,40,120,0.12)', cool: 'rgba(40,110,255,0.2)', retro: 'rgba(180,100,20,0.3)', fade: 'rgba(255,255,255,0.22)', neon: 'rgba(160,40,255,0.22)',
};

/** Boomerang preview: the photo bounces back and forth. */
export function Boomerang({ children, on }: { children: ReactNode; on: boolean }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) {
      return;
    }
    const l = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 450, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 450, useNativeDriver: true }),
    ]));
    l.start();
    return () => l.stop();
  }, [v, on]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, on && { transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '0.6deg'] }) }] }]}>
      {children}
    </Animated.View>
  );
}

