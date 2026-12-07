// The story editor's undo / redo UI. The stacks themselves live in @stories/undo-redo.

import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { RedoIcon, UndoIcon } from '../components/Icons';

const DELETED_TOAST_MS = 4000;
const FADE_IN_MS = 180;
const FADE_OUT_MS = 160;
/** Disabled buttons stay visible, so people learn where undo lives before they need it. */
const DISABLED_OPACITY = 0.35;

type UndoRedoState = {
  canUndo: boolean;
  canRedo: boolean;
  nextUndo?: { label: string };
  nextRedo?: { label: string };
  undo: () => void;
  redo: () => void;
};

/** The undo / redo pair at the bottom of the tool rail, sized to match the rail's buttons. */
export function UndoRedoButtons({ history, size }: { history: UndoRedoState; size: number }) {
  return (
    <View style={[styles.pill, { width: size, borderRadius: size / 2, marginTop: size * 0.2 }]}>
      <HistoryButton action="Undo" enabled={history.canUndo} edit={history.nextUndo} onPress={history.undo} size={size} />
      <View style={styles.rule} />
      <HistoryButton action="Redo" enabled={history.canRedo} edit={history.nextRedo} onPress={history.redo} size={size} />
    </View>
  );
}

type HistoryButtonProps = { action: 'Undo' | 'Redo'; enabled: boolean; edit?: { label: string }; onPress: () => void; size: number };

function HistoryButton({ action, enabled, edit, onPress, size }: HistoryButtonProps) {
  const Icon = action === 'Undo' ? UndoIcon : RedoIcon;
  return (
    <Pressable
      onPress={onPress}
      disabled={!enabled}
      hitSlop={4}
      style={[styles.button, { height: size }, !enabled && styles.disabled]}
      accessibilityRole="button"
      accessibilityState={{ disabled: !enabled }}
      accessibilityLabel={edit ? `${action}: ${edit.label}` : `Nothing to ${action.toLowerCase()}`}>
      <Icon size={size * 0.52} />
    </Pressable>
  );
}

/**
 * "Deleted · Undo", shown after a sticker is dropped on the trash: the edit people most often
 * make by accident, so the way back appears right where it happened.
 */
export function DeletedToast({ bottom, onUndo, onExpire }: { bottom: number; onUndo: () => void; onExpire: () => void }) {
  const visibility = useRef(new Animated.Value(0)).current;
  // The timer runs once per toast; a new onExpire from a re-render must not restart it.
  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  });

  useEffect(() => {
    fade(visibility, 1, FADE_IN_MS).start();
    const timer = setTimeout(() => {
      fade(visibility, 0, FADE_OUT_MS).start(({ finished }) => finished && expire.current());
    }, DELETED_TOAST_MS);
    return () => clearTimeout(timer);
  }, [visibility]);

  const translateY = visibility.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });
  return (
    <Animated.View style={[styles.toast, { bottom, opacity: visibility, transform: [{ translateY }] }]}>
      <Text style={styles.toastText}>Deleted</Text>
      <Pressable onPress={onUndo} hitSlop={10} accessibilityRole="button" accessibilityLabel="Undo delete">
        <Text style={styles.toastAction}>Undo</Text>
      </Pressable>
    </Animated.View>
  );
}

function fade(value: Animated.Value, toValue: number, duration: number) {
  const easing = toValue > 0 ? Easing.out(Easing.quad) : Easing.in(Easing.quad);
  return Animated.timing(value, { toValue, duration, easing, useNativeDriver: true });
}

const styles = StyleSheet.create({
  pill: { backgroundColor: 'rgba(28,28,28,0.45)', overflow: 'hidden', zIndex: 10 },
  button: { alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: DISABLED_OPACITY },
  rule: { height: 1, marginHorizontal: 8, backgroundColor: 'rgba(255,255,255,0.16)' },
  toast: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: 'rgba(38,38,38,0.94)', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16, zIndex: 60 },
  toastText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  toastAction: { color: '#4d9bf6', fontWeight: '700', fontSize: 14 },
});
