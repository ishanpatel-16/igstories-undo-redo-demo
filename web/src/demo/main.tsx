// Standalone story editor for the write-up page: no backend, nothing is posted.
// It opens on a sample photo story so there is something to move, delete and undo straight away.
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import '../creator/creator.css'
import './demo.css'
import { defaultSticker } from '../creator/creatorData'
import { StoryComposer, type ComposeDraft, type ComposeSource } from '../components/StoryComposer'
import skylineUrl from './skyline.jpg'

function sample(source: ComposeSource): ComposeDraft {
  return {
    source,
    stickers: [
      defaultSticker({ kind: 'text', text: 'Drag me, then undo', font: 'classic', color: '#ffffff', align: 'center', bg: 'none', effect: 'none', animate: false, size: 8 }, 0.5, 0.2),
      defaultSticker({ kind: 'poll', question: 'Weekend plans?', options: ['Beach', 'Sleep'] }, 0.5, 0.74),
      defaultSticker({ kind: 'emoji', emoji: '🌅' }, 0.22, 0.42),
    ],
    links: [],
    drawings: [],
    caption: '',
    photoFiles: {},
    savedAt: Date.now(),
  }
}

function Demo() {
  const [run, setRun] = useState(0)
  const [note, setNote] = useState<string | null>(null)
  const [source, setSource] = useState<ComposeSource | null>(null)
  useEffect(() => {
    fetch(skylineUrl)
      .then((r) => r.blob())
      .then((b) => setSource({ kind: 'photo', file: new File([b], 'skyline.jpg', { type: 'image/jpeg' }) }))
  }, [])
  const restart = (msg: string) => {
    setNote(msg)
    setRun((n) => n + 1)
    window.setTimeout(() => setNote(null), 1800)
  }
  if (!source) return null
  return (
    <>
      <StoryComposer
        key={run}
        source={source}
        draft={sample(source)}
        onCancel={() => restart('Reset to the sample story')}
        onShare={() => restart('Demo only: nothing was posted')}
      />
      {note && <div className="demo-note" role="status">{note}</div>}
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
)
