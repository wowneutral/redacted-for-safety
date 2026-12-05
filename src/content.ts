// Every word on the site lives here. Change it here, not in the components.
// Facts come from the RFS voice memo (Dec 2026). Nothing else is claimed.

export const ORG = {
  name: 'Redacted for Safety',
  short: 'RFS',
  line: 'Coaching and file cutting by debaters from small schools, for small schools.',
}

// Fill these in before the site goes live. While they are empty the site says
// "Contact details coming soon" instead of showing a broken link.
export const CONTACT: { email: string; formUrl: string; social: { label: string; url: string }[] } = {
  email: '',
  formUrl: '',
  social: [],
}

export const STORY = {
  tag: 'Small schools do better when they pool what they know',
  cite: 'Redacted for Safety, on why it started',
  // Each part is [text, highlighted?]. Highlighted parts read big, the rest reads small,
  // the way a cut card reads in round.
  body: [
    ['Big schools have older coaches with years in the activity. ', false],
    ['We came from small schools without them, ', true],
    ['so we couldn’t approach debate the way they could. ', false],
    ['We banded together instead. ', true],
    ['Everything RFS has done has been a group effort from the start, and ', false],
    ['all of us have come out of it better debaters.', true],
  ] as [string, boolean][],
  mission: 'High-quality work at a lower cost.',
}

export const SERVICES = [
  {
    key: 'coaching',
    name: 'Coaching',
    price: '$35',
    unit: 'an hour',
    text: 'Time with an RFS debater, billed by the hour.',
    lines: [] as { label: string; price: string }[],
  },
  {
    key: 'files',
    name: 'File cutting',
    price: '$75',
    unit: 'and up',
    text: 'We cut the cards and put them together as a file you can read in round.',
    lines: [
      { label: 'Case and extensions', price: '$75' },
      { label: 'Full file', price: '$125' },
    ],
  },
]

export const FOCUS = {
  title: 'What we teach',
  // names come straight from the coaches' bios
  items: [
    { t: 'High theory', d: 'Bataille, Deleuze, Heidegger, cybernetics, chronopolitics', img: 'hummingbird' },
    { t: 'Postmodernism', d: 'Baudrillard, Land, Lacan, Foucault, semiocapitalism, pataphysics', img: 'parrots' },
    { t: 'Phil', d: 'The Greeks, Kant, Hegel, Nietzsche, the continental pessimists', img: 'rose' },
    { t: 'Tricks', d: 'Logic, framework, skep in every flavor', img: 'bluejay' },
    { t: 'The K aff', d: 'Queer theory, identity Ks, pessimism', img: 'squirrels' },
    { t: 'Lay and traditional', d: 'Adapting to the judges on your own circuit', img: 'iris' },
  ],
}

// Bios are written from the RFS Bio's doc. A missing photo shows a plaster medallion instead.
export const TEAM: { name: string; role: string; photo?: string; bio: string }[] = [
  {
    name: 'Ennis',
    role: 'K and phil',
    photo: 'ennis',
    bio: 'Ennis is a freshman who also competes in philosophy outside of debate. He mostly debates the K and phil and specializes in high theory, with Bataille, Deleuze, Heidegger, disability theory, cybernetics, security, chronopolitics and anthropocentrism among what he has read. He has some experience with Afro and queer pessimism, teaches traditional and lay debate, reads and coaches tricks, and knows analytic philosophy well, mostly the philosophy of logic.',
  },
  {
    name: 'David',
    role: 'Phil and lay',
    bio: 'David earned a TOC bid by winning the North Allegheny Invitational. He is most excited to teach phil, especially the Greeks, Heidegger, Kant and the continental pessimists, and he also specializes in lay debate.',
  },
  {
    name: 'Elliott',
    role: 'Postmodern Ks and tricks',
    photo: 'elliott',
    bio: 'Elliott has read widely in Baudrillard, Deleuze, Land, Lacan, Foucault, Freud and Marx, along with theories of semiotics and the academy. He is best for postmodern and structural Ks like semiocapitalism, psychoanalysis, queer pessimism, biopolitics, dustism, accelerationism and pataphysics. He is the postmodernism director of philosophy at Dreyfoos Arts, knows Hegel, Kant, Heidegger, Locke, Hobbes, Nietzsche and every flavor of skep, and coaches tricks with a focus on logic and framework arguments.',
  },
  {
    name: 'Isaac',
    role: 'The K and the K aff',
    photo: 'isaac',
    bio: 'Isaac Dale (they/them) specializes in the K and the K aff, mainly queer theory, and is well versed in skep, wipeout, most identity and postmodern Ks, and lay debate. They qualified to TFA as a sophomore and have won several local tournaments going for these arguments.',
  },
  {
    name: 'Rishi',
    role: 'Policy style and traditional',
    photo: 'rishi',
    bio: 'Rishi Andhe is a rising sophomore who mostly goes for and coaches policy style arguments. As his school’s LD captain he gives lectures on progressive debate, and he specializes in teaching traditional debate. He knows lay debate, helps students adapt to their own circuits, can teach a starter K, and is moving into critical theory.',
  },
  {
    name: 'Nico',
    role: 'K and phil',
    photo: 'nico',
    bio: 'Nico is a sophomore who specializes in K and phil debate. As his school’s LD captain he doubled the size of the team and brought progressive LD to it. He mostly debates circuit and technical, won Florida LD novice states and has broken at several circuit tournaments. He has read Hegel, Marx, Edelman, Bataille, Baudrillard and Lacan closely and knows Heidegger, Kant and Nietzsche well.',
  },
  {
    name: 'Jayveer',
    role: 'Coach',
    photo: 'jayveer',
    bio: 'Bio on the way.',
  },
]

export const RECORD = {
  stats: [
    { n: '5', label: 'TOC bids this season', note: 'More on the way.' },
    { n: '15', label: 'students across several schools', note: 'Plus the core members of RFS.' },
  ],
  growing: 'We’re taking on new students fast.',
}

export const FAQ = [
  {
    q: 'Who runs RFS?',
    a: 'Students. Every member debates for a small school.',
  },
  {
    q: 'Who is it for?',
    a: 'Debaters at small schools who want the kind of help big programs get from their staff.',
  },
  {
    q: 'What is the difference between the two file options?',
    a: 'Case and extensions ($75) covers your case and the evidence to extend it. The full file ($125) is the complete file.',
  },
]

export const SITE_BY = 'Armaan Seth'
export const SITE_BY_URL = 'https://armaanseth.pages.dev/'

export const CREDITS =
  'Reliefs carved from public domain plates: John James Audubon, The Birds of America and The Viviparous Quadrupeds of North America; Pierre-Joseph Redouté, Les Roses and Les Liliacées.'
