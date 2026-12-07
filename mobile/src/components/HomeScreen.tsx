import React, { useEffect, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiGet } from '../api/client';
import { compactCount, storyStore, timeAgo } from '../api/storyStore';
import type { FeedMedia, IGUser, Reel, TimelineResponse } from '../api/types';
import { Avatar, ringFor } from './Avatar';
import {
  BookmarkIcon, CommentIcon, HeartIcon, MenuLinesIcon, PlusIcon, RepostIcon, SendIcon, VerifiedBadge,
} from './Icons';
import { logError } from '../logError';

const TRAY_AVATAR = 88;

function TrayItem({ reel, onPress }: { reel: Reel; onPress: () => void }) {
  const ring = ringFor(reel);
  return (
    <View style={styles.trayItem}>
      <Avatar uri={reel.user.hd_profile_pic_url_info.url} size={TRAY_AVATAR} ring={ring} onPress={onPress} />
      <Text numberOfLines={1} style={[styles.trayName, ring === 'seen' && styles.dim]}>
        {reel.user.username}
      </Text>
    </View>
  );
}

function YourStory({ me, ownReel, onOpen, onAdd }: { me?: IGUser; ownReel?: Reel; onOpen: () => void; onAdd: () => void }) {
  return (
    <View style={styles.trayItem}>
      <View style={styles.trayAvatar}>
        {me &&
          (ownReel ? (
            <Avatar uri={me.hd_profile_pic_url_info.url} size={TRAY_AVATAR} ring={ringFor(ownReel)} onPress={onOpen} />
          ) : (
            <Pressable onPress={onAdd} accessibilityLabel="Add to your story">
              <Image source={{ uri: me.hd_profile_pic_url_info.url }} style={styles.yourStoryImg} />
            </Pressable>
          ))}
        <Pressable style={styles.plusBadge} onPress={onAdd} hitSlop={8} accessibilityLabel="Add to your story">
          <PlusIcon size={16} color="#000" strokeWidth={3} />
        </Pressable>
      </View>
      <Text style={styles.trayName}>Your story</Text>
    </View>
  );
}

function Post({ media, reel, onAvatar }: { media: FeedMedia; reel?: Reel; onAvatar: () => void }) {
  const { width } = useWindowDimensions();
  const cand = storyStore.pickCandidate(media.image_versions2.candidates, width);
  const [liked, setLiked] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const h = (width * media.original_height) / media.original_width;
  return (
    <View style={styles.post}>
      <View style={styles.postHeader}>
        <Avatar uri={media.user.profile_pic_url} size={40} ring={reel ? ringFor(reel) : 'none'} onPress={reel ? onAvatar : undefined} />
        <View style={styles.postAuthor}>
          <View style={styles.row}>
            <Text style={styles.bold}>{media.user.username}</Text>
            {media.user.is_verified && <View style={styles.verified}><VerifiedBadge /></View>}
            <Text style={styles.muted}> · {timeAgo(media.taken_at)}</Text>
          </View>
        </View>
        <Pressable style={styles.followBtn}>
          <Text style={styles.followText}>Follow</Text>
        </Pressable>
        <View style={styles.postMenu}>
          <MenuLinesIcon size={26} />
        </View>
      </View>
      <View style={[styles.postMedia, { width, height: h }]}>
        <Image source={{ uri: media.preview }} blurRadius={12} style={StyleSheet.absoluteFill} />
        <Image
          source={{ uri: cand.url }}
          style={[StyleSheet.absoluteFill, !loaded && styles.hidden]}
          onLoad={() => setLoaded(true)}
        />
      </View>
      <View style={styles.actions}>
        <Pressable onPress={() => setLiked(!liked)} hitSlop={8}>
          <HeartIcon size={26} filled={liked} color={liked ? '#ff3040' : '#fff'} />
        </Pressable>
        <Text style={styles.count}>{compactCount(media.like_count + (liked ? 1 : 0))}</Text>
        <CommentIcon size={25} />
        <Text style={styles.count}>{compactCount(media.comment_count)}</Text>
        <RepostIcon size={25} />
        <Text style={styles.count}>{compactCount(media.reshare_count)}</Text>
        <SendIcon size={25} />
        <View style={styles.spacer} />
        <BookmarkIcon size={25} />
      </View>
      <Text style={styles.caption}>
        <Text style={styles.bold}>{media.user.username} </Text>
        {media.caption.text}
      </Text>
    </View>
  );
}

export function HomeScreen({
  tray,
  onOpenStory,
  onAddStory,
}: {
  tray: Reel[];
  onOpenStory: (index: number) => void;
  onAddStory: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [me, setMe] = useState<IGUser>();
  const [feed, setFeed] = useState<FeedMedia[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    await Promise.all([
      storyStore.loadTray().catch(logError('Refreshing the story tray')),
      apiGet<TimelineResponse>('/api/v1/feed/timeline/').then(({ data }) => setFeed(data.feed_items.map(f => f.media_or_ad))),
      apiGet<{ user: IGUser }>('/api/v1/accounts/current_user/').then(({ data }) => setMe(data.user)),
    ]).catch(logError('Refreshing the feed'));
  };

  useEffect(() => {
    load();
  }, []);

  const ownReel = me ? tray.find(r => r.user.pk === me.pk) : undefined;

  const header = (
    <View>
      <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
        <PlusIcon size={30} strokeWidth={2.2} />
        <Text style={styles.wordmark} accessibilityRole="header">Stories demo</Text>
        <HeartIcon size={28} />
      </View>
      <FlatList
        horizontal
        data={tray.filter(r => r.user.pk !== me?.pk)}
        keyExtractor={r => String(r.id)}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tray}
        ListHeaderComponent={
          <YourStory
            me={me}
            ownReel={ownReel}
            onOpen={() => onOpenStory(tray.indexOf(ownReel as Reel))}
            onAdd={onAddStory}
          />
        }
        renderItem={({ item }) => <TrayItem reel={item} onPress={() => onOpenStory(tray.indexOf(item))} />}
      />
    </View>
  );

  return (
    <FlatList
      style={styles.screen}
      data={feed}
      keyExtractor={m => m.id}
      ListHeaderComponent={header}
      stickyHeaderIndices={[]}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
      contentContainerStyle={styles.feedContent}
      renderItem={({ item }) => {
        const reelIndex = tray.findIndex(r => r.user.pk === item.user.pk);
        return <Post media={item} reel={tray[reelIndex]} onAvatar={() => onOpenStory(reelIndex)} />;
      }}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0c1014' },
  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 6,
  },
  wordmark: { color: '#fff', fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  tray: { paddingHorizontal: 8, paddingVertical: 8, gap: 12 },
  trayItem: { alignItems: 'center', width: TRAY_AVATAR + 6 },
  trayAvatar: { width: TRAY_AVATAR, height: TRAY_AVATAR, alignItems: 'center', justifyContent: 'center' },
  trayName: { color: '#f5f5f5', fontSize: 12.5, marginTop: 5, maxWidth: TRAY_AVATAR + 6 },
  dim: { color: '#a8a8a8' },
  yourStoryImg: { width: TRAY_AVATAR - 6, height: TRAY_AVATAR - 6, borderRadius: TRAY_AVATAR },
  plusBadge: {
    position: 'absolute', right: 2, bottom: 2, width: 28, height: 28, borderRadius: 14, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#0c1014',
  },
  post: { marginTop: 8, marginBottom: 12 },
  postHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 },
  postAuthor: { flex: 1, marginLeft: 10 },
  verified: { marginLeft: 4 },
  postMenu: { marginLeft: 14 },
  postMedia: { backgroundColor: '#111' },
  hidden: { opacity: 0 },
  spacer: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  bold: { color: '#f5f5f5', fontWeight: '600', fontSize: 14 },
  muted: { color: '#a8a8a8', fontSize: 14 },
  followBtn: { borderWidth: 1.5, borderColor: '#f5f5f5', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 5 },
  followText: { color: '#f5f5f5', fontWeight: '700', fontSize: 14 },
  actions: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 10, gap: 6 },
  count: { color: '#f5f5f5', fontWeight: '600', fontSize: 14, marginRight: 10 },
  caption: { color: '#f5f5f5', paddingHorizontal: 12, paddingTop: 6, fontSize: 14, lineHeight: 19 },
  feedContent: { paddingBottom: 120 },
});
