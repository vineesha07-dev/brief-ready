export interface Example {
  id: string
  title: string
  text: string
}

export const EXAMPLES: Example[] = [
  { id: 'quick', title: 'One-line website request', text: 'Build a modern website quickly.' },
  {
    id: 'wordpress',
    title: 'WordPress site with style wishes',
    text: 'Design and develop a professional 5-page website using WordPress and Elementor. I want a modern, visually impressive design with excellent layouts, typography, colour combinations, spacing, and user experience.',
  },
  {
    id: 'chat',
    title: 'Chat-style app request',
    text: 'hey need an app for my gym, members should book classes and pay online. launch before March 15th. budget around ₹80,000',
  },
]

export const THREAD_EXAMPLES: Example[] = [
  {
    id: 'whatsapp',
    title: 'WhatsApp chat (client changes their mind)',
    text: `12/03/2025, 10:15 - Messages and calls are end-to-end encrypted. No one outside of this chat can read them.
12/03/2025, 10:16 - Priya Nair: Hi! Are you free for a small project?
12/03/2025, 10:18 - You: Hi Priya, sure. Tell me more.
12/03/2025, 10:21 - Priya Nair: We need a modern website for our bakery. About 5 pages, with a contact form.
We want it ASAP.
12/03/2025, 10:24 - You: I can do 10 pages if you like, and a full online store.
12/03/2025, 10:31 - Priya Nair: <Media omitted>
12/03/2025, 18:02 - Priya Nair: Thought about it. Let's make it 8 pages instead, and we will provide the text and photos.
13/03/2025, 09:10 - Priya Nair: Please finish within 3 weeks. Budget is ₹40,000.`,
  },
  {
    id: 'email',
    title: 'Email thread (client changes their mind)',
    text: `Hi Dev,

Thanks for the quote. Please make it 8 pages, not 5, and we need it within 3 weeks.

Regards,
Sarah

On Tue, 4 Mar 2025 at 09:30, Dev Rao <dev@studio.in> wrote:
> Hi Sarah, happy to help. I can do 10 pages with a full online store.
> What budget do you have in mind?
>
> On Mon, 3 Mar 2025 at 18:05, Sarah Khan <sarah@bakery.in> wrote:
>> Hello, we need a modern website for our bakery, about 5 pages, with a contact form.
>> Our budget is around ₹40,000.`,
  },
  {
    id: 'separator',
    title: 'Pasted messages split by ---',
    text: `Hey, I need a logo for my new cafe, simple and clean.
---
Also a poster for the opening day, A3 size.
---
Opening is on 1 April. Can you do both by 20 March?`,
  },
]
