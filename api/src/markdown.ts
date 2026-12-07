import type { SharedList } from './types.js';

/** The file name's stem when a list's name leaves no slug. */
const FALLBACK_SLUG = 'reading-list';

const SLUG_MAX = 60;

/** One line of text, safe in Markdown: whitespace runs become one space, Markdown characters are escaped. */
const inline = (value: string): string => value.replace(/\s+/g, ' ').replace(/[\\`*_[\]<>#|~&]/g, '\\$&');

/** A list as Markdown: its name as a heading, then one line per book, in the order given. */
export function toMarkdown(list: SharedList): string {
  const lines = list.books.map((b) => `- *${inline(b.title)}* — ${inline(b.author)}`);
  const body = lines.length > 0 ? lines.join('\n') : 'This list has no books yet.';
  return `# ${inline(list.name)}\n\n${body}\n`;
}

/** A list's name as a file name stem: lowercase ASCII letters, digits and single inner dashes. */
export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, SLUG_MAX)
    .replace(/^-+|-+$/g, '');
  return slug || FALLBACK_SLUG;
}
