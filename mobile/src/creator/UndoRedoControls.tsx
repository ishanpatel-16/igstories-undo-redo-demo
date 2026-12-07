// The story editor's undo / redo UI. The stacks themselves live in @stories/undo-redo.

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { RedoIcon, UndoIcon } from '../components/Icons';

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

const styles = StyleSheet.create({
  pill: { backgroundColor: 'rgba(28,28,28,0.45)', overflow: 'hidden', zIndex: 10 },
  button: { alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: DISABLED_OPACITY },
  rule: { height: 1, marginHorizontal: 8, backgroundColor: 'rgba(255,255,255,0.16)' },
});
