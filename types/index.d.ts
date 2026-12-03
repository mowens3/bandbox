/** One plugin's part of the band: its label, its text, and when that last went up */
export type Segment = {
  plugin: string
  label: string
  text: string
  /** When the text last changed, in milliseconds */
  at: number
  /** When it last went up (an uptick): 0 for never */
  upAt: number
}

/** Sawbuck's summary as its mod keeps it, the fields the band reads */
export type SawbuckSummary = {
  noRepo?: boolean
  repo?: string
  caught?: number
  latest?: { kind?: string; file?: string } | null
  active?: boolean
  armed?: boolean
  last?: string
  steer?: number | null
  repeat?: string
}

declare module 'claude-code' {
  interface PluginState {
    bandbox: {
      /** Each plugin's segment, by the plugin's name */
      segments: Record<string, Segment>
      /** The band's clock while a segment is green: a write draws the band again */
      tick: number
    }
    /** Sawbuck's own value, which bandbox only reads */
    'sawbuck-reins': { summary: SawbuckSummary | null }
  }
}
