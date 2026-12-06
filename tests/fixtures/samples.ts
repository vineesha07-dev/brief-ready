// Five publicly posted client requests (shortened excerpts) and the participant's own Round 1 labels.
// `inExcerpt` is false when the labelled point is not in the shortened text, so the engine cannot see it.
import type { Category, Status } from '../../src/types'

export interface SampleLabel {
  status: Status
  finding: string
  category: Category
  inExcerpt: boolean
}
export interface Sample {
  id: string
  request: string
  labels: SampleLabel[]
}

export const SAMPLES: Sample[] = [
  {
    id: "s1",
    request: "I am looking for an experienced UI/UX designer to redesign my existing website. The current site is outdated and underperforming. We want a fresh, modern design that strengthens our brand, works beautifully on mobile, and converts more visitors into leads and customers.",
    labels: [
      { status: "confirmed", finding: "Existing website redesign", category: "deliverable", inExcerpt: true },
      { status: "confirmed", finding: "Mobile-first responsive design", category: "features", inExcerpt: true },
      { status: "confirmed", finding: "Figma/design handoff", category: "platform", inExcerpt: false },
      { status: "unclear", finding: "Meaning of modern design", category: "style", inExcerpt: true },
      { status: "missing", finding: "Exact number of interior pages", category: "pages", inExcerpt: true },
      { status: "missing", finding: "Target conversion rate", category: "quality", inExcerpt: true },
      { status: "missing", finding: "Final deadline", category: "deadline", inExcerpt: true },
    ],
  },
  {
    id: "s2",
    request: "We are looking for an experienced web designer to build a brand-new, 10-to-12-page website for our business from the ground up. We want a completely fresh layout and do not want to carry over any design or content from our current site.",
    labels: [
      { status: "confirmed", finding: "10–12 pages", category: "pages", inExcerpt: true },
      { status: "confirmed", finding: "New website from scratch", category: "deliverable", inExcerpt: true },
      { status: "confirmed", finding: "Responsive design", category: "features", inExcerpt: false },
      { status: "confirmed", finding: "Contact form", category: "features", inExcerpt: false },
      { status: "unclear", finding: "Meaning of clean and modern", category: "style", inExcerpt: true },
      { status: "missing", finding: "Exact platform selection", category: "platform", inExcerpt: true },
      { status: "missing", finding: "Budget", category: "budget", inExcerpt: true },
      { status: "missing", finding: "Final deadline", category: "deadline", inExcerpt: true },
    ],
  },
  {
    id: "s3",
    request: "We currently have an existing company website built on Wix, and we are looking for an experienced website designer to redesign and improve it. The goal is to create a clean, modern, and user-friendly website that clearly showcases who we are, what we do, and the products we offer.",
    labels: [
      { status: "confirmed", finding: "Existing Wix website", category: "platform", inExcerpt: true },
      { status: "confirmed", finding: "Website redesign", category: "deliverable", inExcerpt: true },
      { status: "confirmed", finding: "Contact form", category: "features", inExcerpt: false },
      { status: "confirmed", finding: "Mobile optimization", category: "features", inExcerpt: false },
      { status: "unclear", finding: "Clean, modern and user-friendly", category: "style", inExcerpt: true },
      { status: "missing", finding: "Exact number of pages", category: "pages", inExcerpt: true },
      { status: "missing", finding: "Whether existing content will be retained", category: "content", inExcerpt: true },
      { status: "missing", finding: "Specific performance targets", category: "quality", inExcerpt: true },
    ],
  },
  {
    id: "s4",
    request: "Design and develop a professional 5-page website using WordPress and Elementor. I want a modern, visually impressive design with excellent layouts, typography, colour combinations, spacing, and user experience.",
    labels: [
      { status: "confirmed", finding: "5-page website", category: "pages", inExcerpt: true },
      { status: "confirmed", finding: "WordPress and Elementor", category: "platform", inExcerpt: true },
      { status: "confirmed", finding: "Desktop, tablet and mobile", category: "features", inExcerpt: false },
      { status: "confirmed", finding: "Smooth navigation", category: "features", inExcerpt: false },
      { status: "unclear", finding: "Visually impressive", category: "style", inExcerpt: true },
      { status: "missing", finding: "Exact page names", category: "pages", inExcerpt: true },
      { status: "missing", finding: "Revision limits", category: "approval", inExcerpt: true },
      { status: "missing", finding: "Completion date", category: "deadline", inExcerpt: true },
    ],
  },
  {
    id: "s5",
    request: "We are redesigning an existing professional-services website in Squarespace. The project is fully scoped, and the selected freelancer will receive a detailed build specification plus the available content and assets.",
    labels: [
      { status: "confirmed", finding: "Squarespace platform", category: "platform", inExcerpt: true },
      { status: "confirmed", finding: "Six named sections/pages", category: "pages", inExcerpt: false },
      { status: "confirmed", finding: "Responsive website", category: "features", inExcerpt: false },
      { status: "confirmed", finding: "Contact form with spam protection", category: "features", inExcerpt: false },
      { status: "confirmed", finding: "One-week completion target", category: "deadline", inExcerpt: false },
      { status: "unclear", finding: "Some initial content may not be available", category: "content", inExcerpt: false },
      { status: "missing", finding: "Exact delivery dates for outstanding content", category: "deadline", inExcerpt: true },
      { status: "missing", finding: "Final approval responsibility", category: "approval", inExcerpt: true },
    ],
  },
]
