/** Design tokens for BriefReady: a "proofreading desk" look.
 *  Status colours always travel with a text label, never colour alone. */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        desk: '#EEF1F4',        // page background (cool grey)
        paper: '#FFFFFF',       // the "document" surface
        ink: { DEFAULT: '#16202C', soft: '#4A5666', faint: '#7A8594' },
        rule: '#D5DBE3',
        brand: { DEFAULT: '#1F4E79', dark: '#163A5A', tint: '#E3EDF7' },
        confirmed: { DEFAULT: '#0B6B5D', tint: '#D8F0EA', mark: '#B9E6DB' },
        unclear: { DEFAULT: '#9A5B00', tint: '#FCEBC8', mark: '#F9D98C' },
        missing: { DEFAULT: '#A3213B', tint: '#F9DCE2', mark: '#F2B8C4' },
      },
      fontFamily: {
        ui: ['"Instrument Sans Variable"', 'system-ui', 'sans-serif'],
        doc: ['"Newsreader Variable"', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
}
