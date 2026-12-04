import { EditRecorder } from '../src/EditRecorder'

type Doc = { x: number; caption: string }

const start: Doc = { x: 0, caption: '' }

/** A recorder on a fake clock that the test advances by hand. */
function setup() {
  let time = 0
  const recorder = new EditRecorder<Doc>(start, {
    now: () => time,
    describe: (_prev, _next, keys) => (keys.includes('x') ? { label: 'Move', mergeKey: 'move' } : { label: 'Type' }),
  })
  const advance = (ms: number) => {
    time += ms
  }
  return { recorder, advance }
}

describe('EditRecorder', () => {
  it('records a change as one edit', () => {
    const { recorder } = setup()

    expect(recorder.observe({ ...start, caption: 'hi' })).toBe(true)
    expect(recorder.stack.nextUndo?.label).toBe('Type')
  })

  it('ignores a snapshot with no changes', () => {
    const { recorder } = setup()

    expect(recorder.observe({ ...start })).toBe(false)
    expect(recorder.stack.canUndo).toBe(false)
  })

  it('records a whole gesture as one edit when it ends', () => {
    const { recorder } = setup()
    recorder.observe({ ...start, x: 10 }, true)
    recorder.observe({ ...start, x: 20 }, true)
    recorder.observe({ ...start, x: 30 })

    const edit = recorder.undo()
    expect(edit?.before).toEqual({ x: 0 })
    expect(edit?.after).toEqual({ x: 30 })
    expect(recorder.stack.canUndo).toBe(false)
  })

  it('keeps two quick gestures as two edits', () => {
    const { recorder, advance } = setup()
    recorder.observe({ ...start, x: 10 }, true)
    recorder.observe({ ...start, x: 10 })
    advance(10)
    recorder.observe({ ...start, x: 20 }, true)
    recorder.observe({ ...start, x: 20 })

    recorder.undo()
    expect(recorder.stack.canUndo).toBe(true)
  })

  it('does not record the state change that applying an undo causes', () => {
    const { recorder } = setup()
    const typed = { ...start, caption: 'hi' }
    recorder.observe(typed)

    const edit = recorder.undo()
    const restored = { ...typed, ...edit?.before }

    expect(recorder.observe(restored)).toBe(false)
    expect(recorder.stack.canRedo).toBe(true)
  })

  it('does not record the state change that applying a redo causes', () => {
    const { recorder } = setup()
    const typed = { ...start, caption: 'hi' }
    recorder.observe(typed)
    recorder.undo()
    recorder.observe({ ...typed, caption: '' })

    const edit = recorder.redo()

    expect(recorder.observe({ ...start, ...edit?.after })).toBe(false)
    expect(recorder.stack.canUndo).toBe(true)
  })
})
