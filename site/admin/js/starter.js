// Suggested text for sections added after launch. When the saved content has
// none of a section, the admin panel fills it in as unsaved changes so the
// owner can review, edit and publish it. Nothing here goes live on its own.
// Career support lists promises: keep only what you will really do.
export const STARTER = {
  audience: {
    forYou: [
      'Support, NOC or helpdesk engineers who want to move into DevOps',
      'Manual or automation testers ready to work on pipelines and infrastructure',
      'Linux or Windows admins who want cloud and Kubernetes on their CV',
      'Developers who want to own deployments and production',
      'Final-year students and freshers who can give 10 to 12 hours a week',
    ],
    notForYou: [
      'You want a certificate without building anything',
      'You are looking for a job guarantee. Nobody honest can promise one',
      'You cannot give about 10 hours a week for six months',
      'You only want recorded videos. This is a live, hands-on program',
    ],
  },
  career: {
    intro: 'Exactly what we do to help you get the role. Nothing vague.',
    note: 'We do not promise placement. We promise the work above, for every student.',
    items: [
      ['briefcase', 'Resume and LinkedIn rewrite', 'Two review rounds that turn your RouteGo work into points recruiters understand.'],
      ['users', 'Three mock interviews', 'Technical rounds on Linux, AWS, Kubernetes and CI/CD, each with a written scorecard and what to fix.'],
      ['book-open', 'Interview question bank', 'Questions mapped to every module, so you always know what you can already answer.'],
      ['github', 'A portfolio you can show', 'A public GitHub repo, an architecture diagram, your postmortems and a recorded demo of RouteGo.'],
      ['message-circle', 'Job-search support after the course', 'Weekly calls for eight weeks: applications, referrals when we have them, and offer negotiation.'],
      ['award', 'Certification prep', 'Focused sessions for AWS Solutions Architect Associate and CKA after the matching modules.'],
    ].map(([icon, title, text]) => ({ icon, title, text })),
  },
  week: {
    items: [
      ['Mon to Thu', 'Live class, 7:00 to 8:30 PM', 'Concept first, then a live demo on RouteGo, then you try it while the trainer watches.'],
      ['Fri', 'Live lab review and doubts', 'Walk through your work, fix what broke and ask anything.'],
      ['Sat', 'Recorded lesson and guided lab', 'A short recorded lesson and a lab that adds this week\'s layer to your RouteGo.'],
      ['Sun', 'Incident drill', 'Something breaks on purpose. You find it, fix it and write a short postmortem.'],
    ].map(([day, title, text]) => ({ day, title, text })),
  },
};

const withIds = (list, uuid) => list.map((x) => ({ id: uuid(), ...(typeof x === 'string' ? { text: x } : x) }));

// Returns a copy of STARTER[key] with list ids, ready for content.json.
export function starterFor(key, uuid = () => crypto.randomUUID()) {
  const s = STARTER[key];
  if (key === 'audience') return { forYou: withIds(s.forYou, uuid), notForYou: withIds(s.notForYou, uuid) };
  if (key === 'career') return { intro: s.intro, note: s.note, items: withIds(s.items, uuid) };
  if (key === 'week') return { items: withIds(s.items, uuid) };
  return undefined;
}
