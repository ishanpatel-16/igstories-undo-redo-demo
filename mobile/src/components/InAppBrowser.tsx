// Instagram-style in-app browser: slides up over the story, shows the page title + domain, and has
// a ⋯ menu to leave for the system browser. Taps still go through the link shim (logged, safety-checked).
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActionSheetIOS, Alert, Animated, Easing, Linking, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { inAppBrowser } from '../inAppBrowser';
import { CloseIcon, MoreIcon } from './Icons';
import { logError } from '../logError';

const host = (u: string) => (u.match(/^https?:\/\/(?:www\.)?([^/?#:]+)/i) ?? [])[1] ?? u;

export function InAppBrowserHost() {
  const target = useSyncExternalStore(inAppBrowser.subscribe, inAppBrowser.get);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const slide = useRef(new Animated.Value(0)).current;
  const [title, setTitle] = useState('');
  const [pageUrl, setPageUrl] = useState('');
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (target) {
      setTitle('');
      setPageUrl(target.url);
      setProgress(0);
      slide.setValue(0);
      Animated.timing(slide, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }
  }, [target, slide]);

  if (!target) {
    return null;
  }
  const close = () =>
    Animated.timing(slide, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => inAppBrowser.close());
  const more = () => {
    const openOutside = () => Linking.openURL(pageUrl).catch(logError('Opening the link in the browser'));
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Open in browser', 'Cancel'], cancelButtonIndex: 1 },
        i => i === 0 && openOutside(),
      );
    } else {
      Alert.alert(host(pageUrl), undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Open in browser', onPress: openOutside }]);
    }
  };

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        styles.root,
        { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }] },
      ]}>
      <View style={[styles.bar, { paddingTop: insets.top + 6 }]}>
        <Pressable onPress={close} hitSlop={10} accessibilityLabel="Close browser">
          <CloseIcon size={24} color="#000" />
        </Pressable>
        <View style={styles.titles}>
          <Text numberOfLines={1} style={styles.title}>{title || host(pageUrl)}</Text>
          <Text numberOfLines={1} style={styles.domain}>🔒 {host(pageUrl)}</Text>
        </View>
        <Pressable onPress={more} hitSlop={10} accessibilityLabel="More options">
          <MoreIcon size={22} color="#000" />
        </Pressable>
      </View>
      {progress < 1 && <View style={[styles.progress, { width: `${Math.max(8, progress * 100)}%` }]} />}
      <WebView
        source={{ uri: target.shimUrl }}
        style={styles.web}
        onLoadProgress={e => setProgress(e.nativeEvent.progress)}
        onNavigationStateChange={n => {
          if (n.title && !n.title.startsWith('http')) {
            setTitle(n.title);
          }
          if (n.url && !n.url.includes('/l/?')) {
            setPageUrl(n.url);
          }
        }}
        allowsBackForwardNavigationGestures
        setSupportMultipleWindows={false}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: '#fff', zIndex: 100, elevation: 100 },
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingBottom: 8, backgroundColor: '#fff',
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#dbdbdb',
  },
  titles: { flex: 1, alignItems: 'center' },
  title: { color: '#000', fontWeight: '700', fontSize: 15 },
  domain: { color: '#737373', fontSize: 12, marginTop: 1 },
  progress: { height: 2, backgroundColor: '#0095f6' },
  web: { flex: 1 },
});
