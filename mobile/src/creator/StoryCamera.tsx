/* eslint-disable react-native/no-inline-styles -- sticker sizes scale with the story card (u = 1% of its width) */
// Story camera (React Native): the left tool rail (Create, Boomerang, Layout, Effects, Hands-free), gallery,
// drafts, flash, flip, camera settings and the POST / STORY / INSTANTS / REEL switcher. The demo has no camera
// library (and simulators have no camera), so the shutter takes the photo from the system picker instead.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NativeIGPhotoPicker from '../../specs/NativeIGPhotoPicker';
import type { ComposeDraft, ComposeSource } from '../components/StoryComposer';
import { ChevronIcon, CloseIcon } from '../components/Icons';
import { artColors, EFFECTS, GRADIENTS, LAYOUT_ORDER, LAYOUTS } from './creatorData';
import { FadeIn, SearchBox, Sheet, Toggle, type Person } from './panels';
import { EFFECT_TINT, fmtTime, Grad, Swatch } from './render';
import { creatorSettings, useCreatorSettings, type CreatorSettings } from './settings';

type Mode = 'normal' | 'create' | 'boomerang' | 'layout' | 'handsfree';

async function pickPhoto(): Promise<string | null> {
  try {
    const p = await NativeIGPhotoPicker.pickImage();
    return p?.uri ?? null;
  } catch {
    return null;
  }
}

export function StoryCamera({ drafts, people, onClose, onCompose, onOpenDraft, children }: {
  children?: React.ReactNode;
  drafts: ComposeDraft[];
  people: Person[];
  onClose: () => void;
  onCompose: (s: ComposeSource) => void;
  onOpenDraft: (d: ComposeDraft) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const settings = useCreatorSettings();
  // Slides in from the left like the in-app camera (swipe right from the feed), and back out on close.
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(slide, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [slide]);
  const dismiss = useCallback(() => {
    Animated.timing(slide, { toValue: 0, duration: 240, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }) => finished && onClose());
  }, [slide, onClose]);
  const [mode, setMode] = useState<Mode>('normal');
  const [railOpen, setRailOpen] = useState(false);
  const [front, setFront] = useState(settings.defaultFront);
  const [flashOn, setFlashOn] = useState(false);
  const [effect, setEffect] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>(['golden', 'noir']);
  const [bg, setBg] = useState(0);
  const [layout, setLayout] = useState('2x2');
  const [cells, setCells] = useState<(string | null)[]>([]);
  const [gridPicker, setGridPicker] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [sheet, setSheet] = useState<null | 'effects' | 'settings' | 'drafts'>(null);
  const [tab, setTab] = useState('STORY');
  const [toast, setToast] = useState<string | null>(null);
  const busy = useRef(false);
  const flash = useRef(new Animated.Value(0)).current;

  const cardH = Math.min((width * 16) / 9, height - insets.top - insets.bottom - 96);
  const cardW = (cardH * 9) / 16;
  const layoutCells = LAYOUTS[layout];
  const say = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 1800);
  };

  useEffect(() => {
    if (countdown === null) {
      return;
    }
    if (countdown === 0) {
      setCountdown(null);
      capture();
      return;
    }
    const t = setTimeout(() => setCountdown(countdown - 1), 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown]);

  const blink = () => {
    flash.setValue(flashOn ? 1 : 0.6);
    Animated.timing(flash, { toValue: 0, duration: 350, useNativeDriver: true }).start();
  };

  const fillCell = async (i?: number) => {
    const uri = await pickPhoto();
    if (!uri) {
      return;
    }
    setCells(c => {
      const n = layoutCells.map((_, j) => c[j] ?? null);
      const at = i ?? n.findIndex(x => !x);
      if (at >= 0) {
        n[at] = uri;
      }
      return n;
    });
  };

  const capture = async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    try {
      blink();
      if (mode === 'layout') {
        await fillCell();
        return;
      }
      const uri = await pickPhoto();
      if (uri) {
        onCompose({ kind: 'photo', uri, boomerang: mode === 'boomerang', effect: effect ?? undefined });
      }
    } finally {
      busy.current = false;
    }
  };

  const shutter = () => {
    if (mode === 'create') {
      return onCompose({ kind: 'create', background: GRADIENTS[bg] });
    }
    if (mode === 'handsfree') {
      return setCountdown(3);
    }
    capture();
  };

  const pickEffect = (id: string) => {
    setEffect(effect === id ? null : id);
    setRecent(r => [id, ...r.filter(x => x !== id)].slice(0, 4));
  };

  const rail: { id: Mode | 'effects'; label: string; icon: string; badge?: string }[] = [
    { id: 'create', label: 'Create', icon: 'Aa' },
    { id: 'boomerang', label: 'Boomerang', icon: '∞' },
    { id: 'layout', label: 'Layout', icon: '◫' },
    { id: 'effects', label: 'Effects', icon: '✦', badge: 'NEW' },
    { id: 'handsfree', label: 'Hands-free', icon: '◉' },
  ];
  const modeInfo = rail.find(r => r.id === mode);
  const right = settings.toolsSide === 'right';
  const filled = cells.filter(Boolean).length;

  return (
    <Modal visible transparent animationType="none" onRequestClose={dismiss} statusBarTranslucent>
      <Animated.View style={[st.root, { paddingTop: insets.top, transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }) }] }]}>
        <View style={[st.card, { width: cardW, height: cardH }]}>
          {/* ---- viewfinder */}
          {mode === 'create' ? (
            <FadeIn style={StyleSheet.absoluteFill}>
              <Pressable style={StyleSheet.absoluteFill} onPress={shutter} accessibilityLabel="Tap to type">
                <Grad colors={GRADIENTS[bg]} />
                <Text style={st.tapType}>Tap to type</Text>
              </Pressable>
            </FadeIn>
          ) : mode === 'layout' ? (
            <View style={StyleSheet.absoluteFill}>
              {layoutCells.map(([x, y, w, h], i) => (
                <Pressable
                  key={i}
                  onPress={() => fillCell(i)}
                  accessibilityLabel={`Layout cell ${i + 1}`}
                  style={[st.cell, { left: x * cardW, top: y * cardH, width: w * cardW, height: h * cardH }, cells.findIndex(c => !c) === i && st.cellNext]}
                >
                  {cells[i] ? <Image source={{ uri: cells[i]! }} style={StyleSheet.absoluteFill} /> : <Text style={st.cellPlus}>+</Text>}
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={[StyleSheet.absoluteFill, st.finder]}>
              <Text style={{ fontSize: 34 }}>📷</Text>
              <Text style={st.finderTitle}>{front ? 'Front camera' : 'Back camera'}</Text>
              <Text style={st.finderSub}>Live camera preview isn't part of this demo.{'\n'}Tap the shutter to choose a photo.</Text>
              {mode === 'boomerang' && <Text style={st.modeNote}>∞ Boomerang: your photo will bounce back and forth</Text>}
            </View>
          )}
          {effect && mode !== 'create' && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: EFFECT_TINT[effect] }]} />}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: flash }]} />
          {countdown !== null && countdown > 0 && <Text style={st.countdown}>{countdown}</Text>}

          {/* ---- top bar */}
          <View style={st.top} pointerEvents="box-none">
            <Pressable onPress={dismiss} hitSlop={10} accessibilityLabel="Close camera"><CloseIcon size={28} /></Pressable>
            <View style={{ flexDirection: 'row', gap: 18 }}>
              {mode !== 'create' && (
                <Pressable onPress={() => setFlashOn(!flashOn)} hitSlop={8} accessibilityLabel={flashOn ? 'Flash on' : 'Flash off'}>
                  <Text style={[st.topIcon, !flashOn && { opacity: 0.6 }]}>{flashOn ? '⚡' : '⚡︎'}</Text>
                  {!flashOn && <View style={st.noFlash} />}
                </Pressable>
              )}
              <Pressable onPress={() => setSheet('settings')} hitSlop={8} accessibilityLabel="Camera settings"><Text style={st.topIcon}>⚙</Text></Pressable>
            </View>
          </View>

          {/* ---- tool rail */}
          <View style={[st.rail, right ? { right: 10, alignItems: 'flex-end' } : { left: 10 }]} pointerEvents="box-none">
            {mode !== 'normal' && modeInfo ? (
              <>
                <RailBtn icon={modeInfo.icon} label={`Exit ${modeInfo.label}`} active right={right} onPress={() => { setMode('normal'); setCells([]); setGridPicker(false); }} />
                {mode === 'layout' && <RailBtn icon="⊞" label="Change grid" right={right} onPress={() => setGridPicker(!gridPicker)} />}
                {mode === 'create' && <RailBtn icon="◐" label="Background" right={right} onPress={() => setBg((bg + 1) % GRADIENTS.length)} />}
              </>
            ) : (
              <>
                {(railOpen ? rail : rail.slice(0, 4)).map(r => (
                  <RailBtn
                    key={r.id}
                    icon={r.icon}
                    label={railOpen ? r.label : undefined}
                    badge={railOpen ? r.badge : undefined}
                    right={right}
                    onPress={() => (r.id === 'effects' ? setSheet('effects') : setMode(r.id as Mode))}
                  />
                ))}
                <RailBtn icon={<ChevronIcon size={20} up={railOpen} />} a11y={railOpen ? 'Show fewer tools' : 'Show more tools'} label={railOpen ? 'Close' : undefined} right={right} onPress={() => setRailOpen(!railOpen)} />
              </>
            )}
          </View>
          {gridPicker && (
            <View style={[st.gridPicker, right ? { right: 60 } : { left: 60 }]}>
              {LAYOUT_ORDER.map(id => (
                <Pressable key={id} onPress={() => { setLayout(id); setCells([]); setGridPicker(false); }} style={[st.gridOpt, layout === id && st.gridOptSel]} accessibilityLabel={`Grid ${id}`}>
                  {LAYOUTS[id].map(([x, y, w, h], i) => (
                    <View key={i} style={{ position: 'absolute', left: x * 24 + 2, top: y * 40 + 2, width: w * 24 - 2, height: h * 40 - 2, borderRadius: 2, backgroundColor: layout === id ? '#fff' : 'rgba(255,255,255,0.55)' }} />
                  ))}
                </Pressable>
              ))}
            </View>
          )}

          {/* ---- shutter row */}
          <View style={st.shutterRow} pointerEvents="box-none">
            {mode === 'layout' && filled > 0 && (
              <Pressable style={st.sideBtn} accessibilityLabel="Remove last photo" onPress={() => setCells(c => {
                const n = [...c];
                const last = n.map((x, i) => (x ? i : -1)).filter(i => i >= 0).pop();
                if (last !== undefined) {
                  n[last] = null;
                }
                return n;
              })}>
                <Text style={{ color: '#fff', fontSize: 18 }}>⌫</Text>
              </Pressable>
            )}
            {mode !== 'create' && !effect && recent.slice(0, 2).map(id => {
              const e = EFFECTS.find(x => x.id === id)!;
              return <Pressable key={id} onPress={() => pickEffect(id)} accessibilityLabel={e.name}><Swatch colors={artColors(e.swatch)} size={44} round style={st.bubble} /></Pressable>;
            })}
            <Pressable onPress={shutter} accessibilityLabel="Capture" style={[st.shutter, mode === 'create' && st.shutterCreate]}>
              {mode === 'create' ? <Text style={{ fontSize: 26, fontWeight: '800', color: '#000' }}>Aa</Text>
                : mode === 'boomerang' ? <Text style={{ fontSize: 30, color: '#fff' }}>∞</Text>
                  : effect ? <Swatch colors={artColors(EFFECTS.find(x => x.id === effect)!.swatch)} size={62} round /> : null}
            </Pressable>
            {effect && mode !== 'create' && (
              <Pressable onPress={() => setEffect(null)} style={st.sideBtn} accessibilityLabel="Remove effect"><Text style={{ color: '#fff', fontSize: 16 }}>✕</Text></Pressable>
            )}
            {mode === 'layout' && filled > 0 && (
              <Pressable style={[st.sideBtn, { backgroundColor: '#fff' }]} accessibilityLabel="Done"
                onPress={() => onCompose({ kind: 'layout', layout, cells: layoutCells.map((_, i) => cells[i] ?? null), effect: effect ?? undefined })}>
                <Text style={{ color: '#000', fontSize: 18, fontWeight: '800' }}>✓</Text>
              </Pressable>
            )}
          </View>
          {effect && mode !== 'create' && <Text style={st.effectName}>{EFFECTS.find(x => x.id === effect)?.name}</Text>}
          {toast && <View style={st.toast}><Text style={{ color: '#fff', fontWeight: '600' }}>{toast}</Text></View>}
        </View>

        {/* ---- bottom: gallery / tabs / flip */}
        <View style={[st.bottom, { paddingBottom: insets.bottom + 6 }]}>
          <Pressable onPress={() => (drafts.length ? setSheet('drafts') : capture())} onLongPress={() => setSheet('drafts')} style={st.gallery} accessibilityLabel="Gallery">
            <Grad colors={['#555', '#222']} radius={8} />
            <Text style={{ color: '#fff', fontSize: 16 }}>🖼</Text>
            {drafts.length > 0 && <View style={st.draftBadge}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{drafts.length}</Text></View>}
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            {['POST', 'STORY', 'INSTANTS', 'REEL'].map(t => (
              <Pressable key={t} onPress={() => (t === 'STORY' ? setTab(t) : say(`${t[0] + t.slice(1).toLowerCase()} isn't part of this demo`))}>
                <Text style={[st.tab, tab === t && { color: '#fff' }]}>{t}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => setFront(!front)} style={st.flip} accessibilityLabel="Flip camera"><Text style={{ color: '#fff', fontSize: 20 }}>⟲</Text></Pressable>
        </View>

        {sheet === 'effects' && <EffectsSheet current={effect} onPick={id => { pickEffect(id); setSheet(null); }} onClose={() => setSheet(null)} />}
        {sheet === 'drafts' && (
          <Sheet onClose={() => setSheet(null)}>
            <Text style={st.sheetTitle}>Drafts</Text>
            <ScrollView>
              <Pressable style={st.row} onPress={() => { setSheet(null); capture(); }}>
                <View style={st.rowIcon}><Text style={{ fontSize: 18 }}>🖼</Text></View>
                <Text style={st.rowB}>Choose from Photos</Text>
              </Pressable>
              {drafts.map(d => (
                <Pressable key={d.savedAt} style={st.row} onPress={() => onOpenDraft(d)}>
                  <View style={st.rowIcon}><Text style={{ fontSize: 18 }}>📝</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={st.rowB}>{d.stickers.length} stickers · {d.drawings.length} drawings</Text>
                    <Text style={st.rowSmall}>Saved {fmtTime(new Date(d.savedAt))}</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </Sheet>
        )}
        {sheet === 'settings' && <CameraSettings people={people} onClose={() => setSheet(null)} />}
        {children}
      </Animated.View>
    </Modal>
  );
}

function RailBtn({ icon, a11y, label, badge, active, right, onPress }: { icon: React.ReactNode; a11y?: string; label?: string; badge?: string; active?: boolean; right?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[st.railBtn, right && { flexDirection: 'row-reverse' }]} accessibilityLabel={a11y ?? label ?? (typeof icon === 'string' ? icon : undefined)}>
      <View style={[st.railIcon, active && { backgroundColor: '#fff' }]}>{typeof icon === 'string' ? <Text style={[st.railIconTxt, active && { color: '#000' }]}>{icon}</Text> : icon}</View>
      {!!label && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          {!!badge && <Text style={st.badge}>{badge}</Text>}
          <Text style={st.railLabel}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const EFFECT_TABS = [['foryou', 'For You'], ['spotlight', 'Spotlight'], ['personalized', 'Personalized'], ['film', 'Film effects']] as const;

function EffectsSheet({ current, onPick, onClose }: { current: string | null; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<string>('foryou');
  const [saved, setSaved] = useState<string[]>([]);
  const list = EFFECTS.filter(e => (q ? (e.name + e.creator).toLowerCase().includes(q.toLowerCase()) : tab === 'saved' ? saved.includes(e.id) : e.tabs.includes(tab as never)));
  return (
    <Sheet onClose={onClose} tall>
      <View style={{ paddingHorizontal: 14, paddingBottom: 10 }}><SearchBox value={q} onChange={setQ} placeholder="Search effects" /></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 14, paddingBottom: 10 }}>
        <Pressable onPress={() => setTab('saved')} style={[st.chip, tab === 'saved' && st.chipSel]} accessibilityLabel="Saved effects"><Text style={[st.chipTxt, tab === 'saved' && { color: '#000' }]}>🔖</Text></Pressable>
        {EFFECT_TABS.map(([id, label]) => (
          <Pressable key={id} onPress={() => setTab(id)} style={[st.chip, tab === id && st.chipSel]}><Text style={[st.chipTxt, tab === id && { color: '#000' }]}>{label}</Text></Pressable>
        ))}
      </ScrollView>
      <ScrollView contentContainerStyle={st.effectGrid} keyboardShouldPersistTaps="handled">
        {list.map(e => (
          <Pressable key={e.id} style={st.effectTile} onPress={() => onPick(e.id)} accessibilityLabel={e.name}>
            <View style={[st.effectArt, current === e.id && { borderColor: '#fff' }]}>
              <Grad colors={artColors(e.swatch)} radius={10} />
              <Pressable hitSlop={6} style={st.effectSave} onPress={() => setSaved(v => (v.includes(e.id) ? v.filter(x => x !== e.id) : [...v, e.id]))} accessibilityLabel="Save effect">
                <Text style={{ fontSize: 13, opacity: saved.includes(e.id) ? 1 : 0.55 }}>🔖</Text>
              </Pressable>
            </View>
            <Text style={st.rowB} numberOfLines={1}>{e.name}</Text>
            <Text style={st.rowSmall} numberOfLines={1}>{e.creator}</Text>
          </Pressable>
        ))}
        {!list.length && <Text style={{ color: '#a8a8a8', marginTop: 30 }}>{tab === 'saved' ? 'Effects you save will show up here' : 'No effects found'}</Text>}
      </ScrollView>
    </Sheet>
  );
}

const Radio = ({ on, square }: { on: boolean; square?: boolean }) => <View style={[st.radio, square && { borderRadius: 5 }, on && st.radioOn]} />;

function CameraSettings({ people, onClose }: { people: Person[]; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const s = useCreatorSettings();
  const set = (p: Partial<CreatorSettings>) => creatorSettings.set(p);
  const [page, setPage] = useState<'root' | 'story' | 'reels' | 'live' | 'hide' | 'cf' | 'comments'>('root');
  const [q, setQ] = useState('');
  const back = page === 'hide' || page === 'cf' || page === 'comments' ? 'story' : 'root';
  const title = { root: 'Camera settings', story: 'Story', reels: 'Reels', live: 'Live', hide: 'Hide story from', cf: 'Close friends', comments: 'Allow comments' }[page];
  const toggleIn = (key: 'hideFrom' | 'closeFriends', u: string) =>
    set({ [key]: s[key].includes(u) ? s[key].filter(x => x !== u) : [...s[key], u] } as Partial<CreatorSettings>);
  const link = ({ icon, b, small, em, to }: { icon?: string; b: string; small?: string; em?: string; to: typeof page }) => (
    <Pressable key={b} style={st.setRow} onPress={() => setPage(to)}>
      {!!icon && <Text style={st.setIcon}>{icon}</Text>}
      <View style={{ flex: 1 }}><Text style={st.setB}>{b}</Text>{!!small && <Text style={st.rowSmall}>{small}</Text>}</View>
      <Text style={st.rowSmall}>{em ? `${em} ` : ''}›</Text>
    </Pressable>
  );
  const tog = ({ label, v, k }: { label: string; v: boolean; k: keyof CreatorSettings }) => (
    <View key={label} style={st.setRow}><Text style={[st.setB, { flex: 1 }]}>{label}</Text><Toggle on={v} onChange={x => set({ [k]: x } as Partial<CreatorSettings>)} /></View>
  );
  const opt = ({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) => (
    <Pressable key={label} style={st.setRow} onPress={onPress}><Text style={[st.setB, { flex: 1 }]}>{label}</Text><Radio on={on} /></Pressable>
  );
  const h = (t: string) => <Text key={t} style={st.setH}>{t}</Text>;
  return (
    <View style={[StyleSheet.absoluteFill, st.settings, { paddingTop: insets.top }]}>
      <View style={st.setHead}>
        {page === 'root' ? <View style={{ width: 30 }} /> : <Pressable hitSlop={10} onPress={() => setPage(back)} accessibilityLabel="Back"><Text style={{ color: '#fff', fontSize: 30 }}>‹</Text></Pressable>}
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>{title}</Text>
        {page === 'root' ? <Pressable hitSlop={10} onPress={onClose} accessibilityLabel="Done"><Text style={{ color: '#0095f6', fontSize: 22, fontWeight: '800' }}>✓</Text></Pressable> : <View style={{ width: 30 }} />}
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 20 }} keyboardShouldPersistTaps="handled">
        {page === 'root' && (
          <>
            {link({ icon: '⊕', b: 'Story', to: 'story' })}
            {link({ icon: '▶', b: 'Reels', to: 'reels' })}
            {link({ icon: '((•))', b: 'Live', to: 'live' })}
            {h('Controls')}
            {tog({ label: 'Default to front camera', v: s.defaultFront, k: 'defaultFront' })}
            <View style={st.setRow}><View><Text style={st.setB}>Camera tools</Text><Text style={st.rowSmall}>Choose which side of the screen you want your camera toolbar to be on.</Text></View></View>
            {opt({ label: 'Left side', on: s.toolsSide === 'left', onPress: () => set({ toolsSide: 'left' }) })}
            {opt({ label: 'Right side', on: s.toolsSide === 'right', onPress: () => set({ toolsSide: 'right' }) })}
            {h('Camera roll')}
            {tog({ label: 'Allow access', v: s.cameraRoll, k: 'cameraRoll' })}
            <Text style={[st.rowSmall, { paddingHorizontal: 16 }]}>Allow Instagram to suggest stories and posts from photos and videos on your device camera roll. (Demo setting — nothing is read.)</Text>
          </>
        )}
        {page === 'story' && (
          <>
            {h('Viewing')}
            {link({ b: 'Hide story from', small: 'Hide your story and live videos from specific people.', em: `${s.hideFrom.length} people`, to: 'hide' })}
            {link({ b: 'Close friends', small: 'Share your story only with specific people.', em: `${s.closeFriends.length} ${s.closeFriends.length === 1 ? 'person' : 'people'}`, to: 'cf' })}
            {h('Replying')}
            <View style={st.setRow}><View><Text style={st.setB}>Allow message replies</Text><Text style={st.rowSmall}>Choose who can reply to your story.</Text></View></View>
            {([['everyone', 'Your followers'], ['following', 'Followers you follow back'], ['off', 'Off']] as const).map(([v, l]) => (
              opt({ label: l, on: s.replies === v, onPress: () => set({ replies: v }) })
            ))}
            {h('Commenting')}
            {link({ b: 'Allow comments', small: 'Choose who can leave comments on your story.', to: 'comments' })}
            {h('Saving')}
            {tog({ label: 'Save story to camera roll', v: s.saveToRoll, k: 'saveToRoll' })}
            {tog({ label: 'Save story to archive', v: s.saveToArchive, k: 'saveToArchive' })}
            {h('Sharing')}
            {tog({ label: 'Allow sharing to messages', v: s.allowMessageShares, k: 'allowMessageShares' })}
            {tog({ label: 'Share your story to other apps', v: s.shareToOtherApps, k: 'shareToOtherApps' })}
          </>
        )}
        {(page === 'hide' || page === 'cf') && (
          <>
            <View style={{ padding: 14 }}><SearchBox value={q} onChange={setQ} /></View>
            {people.filter(p => !q || (p.username + p.full_name).toLowerCase().includes(q.toLowerCase())).map(p => (
              <Pressable key={p.username} style={st.row} onPress={() => toggleIn(page === 'hide' ? 'hideFrom' : 'closeFriends', p.username)}>
                {p.avatar ? <Image source={{ uri: p.avatar }} style={st.avatar} /> : <View style={[st.avatar, { backgroundColor: '#333' }]} />}
                <View style={{ flex: 1 }}><Text style={st.rowB}>{p.full_name || p.username}</Text><Text style={st.rowSmall}>{p.username}</Text></View>
                <Radio square on={(page === 'hide' ? s.hideFrom : s.closeFriends).includes(p.username)} />
              </Pressable>
            ))}
          </>
        )}
        {page === 'comments' && ([['everyone', 'Everyone'], ['following', 'People you follow'], ['off', 'Off']] as const).map(([v, l]) => (
          opt({ label: l, on: s.comments === v, onPress: () => set({ comments: v }) })
        ))}
        {page === 'reels' && (
          <>
            {h('Default duration')}
            {([15, 30, 60] as const).map(d => opt({ label: `${d} seconds`, on: s.reelsDefaultDuration === d, onPress: () => set({ reelsDefaultDuration: d }) }))}
          </>
        )}
        {page === 'live' && tog({ label: 'Allow requests to join your live', v: s.liveRequests, k: 'liveRequests' })}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000', alignItems: 'center' },
  card: { borderRadius: 14, overflow: 'hidden', backgroundColor: '#1c1c1e' },
  finder: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 30, backgroundColor: '#161618' },
  finderTitle: { color: '#fff', fontWeight: '700', fontSize: 16 },
  finderSub: { color: 'rgba(255,255,255,0.65)', textAlign: 'center', fontSize: 13, lineHeight: 18 },
  modeNote: { color: '#fff', fontWeight: '600', fontSize: 13, marginTop: 10 },
  tapType: { position: 'absolute', top: '45%', alignSelf: 'center', color: 'rgba(255,255,255,0.9)', fontSize: 28, fontWeight: '700' },
  cell: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(0,0,0,0.6)', backgroundColor: '#2a2a2c', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  cellNext: { borderColor: '#fff', borderWidth: 2 },
  cellPlus: { color: 'rgba(255,255,255,0.6)', fontSize: 28 },
  countdown: { position: 'absolute', alignSelf: 'center', top: '38%', color: '#fff', fontSize: 110, fontWeight: '800' },
  top: { position: 'absolute', top: 12, left: 14, right: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  topIcon: { color: '#fff', fontSize: 22 },
  noFlash: { position: 'absolute', left: -2, right: -2, top: 12, height: 2, backgroundColor: '#fff', transform: [{ rotate: '-45deg' }] },
  rail: { position: 'absolute', top: 64, gap: 12 },
  railBtn: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  railIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  railIconTxt: { color: '#fff', fontWeight: '800', fontSize: 16 },
  railLabel: { color: '#fff', fontWeight: '700', fontSize: 14, textShadowColor: 'rgba(0,0,0,0.85)', textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  badge: { color: '#fff', backgroundColor: '#0095f6', fontSize: 9, fontWeight: '800', paddingHorizontal: 4, borderRadius: 3, overflow: 'hidden' },
  gridPicker: { position: 'absolute', top: 160, flexDirection: 'row', flexWrap: 'wrap', width: 150, gap: 8, padding: 10, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.6)' },
  gridOpt: { width: 28, height: 44, borderRadius: 4 },
  gridOptSel: { backgroundColor: 'rgba(255,255,255,0.2)' },
  shutterRow: { position: 'absolute', bottom: 22, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 14 },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  shutterCreate: { backgroundColor: '#fff' },
  bubble: { borderWidth: 2, borderColor: 'rgba(255,255,255,0.8)' },
  sideBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  effectName: { position: 'absolute', bottom: 106, alignSelf: 'center', color: '#fff', fontWeight: '700', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
  toast: { position: 'absolute', top: '45%', alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  bottom: { flex: 1, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  gallery: { width: 36, height: 36, borderRadius: 8, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  draftBadge: { position: 'absolute', top: -7, right: -7, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: '#ed4956', alignItems: 'center', justifyContent: 'center' },
  tab: { color: 'rgba(255,255,255,0.55)', fontWeight: '700', fontSize: 13 },
  flip: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#262626', alignItems: 'center', justifyContent: 'center' },
  sheetTitle: { color: '#fff', fontWeight: '700', fontSize: 16, textAlign: 'center', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  rowIcon: { width: 44, height: 44, borderRadius: 8, backgroundColor: '#3a3a3c', alignItems: 'center', justifyContent: 'center' },
  rowB: { color: '#fff', fontWeight: '700', fontSize: 14.5 },
  rowSmall: { color: '#a8a8a8', fontSize: 12.5, marginTop: 1 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  chip: { paddingHorizontal: 12, height: 32, borderRadius: 8, backgroundColor: '#3a3a3c', justifyContent: 'center' },
  chipSel: { backgroundColor: '#fff' },
  chipTxt: { color: '#fff', fontWeight: '700', fontSize: 13 },
  effectGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 10, gap: 10, paddingBottom: 20 },
  effectTile: { width: '30%', gap: 3 },
  effectArt: { aspectRatio: 0.8, borderRadius: 12, borderWidth: 2, borderColor: 'transparent', overflow: 'hidden' },
  effectSave: { position: 'absolute', top: 6, right: 6 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#737373' },
  radioOn: { borderWidth: 7, borderColor: '#0095f6' },
  settings: { backgroundColor: '#000', zIndex: 60 },
  setHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 50, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#262626' },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  setIcon: { color: '#fff', fontSize: 16, width: 34 },
  setB: { color: '#fff', fontSize: 15 },
  setH: { color: '#fff', fontWeight: '700', fontSize: 16, paddingHorizontal: 16, paddingTop: 20, paddingBottom: 4 },
});
