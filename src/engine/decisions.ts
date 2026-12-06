import type { Category, Impact } from '../types'

export type ProjectType = 'web' | 'app' | 'design' | 'media' | 'unknown'

export interface Decision {
  key: Category
  label: string
  impact: Impact
  /** Lower number = ask first. Used to rank questions of equal impact. */
  priority: number
  /** What the request leaves out, as a phrase: "The request does not say ...". */
  missing: string
  appliesTo: ProjectType[]
}

/** The fixed checklist of standard decisions. Missing items come from here, not from a model. */
export const DECISIONS: Decision[] = [
  { key: 'deliverable', label: 'Deliverable', impact: 'high', priority: 0, missing: 'what exactly should be made', appliesTo: ['web', 'app', 'design', 'media', 'unknown'] },
  { key: 'deadline', label: 'Deadline', impact: 'high', priority: 1, missing: 'when it must be done', appliesTo: ['web', 'app', 'design', 'media', 'unknown'] },
  { key: 'pages', label: 'Pages', impact: 'high', priority: 2, missing: 'how many pages are needed or which ones', appliesTo: ['web'] },
  { key: 'features', label: 'Required functions', impact: 'high', priority: 3, missing: 'what the product must let people do', appliesTo: ['web', 'app'] },
  { key: 'style', label: 'Style direction', impact: 'medium', priority: 4, missing: 'the style wanted or any examples to follow', appliesTo: ['web', 'app', 'design'] },
  { key: 'content', label: 'Text, images and branding', impact: 'medium', priority: 5, missing: 'who supplies the text, images and branding', appliesTo: ['web', 'app', 'design', 'media', 'unknown'] },
  { key: 'platform', label: 'Platform or tools', impact: 'medium', priority: 6, missing: 'which platform or tools to use', appliesTo: ['web', 'app'] },
  { key: 'approval', label: 'Definition of done', impact: 'medium', priority: 7, missing: 'who approves the work and what counts as done', appliesTo: ['web', 'app', 'design', 'media', 'unknown'] },
  { key: 'budget', label: 'Budget', impact: 'medium', priority: 8, missing: 'the budget', appliesTo: ['web', 'app', 'design', 'media', 'unknown'] },
]

/** Priority for categories that are not in the checklist (they only come from unclear wording). */
const EXTRA_PRIORITY: Partial<Record<Category, number>> = { quality: 9 }

export function decisionFor(key: Category): Decision | undefined {
  return DECISIONS.find((d) => d.key === key)
}

export function priorityOf(key: Category): number {
  return decisionFor(key)?.priority ?? EXTRA_PRIORITY[key] ?? 20
}

export function impactOf(key: Category): Impact {
  return decisionFor(key)?.impact ?? 'medium'
}

const EXAMPLES_OF: Record<ProjectType, string> = {
  web: 'sites',
  app: 'apps',
  design: 'designs',
  media: 'work',
  unknown: 'work',
}

/** The question to put to the client for a decision. Plain, one sentence. */
export function questionFor(key: Category, type: ProjectType): string {
  switch (key) {
    case 'deliverable': return 'What exactly should be delivered?'
    case 'deadline': return 'What is the deadline?'
    case 'pages': return 'Which pages do you need?'
    case 'features':
      return type === 'app' ? 'What should users be able to do in the app?' : 'What should visitors be able to do on the site?'
    case 'style': return `Do you have examples of ${EXAMPLES_OF[type]} you like?`
    case 'content': return 'Who will provide the text, images and branding?'
    case 'platform': return type === 'app' ? 'Which platform or tools should be used (iPhone, Android or both)?' : 'Which platform or tools should be used?'
    case 'approval': return 'Who approves the work, and what counts as done?'
    case 'budget': return 'What is the budget?'
    case 'quality': return 'What measurable result would count as success?'
    default: return 'Can you give more detail on this?'
  }
}

export function examplesWord(type: ProjectType): string {
  return EXAMPLES_OF[type]
}
