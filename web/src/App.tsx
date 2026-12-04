import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { apiGet } from './api/client'
import { storyStore } from './api/storyStore'
import type { IGUser } from './api/types'
import { FeedPost, MessagesPill, RightRail, Sidebar, StoriesTray, useTimeline } from './components/Home'
import { StoryViewer } from './components/StoryViewer'
import { StoryComposer, type ComposeDraft, type ComposeResult, type ComposeSource } from './components/StoryComposer'
import type { CreatorSticker } from './creator/creatorData'
import type { Person } from './creator/panels'
import { useCreatorSettings } from './creator/settings'
import { StoryCamera } from './creator/StoryCamera'

export default function App() {
  const tray = useSyncExternalStore(
    (cb) => storyStore.subscribe(cb),
    () => storyStore.tray,
  )
  const [me, setMe] = useState<IGUser>()
  const [openAt, setOpenAt] = useState<number | null>(null)
  const timeline = useTimeline()
  const [uploadMsg, setUploadMsg] = useState<string | null>(null)
  const [camera, setCamera] = useState(false)
  const [composing, setComposing] = useState<{ source: ComposeSource; draft?: ComposeDraft } | null>(null)
  const [drafts, setDrafts] = useState<ComposeDraft[]>([])
  const settings = useCreatorSettings()
  const people: Person[] = tray
    .filter((r) => r.user.pk !== me?.pk)
    .map((r) => ({ username: r.user.username, full_name: r.user.full_name, avatar: r.user.profile_pic_url }))

  // + opens the story camera; it hands a photo / Create gradient / Layout grid to the editor
  const openCamera = () => me && setCamera(true)

  const share = async (source: ComposeSource, compose: ComposeResult) => {
    if (!me) return
    setComposing(null)
    setCamera(false)
    const stage = (s: string) => setUploadMsg(s === 'uploading' ? 'Sharing to your story…' : s === 'processing' ? 'Finishing up…' : null)
    try {
      stage('uploading')
      // photo-type stickers (Photo, Cutouts, Frames, Photostrip) upload their picture first; the server inlines it
      const stickers = await Promise.all(
        (compose.creator.stickers ?? []).map(async (s) => {
          const f = compose.photo_files[s.id]
          if (!f) return s
          const { src: _src, ...rest } = s as CreatorSticker & { src?: string }
          return { ...rest, upload_id: await storyStore.uploadBytes(f) } as CreatorSticker
        }),
      )
      const { photo_files: _files, ...body } = compose
      const extra = { ...body, creator: { ...compose.creator, stickers } } as Record<string, unknown>
      if (source.kind === 'photo') {
        await storyStore.uploadStory(source.file, me.pk, stage, extra)
      } else if (source.kind === 'create') {
        await storyStore.publishStory({ ...extra, source: 'create' }, me.pk, stage)
      } else {
        const cells = await Promise.all(source.cells.map((c) => (c ? storyStore.uploadBytes(c) : Promise.resolve(''))))
        await storyStore.publishStory({ ...extra, source: 'layout', layout: source.layout, layout_cells: cells }, me.pk, stage)
      }
      setUploadMsg(`Shared to ${compose.close_friends ? 'Close Friends' : 'your story'}`)
    } catch (e) {
      setUploadMsg(`Couldn't share: ${(e as Error).message}`)
    } finally {
      window.setTimeout(() => setUploadMsg(null), 2600)
    }
  }

  useEffect(() => {
    storyStore.loadTray()
    apiGet<{ user: IGUser }>('/api/v1/accounts/current_user/').then(({ data }) => setMe(data.user))
    // Like the real web client: revalidate the tray when the tab regains focus.
    const onFocus = () => storyStore.loadTray()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])

  const close = useCallback(() => {
    setOpenAt(null)
    storyStore.flushSeen()
    storyStore.reorderAfterViewing()
  }, [])

  const openForUser = (userPk: number) => {
    const i = tray.findIndex((r) => r.user.pk === userPk)
    if (i >= 0) setOpenAt(i)
  }

  return (
    <div className="app">
      <Sidebar me={me} onCreate={openCamera} />
      <main className="center">
        <StoriesTray tray={tray} onOpen={setOpenAt} me={me} onCreate={openCamera} />
        <div className="feed">
          {timeline.map((m) => (
            <FeedPost
              key={m.id}
              media={m}
              reel={tray.find((r) => r.user.pk === m.user.pk)}
              onAvatar={() => openForUser(m.user.pk)}
            />
          ))}
        </div>
      </main>
      <RightRail me={me} />
      <MessagesPill />
      {openAt !== null && <StoryViewer startIndex={openAt} onClose={close} viewerPk={me?.pk} />}
      {camera && !composing && (
        <StoryCamera
          drafts={drafts}
          people={people}
          onClose={() => setCamera(false)}
          onCompose={(source) => setComposing({ source })}
          onOpenDraft={(d) => {
            setDrafts((l) => l.filter((x) => x !== d))
            setComposing({ source: d.source, draft: d })
          }}
        />
      )}
      {composing && (
        <StoryComposer
          key={composing.draft?.savedAt ?? 'new'}
          source={composing.source}
          draft={composing.draft}
          avatarUrl={me?.profile_pic_url}
          people={people}
          closeFriendsCount={settings.closeFriends.length}
          onCancel={() => setComposing(null)}
          onSaveDraft={(d) => setDrafts((l) => [...l, d])}
          onShare={(r) => share(composing.source, r)}
        />
      )}
      {uploadMsg && <div className="upload-toast">{uploadMsg}</div>}
    </div>
  )
}
