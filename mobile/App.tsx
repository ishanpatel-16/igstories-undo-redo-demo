/**
 * Instagram stories demo — React Native shell.
 * Home screen (tray + feed) and the story viewer are React Native; media
 * prefetching and tray persistence are native TurboModules (Obj-C++ / Kotlin).
 */
import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { apiGet } from './src/api/client';
import { storyStore } from './src/api/storyStore';
import type { IGUser } from './src/api/types';
import { HomeScreen } from './src/components/HomeScreen';
import { StoryViewer } from './src/components/StoryViewer';
import { StoryComposer, type ComposeDraft, type ComposeResult, type ComposeSource } from './src/components/StoryComposer';
import type { CreatorSticker } from './src/creator/creatorData';
import type { Person } from './src/creator/panels';
import { useCreatorSettings } from './src/creator/settings';
import { StoryCamera } from './src/creator/StoryCamera';
import { TabBar } from './src/components/TabBar';
import { logError } from './src/logError';

// Paint the last-known tray synchronously from native disk before the first network response.
storyStore.hydrateFromDisk();

export default function App() {
  const tray = useSyncExternalStore(storyStore.subscribe, storyStore.getTray);
  const [openAt, setOpenAt] = useState<number | null>(null);
  const [me, setMe] = useState<IGUser>();
  const [toast, setToast] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [composing, setComposing] = useState<{ source: ComposeSource; draft?: ComposeDraft } | null>(null);
  const [drafts, setDrafts] = useState<ComposeDraft[]>([]);
  const settings = useCreatorSettings();
  const people: Person[] = tray
    .filter(r => r.user.pk !== me?.pk)
    .map(r => ({ username: r.user.username, full_name: r.user.full_name, avatar: r.user.profile_pic_url }));

  // + opens the story camera; it hands a photo / Create gradient / Layout grid to the editor
  const addStory = useCallback(() => {
    if (me) {
      setCamera(true);
    }
  }, [me]);

  const say = (m: string | null, ms = 2600) => {
    setToast(m);
    if (m) {
      setTimeout(() => setToast(null), ms);
    }
  };

  const share = useCallback(
    async (source: ComposeSource, compose: ComposeResult) => {
      if (!me) {
        return;
      }
      setComposing(null);
      setCamera(false);
      const stage = (st: 'uploading' | 'processing') => setToast(st === 'uploading' ? 'Sharing to your story…' : 'Finishing up…');
      try {
        stage('uploading');
        // photo-type stickers (Photo, Cutouts, Frames, Photostrip) upload their picture first; the server inlines it
        const stickers = await Promise.all(
          (compose.creator.stickers ?? []).map(async s => {
            const local = compose.photo_uris[s.id];
            if (!local) {
              return s;
            }
            const rest: Record<string, unknown> = { ...s };
            delete rest.src;
            return { ...rest, upload_id: await storyStore.uploadBytes(local) } as unknown as CreatorSticker;
          }),
        );
        const extra: Record<string, unknown> = { ...compose, creator: { ...compose.creator, stickers } };
        delete extra.photo_uris;
        if (source.kind === 'photo') {
          await storyStore.uploadStory(source.uri, me.pk, stage, extra);
        } else if (source.kind === 'create') {
          await storyStore.publishStory({ ...extra, source: 'create' }, me.pk, stage);
        } else {
          const cells = await Promise.all(source.cells.map(c => (c ? storyStore.uploadBytes(c) : Promise.resolve(''))));
          await storyStore.publishStory({ ...extra, source: 'layout', layout: source.layout, layout_cells: cells }, me.pk, stage);
        }
        say(`Shared to ${compose.close_friends ? 'Close Friends' : 'your story'}`);
      } catch (e) {
        say(`Couldn't share: ${(e as Error).message}`);
      }
    },
    [me],
  );

  useEffect(() => {
    apiGet<{ user: IGUser }>('/api/v1/accounts/current_user/').then(({ data }) => setMe(data.user)).catch(logError('Loading the current user'));
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        storyStore.loadTray().catch(logError('Refreshing the story tray'));
      } else {
        storyStore.flushSeen();
      }
    });
    return () => sub.remove();
  }, []);

  const close = useCallback(() => {
    setOpenAt(null);
    storyStore.flushSeen();
    storyStore.reorderAfterViewing();
  }, []);

  // the editor is presented from inside the camera's modal (iOS can't stack two sibling modals)
  const composer = composing && (
    <StoryComposer
      key={composing.draft?.savedAt ?? 'new'}
      source={composing.source}
      draft={composing.draft}
      avatarUrl={me?.profile_pic_url}
      people={people}
      closeFriendsCount={settings.closeFriends.length}
      onCancel={() => setComposing(null)}
      onSaveDraft={d => {
        setDrafts(l => [d, ...l]);
        say('Saved to drafts');
      }}
      onShare={r => share(composing.source, r)}
    />
  );

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <View style={styles.root}>
        <HomeScreen tray={tray} onOpenStory={i => i >= 0 && setOpenAt(i)} onAddStory={addStory} />
        <TabBar avatarUrl={me?.profile_pic_url} />
        {openAt !== null && <StoryViewer startIndex={openAt} onClose={close} viewerPk={me?.pk} />}
        {camera ? (
          <StoryCamera
            drafts={drafts}
            people={people}
            onClose={() => setCamera(false)}
            onCompose={source => setComposing({ source })}
            onOpenDraft={d => {
              setDrafts(l => l.filter(x => x !== d));
              setComposing({ source: d.source, draft: d });
            }}
          >
            {composer}
          </StoryCamera>
        ) : (
          composer
        )}
        {toast && (
          <View style={styles.toast} pointerEvents="none">
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        )}
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0c1014' },
  toast: {
    position: 'absolute', alignSelf: 'center', bottom: 110, backgroundColor: '#262729', borderRadius: 12,
    paddingHorizontal: 18, paddingVertical: 11, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 12,
  },
  toastText: { color: '#fff', fontWeight: '600', fontSize: 14 },
});
