import type { Category } from '../types'
import { examplesWord, questionFor, type ProjectType } from './decisions'
import { dropOverlaps, matchesOf, type Hit } from './hits'

type VagueCategory = Extract<Category, 'style' | 'features' | 'deadline' | 'quality' | 'budget'>

/** Words that sound specific but are not. Each belongs to the decision it leaves open. */
const LEXICON: { category: VagueCategory; source: string }[] = [
  {
    category: 'style',
    source:
      'modern|clean|sleek|stylish|elegant|attractive|beautiful|creative|fresh|polished|premium|trendy|contemporary|engaging|unique|' +
      'professional(?![\\w-])|visually[ -](?:impressive|appealing|stunning|striking)|eye-catching|stunning|user[- ]friendly|intuitive|' +
      'minimal(?:ist)?|nice(?:-looking)?|good[- ]looking',
  },
  {
    category: 'features',
    source: 'simple|basic|comprehensive|complete|etc|and so on|and more|various|several|a few',
  },
  {
    category: 'deadline',
    source:
      'quickly|quick|asap|as soon as possible|soon|urgent(?:ly)?|right away|immediately|tight deadline|short notice|' +
      'quick turnaround|fast turnaround|fast(?![\\s-]*(?:load|loading|perform|website|site))',
  },
  {
    category: 'budget',
    source: 'reasonabl[ey]|affordabl[ey]|low[- ]cost|cheap(?:ly)?|inexpensive|not too expensive|tight budget|flexible budget|budget[- ]friendly|within budget',
  },
  {
    category: 'quality',
    source:
      'optimi[sz]\\w+|high[- ]quality|top[- ]notch|world[- ]class|excellent|' +
      'convert(?:s|ed|ing)?\\b[^.!?\\n]{0,30}?\\b(?:visitors|users|customers|leads)\\b|conversions?|more leads|more sales|' +
      '(?:improv\\w+|boost\\w*|increas\\w+)\\s+(?:the\\s+)?(?:performance|traffic|engagement|sales|leads)',
  },
]

/** Text allowed between two vague words for them to count as one phrase: "clean, modern, and user-friendly". */
const JOINER = /^[\s,;&/]*(?:(?:and|or)[\s,;&/]*)?$/i

interface Raw {
  start: number
  end: number
  text: string
  category: VagueCategory
}

function statementFor(category: VagueCategory, text: string): { label: string; statement: string } {
  switch (category) {
    case 'style': return { label: 'Style direction', statement: `“${text}” is open to interpretation: no examples or details are given.` }
    case 'features': return { label: 'Scope', statement: `“${text}” does not say what is included.` }
    case 'deadline': return { label: 'Deadline', statement: `“${text}” is not a date or a timeframe.` }
    case 'budget': return { label: 'Budget', statement: `“${text}” is not an amount: no figure or range is given.` }
    case 'quality': return { label: 'Success measure', statement: `“${text}” is a goal with no measurable target.` }
  }
}

function questionForVague(category: VagueCategory, firstTerm: string, type: ProjectType): string {
  switch (category) {
    case 'style': return `Do you have examples of ${examplesWord(type)} you consider “${firstTerm.toLowerCase()}”?`
    case 'features': return `What exactly should be included? You wrote “${firstTerm.toLowerCase()}”.`
    case 'deadline': return questionFor('deadline', type)
    case 'budget': return 'What budget (an amount or a range) do you have in mind?'
    case 'quality':
      return /convert|conversion|leads|sales|traffic|engagement|performance/i.test(firstTerm)
        ? 'What measurable result would count as success (for example a conversion rate or number of leads)?'
        : `What does “${firstTerm.toLowerCase()}” mean here, and how will you judge it?`
  }
}

/** Find vague wording and group neighbouring words of the same kind into one phrase. */
export function findVague(request: string, type: ProjectType): Hit[] {
  const raw: Raw[] = []
  for (const { category, source } of LEXICON) {
    for (const m of matchesOf(new RegExp(`\\b(?:${source})(?![\\w])`, 'gi'), request)) {
      raw.push({ start: m.start, end: m.end, text: m.text, category })
    }
  }
  const kept = dropOverlaps(raw)

  const groups: Raw[][] = []
  for (const r of kept) {
    const lastGroup = groups[groups.length - 1]
    const prev = lastGroup?.[lastGroup.length - 1]
    if (prev && prev.category === r.category && JOINER.test(request.slice(prev.end, r.start))) {
      lastGroup.push(r)
    } else {
      groups.push([r])
    }
  }

  return groups.map((g): Hit => {
    const start = g[0].start
    const end = g[g.length - 1].end
    const text = request.slice(start, end) // exact wording, so the quote check always passes
    const category = g[0].category
    const { label, statement } = statementFor(category, text)
    return {
      category,
      status: 'unclear',
      label,
      statement,
      question: questionForVague(category, g[0].text, type),
      start,
      end,
      text,
    }
  })
}

