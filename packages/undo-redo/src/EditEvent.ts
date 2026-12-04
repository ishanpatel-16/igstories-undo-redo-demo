/**
 * Editor state made of immutable fields: an edit replaces a field's value instead of mutating it,
 * so comparing references is enough to tell what changed.
 */
export type EditDoc = Record<string, unknown>

/** How an edit is shown to the user, and which steps count as one edit. */
export type EditDescription = {
  /** For the buttons, e.g. "Move poll". */
  label: string
  /** Consecutive steps with the same key that arrive close together become one edit. */
  mergeKey?: string
}

export type DescribeEdit<D extends EditDoc> = (prev: D, next: D, changedKeys: (keyof D & string)[]) => EditDescription

type EditEventInit<D extends EditDoc> = EditDescription & {
  before: Partial<D>
  after: Partial<D>
  /** When the edit happened, in milliseconds. */
  at: number
}

const DEFAULT_LABEL = 'Edit'

/**
 * One reversible edit. It keeps only the fields that changed, with their values before and after,
 * so it can reverse any kind of edit without knowing what a sticker or a drawing is.
 */
export class EditEvent<D extends EditDoc = EditDoc> {
  readonly label: string
  readonly mergeKey?: string
  /** Old values of the changed fields: applying them undoes the edit. */
  readonly before: Partial<D>
  /** New values of the changed fields: applying them redoes the edit. */
  readonly after: Partial<D>
  readonly at: number

  constructor(init: EditEventInit<D>) {
    this.label = init.label
    this.mergeKey = init.mergeKey
    this.before = init.before
    this.after = init.after
    this.at = init.at
  }

  /** The edit that turns `prev` into `next`, or null when no field changed. */
  static between<D extends EditDoc>(prev: D, next: D, options: { describe?: DescribeEdit<D>; at: number }): EditEvent<D> | null {
    const changedKeys = (Object.keys(next) as (keyof D & string)[]).filter((key) => !Object.is(prev[key], next[key]))
    if (changedKeys.length === 0) return null

    const before: Partial<D> = {}
    const after: Partial<D> = {}
    for (const key of changedKeys) {
      before[key] = prev[key]
      after[key] = next[key]
    }
    const description = options.describe?.(prev, next, changedKeys) ?? { label: DEFAULT_LABEL }
    return new EditEvent({ ...description, before, after, at: options.at })
  }

  get changedKeys(): (keyof D & string)[] {
    return Object.keys(this.after) as (keyof D & string)[]
  }

  /** This edit followed by a later step of the same gesture, as one edit. */
  absorb(later: EditEvent<D>): EditEvent<D> {
    return new EditEvent({
      label: this.label,
      mergeKey: this.mergeKey,
      // The later step may change fields this one did not; their old values come from it.
      before: { ...later.before, ...this.before },
      after: { ...this.after, ...later.after },
      at: later.at,
    })
  }

  /** The same edit with no merge key, so no later step can be folded into it. */
  withoutMergeKey(): EditEvent<D> {
    return new EditEvent({ label: this.label, before: this.before, after: this.after, at: this.at })
  }
}
