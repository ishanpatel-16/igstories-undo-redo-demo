import { EditEvent } from '../src/EditEvent'
import { UndoRedoStack } from '../src/UndoRedoStack'

type Doc = { caption: string }

const typed = (from: string, to: string) =>
  new EditEvent<Doc>({ label: `Type ${to}`, before: { caption: from }, after: { caption: to }, at: 0 })

describe('UndoRedoStack', () => {
  it('starts with nothing to undo or redo', () => {
    const stack = new UndoRedoStack<Doc>()

    expect(stack.canUndo).toBe(false)
    expect(stack.canRedo).toBe(false)
    expect(stack.undo()).toBeUndefined()
    expect(stack.redo()).toBeUndefined()
  })

  it('undoes the newest edit first', () => {
    const stack = new UndoRedoStack<Doc>()
    stack.push(typed('', 'a'))
    stack.push(typed('a', 'ab'))

    expect(stack.undo()?.after).toEqual({ caption: 'ab' })
    expect(stack.undo()?.after).toEqual({ caption: 'a' })
    expect(stack.canUndo).toBe(false)
  })

  it('moves an undone edit to the redo stack and back', () => {
    const stack = new UndoRedoStack<Doc>()
    const edit = typed('', 'a')
    stack.push(edit)

    expect(stack.undo()).toBe(edit)
    expect(stack.nextRedo).toBe(edit)
    expect(stack.redo()).toBe(edit)
    expect(stack.nextUndo).toBe(edit)
    expect(stack.canRedo).toBe(false)
  })

  it('clears the redo stack when a new edit is pushed', () => {
    const stack = new UndoRedoStack<Doc>()
    stack.push(typed('', 'a'))
    stack.undo()
    stack.push(typed('', 'b'))

    expect(stack.canRedo).toBe(false)
  })

  it('drops the oldest edits past the limit', () => {
    const stack = new UndoRedoStack<Doc>({ limit: 2 })
    stack.push(typed('', 'a'))
    stack.push(typed('a', 'ab'))
    stack.push(typed('ab', 'abc'))

    expect(stack.undo()?.after).toEqual({ caption: 'abc' })
    expect(stack.undo()?.after).toEqual({ caption: 'ab' })
    expect(stack.canUndo).toBe(false)
  })

})
