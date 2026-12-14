import type { Status } from '../types'

/** Status is always shown with a word and a glyph as well as colour. */
export const STATUS: Record<
  Status,
  { word: string; glyph: string; text: string; bar: string; heading: string; blurb: string }
> = {
  confirmed: {
    word: 'Confirmed',
    glyph: '✓',
    text: 'text-confirmed',
    bar: 'border-l-confirmed',
    heading: 'Confirmed',
    blurb: 'Stated in the request, quoted in the client’s own words.',
  },
  unclear: {
    word: 'Unclear',
    glyph: '~',
    text: 'text-unclear',
    bar: 'border-l-unclear',
    heading: 'Unclear',
    blurb: 'Said, but open to interpretation. Needs the client’s answer.',
  },
  missing: {
    word: 'Missing',
    glyph: '?',
    text: 'text-missing',
    bar: 'border-l-missing',
    heading: 'Missing',
    blurb: 'Not mentioned in the request at all.',
  },
}

export const IMPACT_WORD = { high: 'High impact', medium: 'Medium impact', low: 'Low impact' } as const
