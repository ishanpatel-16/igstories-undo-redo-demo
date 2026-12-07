// Link and text stickers on a story, plus the own-story options sheet.
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated, Easing, Pressable, StyleSheet, Text, View,
} from 'react-native';
import type { RelatedLink, StickerBox, TextSticker } from '../api/types';
import { inAppBrowser } from '../inAppBrowser';
import { LinkIcon } from './Icons';

/** Open a story link in the in-app browser, always via the link shim (logged + safety re-check). */
export function openLink(l: RelatedLink, surface = 'link_sticker') {
  inAppBrowser.open(l.shim_url, l.url, surface);
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.38)' },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#25262a',
    borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingBottom: 34,
  },
  grabber: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: '#6b6b6b', marginTop: 8, marginBottom: 12 },
  option: { paddingVertical: 16, alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#3a3b3f' },
  optionText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  destructive: { color: '#ed4956' },
});

/** Own-story options sheet (the ⋯ menu): Delete / Cancel, bottom sheet. */
export function StoryOptionsSheet({ onDelete, onClose }: { onDelete: () => void; onClose: () => void }) {
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(slide, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [slide]);
  const close = (then?: () => void) =>
    Animated.timing(slide, { toValue: 0, duration: 160, useNativeDriver: true }).start(() => {
      onClose();
      then?.();
    });
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: slide }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel="Close menu" />
      </Animated.View>
      <Animated.View
        style={[styles.sheet, { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [300, 0] }) }] }]}>
        <View style={styles.grabber} />
        <Pressable
          accessibilityRole="button"
          onPress={() => close(onDelete)}
          style={({ pressed }) => [styles.option, pressed && { backgroundColor: '#303135' }]}>
          <Text style={[styles.optionText, styles.destructive]}>Delete</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => close()}
          style={({ pressed }) => [styles.option, pressed && { backgroundColor: '#303135' }]}>
          <Text style={styles.optionText}>Cancel</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}


// ---------------------------------------------------------------- stickers on the story (viewer + composer)
/** Positions its child so the child's centre sits at (x, y) in story coordinates (measured, no % transforms in RN). */
export function CenteredAt({
  x,
  y,
  width,
  height,
  children,
  onSize,
  pointerEvents = 'box-none',
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  children: React.ReactNode;
  onSize?: (w: number, h: number) => void;
  pointerEvents?: 'box-none' | 'none' | 'auto';
}) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  return (
    <View
      pointerEvents={pointerEvents}
      onLayout={e => {
        const { width: w, height: h } = e.nativeEvent.layout;
        if (!size || Math.abs(size.w - w) > 0.5 || Math.abs(size.h - h) > 0.5) {
          setSize({ w, h });
          onSize?.(w, h);
        }
      }}
      // Hidden until measured, so it never flashes off-centre on its first frame.
      style={[
        stk.placed,
        !size && stk.unmeasured,
        { left: x * width - (size?.w ?? 0) / 2, top: y * height - (size?.h ?? 0) / 2, maxWidth: width * 0.86 },
      ]}>
      {children}
    </View>
  );
}

/** Text sticker; font size is a fraction of the story width so composer and viewer match. */
export function TextStickerView({ s, width, height }: { s: TextSticker; width: number; height: number }) {
  return (
    <CenteredAt x={s.x} y={s.y} width={width} height={height} pointerEvents="none">
      <Text style={[stk.text, { fontSize: width * 0.062 }]}>{s.text}</Text>
    </CenteredAt>
  );
}

/** Visible link sticker (white chip, link icon, uppercase text), like Instagram's link sticker. */
export function LinkStickerView({
  text,
  box,
  width,
  height,
  onPress,
}: {
  text: string;
  box: Pick<StickerBox, 'x' | 'y'>;
  width: number;
  height: number;
  onPress?: () => void;
}) {
  return (
    <CenteredAt x={box.x} y={box.y} width={width} height={height}>
      <Pressable onPress={onPress} disabled={!onPress}>
        <LinkChip text={text} width={width} />
      </Pressable>
    </CenteredAt>
  );
}

/** The link sticker's visual, laid out inline (used by the viewer and the composer). */
export function LinkChip({ text, width }: { text: string; width: number }) {
  return (
    <View style={[stk.link, { borderRadius: width * 0.02, paddingHorizontal: width * 0.032, paddingVertical: width * 0.018 }]}>
      <LinkIcon size={width * 0.04} color="#0095f6" strokeWidth={2.6} />
      <Text numberOfLines={1} style={[stk.linkText, { fontSize: width * 0.036, maxWidth: width * 0.65 }]}>
        {text.toUpperCase()}
      </Text>
    </View>
  );
}

const stk = StyleSheet.create({
  placed: { position: 'absolute' },
  unmeasured: { opacity: 0 },
  text: {
    color: '#fff', fontWeight: '700', textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.55)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 },
  },
  link: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#fff',
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, elevation: 3 },
  linkText: { color: '#262626', fontWeight: '800', letterSpacing: 0.3 },
});
