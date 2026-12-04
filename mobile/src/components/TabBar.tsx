import React from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeIcon, ReelsIcon, SearchIcon, SendIcon } from './Icons';

/**
 * Bottom navigation. iOS gets the floating "glass" pill from the current app;
 * Android gets the flat edge-to-edge bar.
 */
export function TabBar({ avatarUrl }: { avatarUrl?: string }) {
  const insets = useSafeAreaInsets();
  const ios = Platform.OS === 'ios';
  const icons = (
    <>
      <View style={[styles.tab, ios && styles.activePill]}>
        <HomeIcon size={28} filled />
      </View>
      <View style={styles.tab}>
        <ReelsIcon size={28} />
      </View>
      <View style={styles.tab}>
        <SendIcon size={27} />
        <View style={styles.dot} />
      </View>
      <View style={styles.tab}>
        <SearchIcon size={28} />
      </View>
      <View style={styles.tab}>
        {avatarUrl ? <Image source={{ uri: avatarUrl }} style={styles.avatar} /> : null}
        <View style={styles.dot} />
      </View>
    </>
  );
  if (ios) {
    return (
      <View pointerEvents="box-none" style={[styles.iosWrap, { bottom: Math.max(insets.bottom - 8, 10) }]}>
        <View style={styles.iosPill}>{icons}</View>
      </View>
    );
  }
  return <View style={[styles.androidBar, { paddingBottom: insets.bottom + 4 }]}>{icons}</View>;
}

const styles = StyleSheet.create({
  iosWrap: { position: 'absolute', left: 14, right: 14, alignItems: 'center' },
  iosPill: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', height: 64,
    borderRadius: 32, backgroundColor: 'rgba(28,30,34,0.92)', paddingHorizontal: 6,
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.18)',
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 16, shadowOffset: { width: 0, height: 6 },
  },
  activePill: { backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 26 },
  tab: { flex: 1, height: 52, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', bottom: 8, right: '30%', width: 6, height: 6, borderRadius: 3, backgroundColor: '#ff3040' },
  avatar: { width: 28, height: 28, borderRadius: 14 },
  androidBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', backgroundColor: '#0c1014',
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#262626', paddingTop: 4,
  },
});
