// What the admin panel edits, section by section. Field keys are paths into
// content.json; list fields are relative to each list item.
import { ytThumb } from './forms.js';

const text = (key, label, o = {}) => ({ type: 'text', key, label, ...o });
const url = (key, label, o = {}) => ({ type: 'url', key, label, ...o });
const area = (key, label, o = {}) => ({ type: 'textarea', key, label, wide: true, ...o });
const num = (key, label, o = {}) => ({ type: 'number', key, label, ...o });
const sw = (key, label, o = {}) => ({ type: 'switch', key, label, wide: true, ...o });
const check = (key, label, o = {}) => ({ type: 'check', key, label, ...o });
const lines = (key, label, o = {}) => ({ type: 'lines', key, label, wide: true, hint: 'One per line.', ...o });
const image = (key, label, o = {}) => ({ type: 'image', key, label, wide: true, hint: 'JPEG, PNG or WebP. Resized to 1600 px and converted to WebP before upload.', ...o });
const yt = (key, label, o = {}) => ({ type: 'youtube', key, label, wide: true, ...o });

export const SECTIONS = [
  {
    id: 'site', title: 'Site settings', icon: 'sliders', keys: ['site', 'announcement'],
    groups: [
      { title: 'Brand', fields: [text('site.brandName', 'Brand name', { required: true, max: 60 }), area('site.tagline', 'Tagline', { max: 300, rows: 2 })] },
      {
        title: 'WhatsApp', desc: 'Every "Join WhatsApp" button and the floating chat button use these links.',
        fields: [
          url('site.whatsappCommunityUrl', 'Community invite link', { placeholder: 'https://chat.whatsapp.com/…', wide: true }),
          url('site.whatsappChatUrl', 'Direct chat link', { placeholder: 'https://wa.me/91XXXXXXXXXX', wide: true }),
        ],
      },
      { title: 'Social links', desc: 'Leave a link empty to hide its icon.', fields: [url('site.social.youtube', 'YouTube'), url('site.social.linkedin', 'LinkedIn'), url('site.social.instagram', 'Instagram')] },
      {
        title: 'Pop-up updates', desc: 'A small card in the bottom-left corner on desktop. It only shows real items: student stories with a LinkedIn link, the next batch while its start date is ahead, and the sample class once its video is set.',
        fields: [sw('site.showPopups', 'Show pop-up updates', { defaultOn: true })],
      },
      {
        title: 'Announcement bar', desc: 'The thin bar at the very top of every page. Visitors can dismiss it; changing the text shows it to them again.',
        fields: [sw('announcement.enabled', 'Show the announcement bar'), text('announcement.text', 'Text', { max: 160, wide: true })],
      },
    ],
  },
  {
    id: 'hero', title: 'Hero and stats', icon: 'rocket', keys: ['hero', 'stats'],
    groups: [
      {
        title: 'Hero',
        fields: [
          text('hero.headline', 'Headline', { required: true, max: 140, wide: true, hint: 'Wrap one or two words in *asterisks* to show them in the brand gradient.' }),
          area('hero.subheadline', 'Subheadline', { max: 400, rows: 3 }),
          image('hero.trainerImage', 'Trainer photo (small card)', { hint: 'A square photo works best.' }),
        ],
      },
      {
        title: 'Stats', desc: 'Shown under the hero. Hide any stat you cannot back up.',
        list: {
          key: 'stats', noun: 'stat', max: 8,
          summary: (s) => [s.value, s.label].filter(Boolean).join(' · ') || 'New stat',
          create: () => ({ label: '', value: '' }),
          fields: [text('value', 'Number', { max: 20, hint: 'For example 174 or 4.9. Numbers count up on screen.' }), text('label', 'Label', { max: 60 })],
        },
      },
    ],
  },
  {
    id: 'why', title: 'Why NextGen', icon: 'zap', keys: ['comparison', 'features'],
    groups: [
      {
        title: 'The usual way', desc: 'Left column of the comparison.',
        list: { key: 'comparison.problems', noun: 'point', max: 12, summary: (i) => i.text || 'New point', create: () => ({ text: '' }), fields: [area('text', 'Text', { max: 300, rows: 2 })] },
      },
      {
        title: 'The NextGen way', desc: 'Right column of the comparison.',
        list: { key: 'comparison.solutions', noun: 'point', max: 12, summary: (i) => i.text || 'New point', create: () => ({ text: '' }), fields: [area('text', 'Text', { max: 300, rows: 2 })] },
      },
      {
        title: 'Feature cards', desc: 'The bento grid. The first card is shown large.',
        list: {
          key: 'features', noun: 'feature', max: 12, summary: (f) => f.title || 'New feature',
          create: () => ({ icon: 'zap', title: '', text: '' }),
          fields: [{ type: 'icon', key: 'icon', label: 'Icon' }, text('title', 'Title', { max: 120 }), area('text', 'Text', { max: 300, rows: 3 })],
        },
      },
    ],
  },
  {
    id: 'audience', title: 'Audience and career', icon: 'target', keys: ['audience', 'career'],
    groups: [
      {
        title: 'This is for you if', desc: 'Left column of "Who this is for".',
        list: { key: 'audience.forYou', noun: 'point', max: 10, summary: (i) => i.text || 'New point', create: () => ({ text: '' }), fields: [area('text', 'Text', { max: 300, rows: 2 })] },
      },
      {
        title: 'This is not for you if', desc: 'Right column. Saying who should not join builds trust and saves you sales calls.',
        list: { key: 'audience.notForYou', noun: 'point', max: 10, summary: (i) => i.text || 'New point', create: () => ({ text: '' }), fields: [area('text', 'Text', { max: 300, rows: 2 })] },
      },
      {
        title: 'Career support', desc: 'List only support you will really give to every student. These are promises.',
        fields: [area('career.intro', 'Intro', { max: 300, rows: 2 }), area('career.note', 'Note under the cards', { max: 300, rows: 2 })],
      },
      {
        title: 'Career support cards',
        list: {
          key: 'career.items', noun: 'card', max: 12, summary: (c) => c.title || 'New card',
          create: () => ({ icon: 'briefcase', title: '', text: '' }),
          fields: [{ type: 'icon', key: 'icon', label: 'Icon' }, text('title', 'Title', { max: 120 }), area('text', 'Text', { max: 300, rows: 3 })],
        },
      },
    ],
  },
  {
    id: 'project', title: 'Project and screenshots', icon: 'server', keys: ['project'],
    groups: [
      {
        title: 'Project',
        fields: [
          text('project.title', 'Title', { max: 120, wide: true }),
          area('project.description', 'Description', { rows: 6, max: 4000 }),
          image('project.architectureImage', 'Architecture diagram'),
          yt('project.demoVideoId', 'Demo video'),
        ],
      },
      {
        title: 'What you prove in class',
        list: {
          key: 'project.highlights', noun: 'highlight', max: 12, summary: (x) => x.title || 'New highlight',
          create: () => ({ title: '', text: '' }),
          fields: [text('title', 'Title', { max: 120, wide: true }), area('text', 'Text', { max: 300, rows: 2 })],
        },
      },
      {
        title: 'Screenshots', desc: 'Shown in a grid; visitors can open them full size.',
        list: {
          key: 'project.screenshots', noun: 'screenshot', max: 24, summary: (s) => s.caption || 'New screenshot', thumb: (s) => s.url,
          create: () => ({ url: '', caption: '' }),
          fields: [image('url', 'Image'), text('caption', 'Caption', { max: 160, wide: true })],
        },
      },
    ],
  },
  {
    id: 'batch', title: 'Batch', icon: 'calendar', keys: ['batch', 'week'],
    groups: [
      {
        title: 'Next batch', desc: 'The countdown and the "Next batch starts" badge appear only while the start date is in the future, and hide themselves after it.',
        fields: [
          text('batch.name', 'Batch name', { max: 120, wide: true }),
          { type: 'datetime', key: 'batch.startDate', label: 'Start date and time (India time)' },
          text('batch.timing', 'Timing', { max: 120, placeholder: '7:00 to 8:30 PM IST' }),
          text('batch.days', 'Days', { max: 120 }),
          text('batch.mode', 'Mode', { max: 120 }),
          num('batch.durationWeeks', 'Duration (weeks)', { min: 1, max: 520 }),
          num('batch.seatsTotal', 'Seat cap', { min: 1, max: 10000, hint: 'Leave empty to hide. Shown as a plain fact, e.g. "Capped at 30 students".' }),
          text('batch.fee', 'Fee', { max: 60, hint: 'Shown large in the batch card, e.g. ₹45,000. Leave empty to hide the fee.' }),
          text('batch.emi', 'EMI or payment plan', { max: 120, wide: true, hint: 'Optional, e.g. "3 instalments of ₹15,000". Only list plans you really offer.' }),
          area('batch.refundPolicy', 'Refund policy', { rows: 2, max: 300, hint: 'Optional, e.g. "Full refund if you leave within the first 2 weeks, no questions asked."' }),
          lines('batch.includes', 'What is included', { max: 20 }),
        ],
      },
      {
        title: 'A week in the course', desc: 'The weekly rhythm shown under the batch card. Hide this section by hiding every row.',
        list: {
          key: 'week.items', noun: 'row', max: 10, summary: (w) => [w.day, w.title].filter(Boolean).join(' · ') || 'New row',
          create: () => ({ day: '', title: '', text: '' }),
          fields: [text('day', 'Day(s)', { max: 40, placeholder: 'Mon to Thu' }), text('title', 'Title', { max: 120 }), area('text', 'Text', { max: 300, rows: 2 })],
        },
      },
    ],
  },
  {
    id: 'curriculum', title: 'Curriculum', icon: 'book-open', keys: ['curriculum'],
    groups: [
      {
        title: 'Modules',
        list: {
          key: 'curriculum', noun: 'module', max: 40,
          summary: (m) => `${m.module ? `M${m.module} · ` : ''}${m.title || 'New module'}`,
          create: (items) => ({ module: String(items.length).padStart(2, '0'), title: '', outcome: '', milestone: '', topics: [] }),
          fields: [
            text('module', 'Module number', { max: 10 }),
            text('title', 'Title', { required: true, max: 120 }),
            area('outcome', 'Outcome (what the student can do after)', { rows: 2, max: 600 }),
            area('milestone', 'RouteGo milestone', { rows: 2, max: 600 }),
            lines('topics', 'Topics', { max: 40, hint: 'One per line. The count is shown as the number of sessions.' }),
          ],
        },
      },
    ],
  },
  {
    id: 'videos', title: 'Videos', icon: 'video', keys: ['videos', 'sampleClass', 'playlistId'],
    groups: [
      {
        title: 'Sample class',
        fields: [text('sampleClass.title', 'Title', { max: 120, wide: true }), area('sampleClass.description', 'Description', { rows: 3, max: 1000 }), yt('sampleClass.videoId', 'Video')],
      },
      {
        title: 'Video library', desc: 'Shown on the Videos page, filterable by category. Featured videos come first.',
        list: {
          key: 'videos', noun: 'video', max: 100, summary: (v) => v.title || 'New video', thumb: (v) => ytThumb(v.videoId),
          create: () => ({ videoId: '', title: '', category: '', featured: false }),
          fields: [
            yt('videoId', 'YouTube link'),
            text('title', 'Title', { max: 120 }),
            text('category', 'Category', { max: 40, list: 'dl-categories', hint: 'For example Kubernetes, Terraform, AWS, CI/CD, Student Stories.' }),
            check('featured', 'Featured'),
          ],
        },
      },
      { title: 'Playlist', fields: [{ type: 'playlist', key: 'playlistId', label: 'YouTube playlist (optional)', wide: true, hint: 'Paste a playlist link to embed it at the bottom of the Videos page.' }] },
    ],
  },
  {
    id: 'testimonials', title: 'Testimonials', icon: 'quote', keys: ['testimonials'],
    groups: [
      {
        title: 'Testimonials', desc: 'Add a LinkedIn profile wherever the student agrees: it is shown as "Verified on LinkedIn".',
        list: {
          key: 'testimonials', noun: 'testimonial', max: 60,
          summary: (t) => [t.name || 'New testimonial', t.videoId ? '(video)' : ''].filter(Boolean).join(' '),
          thumb: (t) => t.photo || ytThumb(t.videoId),
          create: () => ({ name: '', role: '', company: '', photo: '', text: '', linkedinUrl: '', videoId: '' }),
          fields: [
            text('name', 'Name', { required: true, max: 80 }),
            text('role', 'Role', { max: 80 }),
            text('company', 'Company', { max: 80 }),
            url('linkedinUrl', 'LinkedIn profile', { placeholder: 'https://www.linkedin.com/in/…' }),
            area('text', 'Testimonial text', { rows: 4, max: 1200 }),
            image('photo', 'Photo', { hint: 'Optional. Without a photo, the initials are shown.' }),
            yt('videoId', 'Video testimonial (optional)'),
          ],
        },
      },
    ],
  },
  {
    id: 'faq', title: 'FAQ', icon: 'help', keys: ['faq'],
    groups: [
      {
        title: 'Questions',
        list: {
          key: 'faq', noun: 'question', max: 40, summary: (f) => f.q || 'New question',
          create: () => ({ q: '', a: '' }),
          fields: [text('q', 'Question', { required: true, max: 200, wide: true }), area('a', 'Answer', { required: true, rows: 4, max: 2000 })],
        },
      },
    ],
  },
  {
    id: 'trainer', title: 'Trainer', icon: 'user', keys: ['trainer'],
    groups: [
      {
        title: 'Profile',
        fields: [
          text('trainer.name', 'Name', { max: 80 }),
          text('trainer.role', 'Current role', { max: 120 }),
          area('trainer.bio', 'Bio', { rows: 6, max: 4000 }),
          image('trainer.photo', 'Photo', { hint: 'A square photo works best; it is shown in a circle.' }),
        ],
      },
      {
        title: 'Certifications', desc: 'Add a Credly or verification link where you have one.',
        list: {
          key: 'trainer.certifications', noun: 'certification', max: 12, summary: (c) => c.name || 'New certification',
          create: () => ({ name: '', url: '' }),
          fields: [text('name', 'Name', { max: 120, wide: true }), url('url', 'Credly or verification link', { wide: true })],
        },
      },
    ],
  },
];

// Error path from the API ("faq[2].q") -> section id
export function sectionForPath(path) {
  const top = String(path).split(/[.[]/)[0];
  return SECTIONS.find((s) => s.keys.includes(top))?.id || 'site';
}
