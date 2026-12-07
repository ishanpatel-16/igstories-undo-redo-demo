import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { storyStore } from '../api/storyStore';
import type { Reel } from '../api/types';

export type Ring = 'unseen' | 'seen' | 'besties' | 'none';

export function ringFor(reel: Reel): Ring {
  if (storyStore.isSeen(reel)) {
    return 'seen';
  }
  return reel.has_besties_media ? 'besties' : 'unseen';
}

/** Profile picture with story ring: gradient (unseen), green (close friends), thin grey (seen). */
export function Avatar({ uri, size, ring = 'none', onPress }: { uri: string; size: number; ring?: Ring; onPress?: () => void }) {
  const ringW = ring === 'seen' ? 1.5 : size > 50 ? 3.5 : 2.5;
  const gap = size > 50 ? 4 : 3;
  const inner = ring === 'none' ? size : size - 2 * (ringW + gap);
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ width: size, height: size }}>
      {ring !== 'none' && (
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="ig" x1="0" y1="1" x2="1" y2="0">
              <Stop offset="0" stopColor="#feda75" />
              <Stop offset="0.3" stopColor="#fa7e1e" />
              <Stop offset="0.6" stopColor="#d62976" />
              <Stop offset="1" stopColor="#962fbf" />
            </LinearGradient>
          </Defs>
          <Rect
            x={ringW / 2}
            y={ringW / 2}
            width={size - ringW}
            height={size - ringW}
            rx={(size - ringW) / 2}
            fill="none"
            strokeWidth={ringW}
            stroke={ring === 'unseen' ? 'url(#ig)' : ring === 'besties' ? '#1fd160' : '#4a4a4a'}
          />
        </Svg>
      )}
      <View style={[styles.center, { width: size, height: size }]}>
        <Image source={{ uri }} style={[styles.photo, { width: inner, height: inner, borderRadius: inner / 2 }]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  photo: { backgroundColor: '#222' },
});
