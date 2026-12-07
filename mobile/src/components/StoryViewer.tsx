import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Alert, Animated, Easing, FlatList, Image, Keyboard, Modal, PanResponder, Platform, Pressable, StatusBar, StyleSheet, Text,
  TextInput, View, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inAppBrowser } from '../inAppBrowser';
import { InAppBrowserHost } from './InAppBrowser';
import { firstUnseenIndex, storyStore, timeAgo } from '../api/storyStore';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import {
  LinkStickerView, StoryOptionsSheet, TextStickerView, openLink,
} from './StoryLinks';

/** Soft vertical scrim (top/bottom) so white UI stays legible on bright photos, with no hard edge. */
function Scrim({ position, height, opacity }: { position: 'top' | 'bottom'; height: number; opacity: number }) {
  const id = `scrim-${position}`;
  return (
    <Svg
      pointerEvents="none"
      width="100%"
      height={height}
      style={[styles.edgeShade, position === 'top' ? styles.atTop : styles.atBottom]}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#000" stopOpacity={position === 'top' ? opacity : 0} />
          <Stop offset="1" stopColor="#000" stopOpacity={position === 'top' ? 0 : opacity} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}
import type { Reel, StoryItem } from '../api/types';
import { Boomerang, CreatorLayer, Grad, hasCreatorLayer } from '../creator/render';
import { ChevronRight, CloseIcon, CommentIcon, HeartIcon, MenuLinesIcon, MusicBarsIcon, PinIcon, SendIcon, VerifiedBadge } from './Icons';

const FOOTER_H = 72;


function useKeyboardHeight() {
  const [h, setH] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', e =>
      setH(e.endCoordinates.height),
    );
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setH(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return h;
}

// --------------------------------------------------------------------------- one reel (one user's stories)
interface PageProps {
  reel: Reel;
  active: boolean;
  externallyPaused: boolean;
  width: number;
  mediaH: number;
  onNextReel: () => void;
  onPrevReel: () => void;
  onClose: () => void;
  onItemShown: (itemIndex: number) => void;
  enterAtEnd: boolean;
  onEnteredAtEnd: () => void;
  viewerPk?: number;
}

function ReelPage({
  reel, active, externallyPaused, width, mediaH, onNextReel, onPrevReel, onClose, onItemShown, enterAtEnd, onEnteredAtEnd,
  viewerPk,
}: PageProps) {
  const insets = useSafeAreaInsets();
  const kb = useKeyboardHeight();
  const [items, setItems] = useState<StoryItem[] | undefined>(() => storyStore.getItems(reel.id));
  const [idx, setIdx] = useState<number | null>(() => {
    const its = storyStore.getItems(reel.id);
    return its ? firstUnseenIndex(reel, its) : null;
  });
  const [loaded, setLoaded] = useState(false);
  const [held, setHeld] = useState(false);
  const [creatorBusy, setCreatorBusy] = useState(false); // typing a question reply / dragging a slider
  const [typing, setTyping] = useState(false);
  const [reply, setReply] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [, rerender] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const progressAt = useRef(0);
  const heartScale = useRef(new Animated.Value(1)).current;
  // crossfade: the last fully shown rendition stays underneath while the next fades in
  const [shownUri, setShownUri] = useState<string | null>(null);
  const fade = useRef(new Animated.Value(0)).current;
  const [menu, setMenu] = useState<'none' | 'options' | 'confirm' | 'deleting'>('none');
  const browserOpen = !!useSyncExternalStore(inAppBrowser.subscribe, inAppBrowser.get); // pause while a link is open
  const isOwn = viewerPk != null && reel.user.pk === viewerPk;

  // hydrate lazily (pages near the active one are rendered by the list)
  useEffect(() => {
    if (items) {
      return;
    }
    storyStore.ensureReels([reel.id]).then(() => {
      const its = storyStore.getItems(reel.id);
      if (its) {
        setItems(its);
        setIdx(firstUnseenIndex(reel, its));
      }
    });
  }, [items, reel]);

  const item = items && idx !== null ? items[idx] : undefined;
  const cand = item ? storyStore.pickCandidate(item.image_versions2.candidates, width) : undefined;

  // reset per item; a disk-cache hit means we can skip the blurred preview
  useEffect(() => {
    progress.setValue(0);
    progressAt.current = 0;
    // already on screen (e.g. revisiting the same frame): nothing to fade in
    setLoaded(!!cand && cand.url === shownUri);
    fade.setValue(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, progress, fade]);

  useEffect(() => {
    if (active && loaded && item) {
      storyStore.markSeen(reel, item);
    }
  }, [active, loaded, item, reel]);

  // going back into this reel from the next one lands on the last story (like the app)
  useEffect(() => {
    if (active && enterAtEnd && items?.length) {
      setIdx(items.length - 1);
      onEnteredAtEnd();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, enterAtEnd, items]);

  // advance the look-ahead window as soon as a story is on screen
  useEffect(() => {
    if (active && idx !== null) {
      onItemShown(idx);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, idx]);

  // Off-screen pages (cube neighbours) never trigger a download: they show the
  // inline blurred preview unless the look-ahead already put the image on disk.
  const mayLoad = !!cand && (active || storyStore.isLocal(cand.url));

  const next = useCallback(() => {
    if (!items || idx === null) {
      return;
    }
    if (idx < items.length - 1) {
      setIdx(idx + 1);
    } else {
      onNextReel();
    }
  }, [items, idx, onNextReel]);

  const prev = useCallback(() => {
    if (idx === null) {
      return;
    }
    if (idx > 0) {
      setIdx(idx - 1);
    } else {
      onPrevReel();
    }
  }, [idx, onPrevReel]);

  const running =
    active && loaded && !held && !creatorBusy && !typing && menu === 'none' && !browserOpen && !externallyPaused && !!item;
  useEffect(() => {
    if (!running || !item) {
      return;
    }
    const total = item.story_duration_ms || 5000;
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: total * (1 - progressAt.current),
      easing: Easing.linear,
      useNativeDriver: false,
    });
    anim.start(({ finished }) => {
      if (finished) {
        next();
      }
    });
    return () => {
      anim.stop();
      progress.stopAnimation(v => {
        progressAt.current = v;
      });
    };
  }, [running, item, next, progress]);

  const sendReply = async () => {
    if (!item || !reply.trim()) {
      return;
    }
    const text = reply.trim();
    setReply('');
    Keyboard.dismiss();
    try {
      await storyStore.reply(item, text);
      setToast('Sent');
    } catch {
      setToast("Couldn't send");
    }
    setTimeout(() => setToast(null), 1200);
  };

  const confirmDelete = () => {
    setMenu('confirm');
    Alert.alert('Delete story?', 'This story will be permanently deleted.', [
      { text: 'Cancel', style: 'cancel', onPress: () => setMenu('none') },
      { text: 'Delete', style: 'destructive', onPress: () => doDelete() },
    ], { cancelable: true, onDismiss: () => setMenu('none') });
  };

  const doDelete = async () => {
    if (!item || viewerPk == null) {
      setMenu('none');
      return;
    }
    setMenu('deleting');
    try {
      await storyStore.deleteStory(item, viewerPk);
      const left = storyStore.getItems(reel.id) ?? [];
      setMenu('none');
      if (!left.length) {
        onClose(); // that was the last one
        return;
      }
      setItems(left);
      setShownUri(null);
      setIdx(i => Math.min(i ?? 0, left.length - 1)); // next story slides into this slot
    } catch {
      setMenu('none');
      setToast("Couldn't delete story");
      setTimeout(() => setToast(null), 1600);
    }
  };

  const toggleLike = () => {
    if (!item) {
      return;
    }
    storyStore.setLiked(item, !item.has_liked);
    rerender(n => n + 1);
    heartScale.setValue(0.6);
    Animated.spring(heartScale, { toValue: 1, friction: 3, useNativeDriver: true }).start();
  };

  const music = item?.story_music_stickers[0]?.music_asset_info;
  const location = item?.story_locations[0];
  const mention = item?.reel_mentions[0];
  const count = items?.length ?? reel.media_count;
  const creator = item?.story_creator;
  const inset = !!creator?.background?.length && !creator.create_mode; // Background tool: photo sits on a gradient

  return (
    <View style={[styles.page, { width }]}>
      <View style={[styles.media, { height: mediaH, marginTop: insets.top }]}>
        {inset && <Grad colors={creator!.background!} />}
        <View style={inset ? styles.insetMedia : StyleSheet.absoluteFill}>
          <Boomerang on={!!creator?.boomerang}>
          {item && !shownUri && <Image source={{ uri: item.preview }} blurRadius={16} style={StyleSheet.absoluteFill} />}
          {shownUri && <Image source={{ uri: shownUri }} style={StyleSheet.absoluteFill} fadeDuration={0} />}
          {cand && mayLoad && cand.url !== shownUri && (
            <Animated.Image
              key={cand.url}
              source={{ uri: cand.url }}
              style={[StyleSheet.absoluteFill, { opacity: fade }]}
              fadeDuration={0}
              onLoad={() => {
                setLoaded(true);
                Animated.timing(fade, { toValue: 1, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(
                  ({ finished }) => finished && setShownUri(cand.url),
                );
              }}
            />
          )}
          </Boomerang>
        </View>
        <Scrim position="top" height={150} opacity={0.38} />
        <Scrim position="bottom" height={160} opacity={0.32} />

        {location && (
          <View style={[styles.sticker, styles.location, { left: location.x * width - 90, top: location.y * mediaH }]}>
            <PinIcon size={15} color="#a03ab0" strokeWidth={2.4} />
            <Text style={styles.locationText}>{location.location.name}</Text>
          </View>
        )}
        {mention && (
          <View style={[styles.sticker, styles.mention, { left: mention.x * width - 80, top: mention.y * mediaH }]}>
            <Text style={styles.mentionText}>@{mention.user.username.toUpperCase()}</Text>
          </View>
        )}

        {/* styled stickers from the story editor replace the plain text stickers  */}
        {!hasCreatorLayer(creator) &&
          (item?.story_text_stickers ?? []).map((t, i) => <TextStickerView key={`t${i}`} s={t} width={width} height={mediaH} />)}

        {/* tap left third = back, right = forward; long-press = hold */}
        <Pressable
          style={styles.tapLayer}
          delayLongPress={180}
          onLongPress={() => setHeld(true)}
          onPressOut={() => setHeld(false)}
          onPress={e => (e.nativeEvent.locationX < width / 3 ? prev() : next())}
        />

        {/* creator layer (polls, sliders, questions … are interactive) sits above the tap layer */}
        {hasCreatorLayer(creator) && (
          <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.creatorLayer]}>
            <CreatorLayer doc={creator!} W={width} H={mediaH} onBusy={setCreatorBusy} />
          </View>
        )}

        {/* visible link stickers sit above the tap layer so they can be tapped */}
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.linkLayer]}>
          {(item?.related_links ?? [])
            .filter(l => l.visible && l.box)
            .map(l => (
              <LinkStickerView key={l.id} text={l.label || l.display_url} box={l.box!} width={width} height={mediaH} onPress={() => openLink(l)} />
            ))}
        </View>


        <View style={[styles.chrome, held && styles.hidden]} pointerEvents="box-none">
          <View style={styles.progressRow} pointerEvents="none">
            {Array.from({ length: count }).map((_, i) => (
              <View key={i} style={styles.track}>
                {idx !== null && i < idx && <View style={[styles.fill, styles.fillComplete]} />}
                {i === idx && (
                  <Animated.View
                    style={[styles.fill, { width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]}
                  />
                )}
              </View>
            ))}
          </View>
          <View style={styles.header} pointerEvents="box-none">
            <Image source={{ uri: reel.user.profile_pic_url }} style={styles.headerAvatar} />
            <View style={styles.headerText}>
              <View style={styles.row}>
                <Text style={styles.username}>{reel.user.username}</Text>
                {reel.user.is_verified && <View style={styles.verified}><VerifiedBadge size={13} /></View>}
                {item && <Text style={styles.time}>{timeAgo(item.taken_at)}</Text>}
                {item?.audience === 'besties' && (
                  <View style={styles.cfBadge}>
                    <Text style={styles.cfText}>Close Friends</Text>
                  </View>
                )}
              </View>
              {music && (
                <View style={[styles.row, styles.subtitleRow]}>
                  <MusicBarsIcon size={13} />
                  <Text numberOfLines={1} style={styles.music}>
                    {' '}{music.display_artist} · {music.title}
                  </Text>
                  <ChevronRight size={13} strokeWidth={2.6} />
                </View>
              )}
            </View>
            <Pressable
              hitSlop={10}
              style={styles.optionsButton}
              accessibilityLabel="Story options"
              onPress={() => isOwn && setMenu('options')}>
              <MenuLinesIcon size={28} />
            </Pressable>
            <Pressable hitSlop={10} onPress={onClose} accessibilityLabel="Close">
              <CloseIcon size={30} />
            </Pressable>
          </View>
        </View>
        {!loaded && !shownUri && <View style={styles.loadingDot} />}
        {toast && (
          <View style={styles.toast}>
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        )}
      </View>

      <View
        style={[
          styles.footer,
          kb ? [styles.footerOverKeyboard, { bottom: kb }] : null,
        ]}>
        <TextInput
          style={styles.input}
          placeholder="Send message..."
          placeholderTextColor="#f5f5f5"
          value={reply}
          onChangeText={setReply}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
          onSubmitEditing={sendReply}
          returnKeyType="send"
          editable={active}
        />
        {typing ? (
          <Pressable onPress={sendReply} hitSlop={8}>
            <Text style={styles.sendText}>Send</Text>
          </Pressable>
        ) : (
          <>
            <Pressable onPress={toggleLike} hitSlop={8}>
              <Animated.View style={{ transform: [{ scale: heartScale }] }}>
                <HeartIcon size={30} filled={item?.has_liked} color={item?.has_liked ? '#ff3040' : '#fff'} />
              </Animated.View>
            </Pressable>
            <CommentIcon size={29} />
            <SendIcon size={29} />
          </>
        )}
      </View>
      {menu === 'options' && (
        <StoryOptionsSheet
          onDelete={confirmDelete}
          onClose={() => setMenu(m => (m === 'options' ? 'none' : m))}
        />
      )}
    </View>
  );
}

// --------------------------------------------------------------------------- cube wrapper
function CubePage({ index, scrollX, width, children }: { index: number; scrollX: Animated.Value; width: number; children: React.ReactNode }) {
  const i = index * width;
  const inputRange = [i - width, i, i + width];
  // p = (scrollX - i)/W in [-1, 1]; page rotates about its left edge when p<0 and its right edge when p>0
  const rotateY = scrollX.interpolate({ inputRange, outputRange: ['90deg', '0deg', '-90deg'], extrapolate: 'clamp' });
  const pivot = scrollX.interpolate({
    inputRange: [i - width, i - 0.5, i, i + 0.5, i + width],
    outputRange: [-width / 2, -width / 2, 0, width / 2, width / 2],
    extrapolate: 'clamp',
  });
  const negPivot = Animated.multiply(pivot, -1);
  const shade = scrollX.interpolate({ inputRange, outputRange: [0.6, 0, 0.6], extrapolate: 'clamp' });
  return (
    <Animated.View
      style={[
        styles.cubeFace,
        { width, transform: [{ perspective: width * 2.2 }, { translateX: pivot }, { rotateY }, { translateX: negPivot }] },
      ]}>
      {children}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.cubeShade, { opacity: shade }]} />
    </Animated.View>
  );
}

// --------------------------------------------------------------------------- viewer
export function StoryViewer({
  startIndex,
  onClose,
  viewerPk,
}: {
  startIndex: number;
  onClose: () => void;
  viewerPk?: number;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tray = useSyncExternalStore(storyStore.subscribe, storyStore.getTray);
  const [order] = useState(() => tray.map(r => r.id)); // freeze order while viewing
  const reels = useMemo(() => order.map(id => tray.find(r => r.id === id)).filter(Boolean) as Reel[], [order, tray]);

  const [active, setActive] = useState(startIndex);
  const [dragging, setDragging] = useState(false);
  const [enterEndFor, setEnterEndFor] = useState<number | null>(null);
  const listRef = useRef<FlatList<Reel>>(null);
  const scrollX = useRef(new Animated.Value(startIndex * width)).current;
  const open = useRef(new Animated.Value(0)).current;
  const dragY = useRef(new Animated.Value(0)).current;

  const mediaH = Math.min((width * 16) / 9, height - insets.top - insets.bottom - FOOTER_H);

  useEffect(() => {
    Animated.spring(open, { toValue: 1, useNativeDriver: true, damping: 22, stiffness: 260, mass: 0.8 }).start();
  }, [open]);


  const close = useCallback(() => {
    Animated.timing(open, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => onClose());
  }, [onClose, open]);

  const goTo = useCallback(
    (i: number) => {
      if (i < 0) {
        return;
      }
      if (i >= reels.length) {
        close();
        return;
      }
      listRef.current?.scrollToOffset({ offset: i * width, animated: true });
      setActive(i);
    },
    [reels.length, width, close],
  );

  // swipe down to dismiss
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => g.dy > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 2,
        onPanResponderGrant: () => setDragging(true),
        onPanResponderMove: (_, g) => dragY.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          setDragging(false);
          if (g.dy > 140 || g.vy > 1.2) {
            Animated.timing(dragY, { toValue: height, duration: 200, useNativeDriver: true }).start(onClose);
          } else {
            Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
          }
        },
        onPanResponderTerminate: () => {
          setDragging(false);
          Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
        },
      }),
    [dragY, height, onClose],
  );

  const scale = Animated.multiply(
    open.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }),
    dragY.interpolate({ inputRange: [0, height], outputRange: [1, 0.75], extrapolate: 'clamp' }),
  );

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={close} supportedOrientations={['portrait']}>
      <StatusBar barStyle="light-content" />
      <Animated.View
        {...pan.panHandlers}
        style={[
          styles.viewer,
          {
            opacity: open,
            transform: [{ translateY: dragY }, { scale }],
          },
          dragging && styles.viewerDragging,
        ]}>
        <Animated.FlatList
          ref={listRef}
          data={reels}
          horizontal
          pagingEnabled
          bounces={false}
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={startIndex}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          windowSize={3}
          initialNumToRender={1}
          maxToRenderPerBatch={2}
          keyExtractor={r => String(r.id)}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true })}
          scrollEventThrottle={16}
          onMomentumScrollEnd={e => setActive(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item, index }) => (
            <CubePage index={index} scrollX={scrollX} width={width}>
              <ReelPage
                reel={item}
                active={index === active}
                externallyPaused={dragging}
                width={width}
                mediaH={mediaH}
                onNextReel={() => goTo(index + 1)}
                onPrevReel={() => {
                  if (index > 0) {
                    setEnterEndFor(index - 1);
                  }
                  goTo(index - 1);
                }}
                enterAtEnd={enterEndFor === index}
                onEnteredAtEnd={() => setEnterEndFor(null)}
                viewerPk={viewerPk}
                onClose={close}
                onItemShown={i => storyStore.prefetchAhead(reels, index, i)}
              />
            </CubePage>
          )}
        />
      </Animated.View>
      <InAppBrowserHost />
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000' },
  edgeShade: { position: 'absolute', left: 0, right: 0 },
  atTop: { top: 0 },
  atBottom: { bottom: 0 },
  creatorLayer: { zIndex: 8, elevation: 8 },
  linkLayer: { zIndex: 9, elevation: 9 },
  hidden: { opacity: 0 },
  fillComplete: { width: '100%' },
  headerText: { flex: 1, marginLeft: 10 },
  verified: { marginLeft: 4 },
  subtitleRow: { marginTop: 3 },
  optionsButton: { marginRight: 18 },
  footerOverKeyboard: { position: 'absolute', left: 0, right: 0, backgroundColor: '#000' },
  cubeFace: { flex: 1, backfaceVisibility: 'hidden' },
  cubeShade: { backgroundColor: '#000' },
  viewerDragging: { borderRadius: 16 },
  viewer: { flex: 1, backgroundColor: '#000', overflow: 'hidden' },
  media: { width: '100%', borderRadius: 10, overflow: 'hidden', backgroundColor: '#111' },
  insetMedia: { position: 'absolute', left: '8%', right: '8%', top: '12%', bottom: '12%', borderRadius: 10, overflow: 'hidden' },
  bottomShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 90, backgroundColor: 'rgba(0,0,0,0.12)' },
  topShade: { position: 'absolute', left: 0, right: 0, top: 0, height: 120, backgroundColor: 'rgba(0,0,0,0.18)' },
  tapLayer: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  chrome: { position: 'absolute', left: 0, right: 0, top: 0 },
  progressRow: { flexDirection: 'row', gap: 4, paddingHorizontal: 8, paddingTop: 8 },
  track: { flex: 1, height: 2, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: '#fff' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 10 },
  headerAvatar: { width: 32, height: 32, borderRadius: 16 },
  row: { flexDirection: 'row', alignItems: 'center' },
  username: { color: '#fff', fontWeight: '700', fontSize: 15, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 3 },
  time: { color: 'rgba(255,255,255,0.8)', fontSize: 15, marginLeft: 8 },
  music: { color: '#fff', fontWeight: '700', fontSize: 13.5, maxWidth: 220 },
  cfBadge: { marginLeft: 8, backgroundColor: '#1fd160', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  cfText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  sticker: { position: 'absolute', flexDirection: 'row', alignItems: 'center', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  location: { backgroundColor: 'rgba(255,255,255,0.85)', gap: 5 },
  locationText: { color: '#a03ab0', fontWeight: '700', fontSize: 14 },
  mention: { backgroundColor: '#fff' },
  mentionText: { color: '#d62976', fontWeight: '900', fontSize: 15, letterSpacing: 0.3 },
  loadingDot: {
    position: 'absolute', alignSelf: 'center', top: '48%', width: 34, height: 34, borderRadius: 17, borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.3)', borderTopColor: '#fff',
  },
  footer: { height: FOOTER_H, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 18 },
  input: {
    flex: 1, height: 48, borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)', paddingHorizontal: 20,
    color: '#fff', fontSize: 16,
  },
  sendText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  toast: { position: 'absolute', alignSelf: 'center', bottom: 24, backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 16, paddingHorizontal: 16, paddingVertical: 8 },
  toastText: { color: '#fff', fontWeight: '700' },
});
