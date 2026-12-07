import { describe, expect, it } from 'vitest';
import { slugify, toMarkdown } from '../src/markdown.js';

/** The separator between a title and its author: an em dash (U+2014) between two spaces. */
const DASH = ' — ';

/** Every character the export escapes with a backslash (E7). */
const ESCAPED = ['\\', '`', '*', '_', '[', ']', '<', '>', '#', '|', '~', '&'];

describe('toMarkdown, the format', () => {
  it('writes the name as a heading, a blank line, then one line per book, ending with one newline', () => {
    const markdown = toMarkdown({
      name: 'Summer reads',
      books: [
        { title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin' },
        { title: 'Invisible Cities', author: 'Italo Calvino' },
      ],
    });

    expect(markdown).toBe(
      '# Summer reads\n\n' +
        `- *The Left Hand of Darkness*${DASH}Ursula K. Le Guin\n` +
        `- *Invisible Cities*${DASH}Italo Calvino\n`,
    );
  });

  it('keeps the books in the order it is given', () => {
    const markdown = toMarkdown({
      name: 'To read',
      books: [
        { title: 'Piranesi', author: 'Susanna Clarke' },
        { title: 'Invisible Cities', author: 'Italo Calvino' },
      ],
    });

    expect(markdown).toBe(
      '# To read\n\n' + `- *Piranesi*${DASH}Susanna Clarke\n` + `- *Invisible Cities*${DASH}Italo Calvino\n`,
    );
  });

  it('says an empty list has no books yet', () => {
    expect(toMarkdown({ name: 'Holidays', books: [] })).toBe('# Holidays\n\nThis list has no books yet.\n');
  });
});

describe('toMarkdown, escaping (E7)', () => {
  it('escapes the example of the criteria in the name, a title and an author', () => {
    const markdown = toMarkdown({
      name: '#1 *best*',
      books: [{ title: '[x](javascript:alert(1))', author: '<b>Me</b>' }],
    });

    expect(markdown).toBe(
      '# \\#1 \\*best\\*\n\n' + `- *\\[x\\](javascript:alert(1))*${DASH}\\<b\\>Me\\</b\\>\n`,
    );
  });

  it.each(ESCAPED)('puts a backslash before %s in the name, the title and the author', (char) => {
    const markdown = toMarkdown({
      name: `a${char}b`,
      books: [{ title: `c${char}d`, author: `e${char}f` }],
    });

    expect(markdown).toBe(`# a\\${char}b\n\n- *c\\${char}d*${DASH}e\\${char}f\n`);
  });

  it.each(['name', 'title', 'author'] as const)(
    'escapes every listed character of one string in the %s',
    (field) => {
      const raw = 'a\\b`c*d_e[f]g<h>i#j|k~l&m';
      const escaped = 'a\\\\b\\`c\\*d\\_e\\[f\\]g\\<h\\>i\\#j\\|k\\~l\\&m';
      const list = {
        name: field === 'name' ? raw : 'N',
        books: [{ title: field === 'title' ? raw : 'T', author: field === 'author' ? raw : 'A' }],
      };
      const expected = {
        name: field === 'name' ? escaped : 'N',
        title: field === 'title' ? escaped : 'T',
        author: field === 'author' ? escaped : 'A',
      };

      expect(toMarkdown(list)).toBe(`# ${expected.name}\n\n- *${expected.title}*${DASH}${expected.author}\n`);
    },
  );

  it('collapses every run of whitespace, \\r \\n \\t included, into one space in each field', () => {
    const markdown = toMarkdown({
      name: 'a\r\nb  \t c',
      books: [{ title: 'd\n\ne\tf', author: 'g \r h' }],
    });

    expect(markdown).toBe(`# a b c\n\n- *d e f*${DASH}g h\n`);
  });

  it('keeps one line per book when a title or an author holds a newline', () => {
    const markdown = toMarkdown({
      name: 'N',
      books: [
        { title: 'one\ntwo', author: 'x\ny' },
        { title: 'three', author: 'z' },
      ],
    });

    expect(markdown.split('\n')).toEqual(['# N', '', `- *one two*${DASH}x y`, `- *three*${DASH}z`, '']);
  });

  it('leaves every other character as it is', () => {
    const plain = 'Ursula K. Le Guin (1969)! "Q" \'s\' a-b+c=d: e/f? 50% @$^ {}, Été 読む本';

    const markdown = toMarkdown({ name: plain, books: [{ title: plain, author: plain }] });

    expect(markdown).toBe(`# ${plain}\n\n- *${plain}*${DASH}${plain}\n`);
  });
});

describe('slugify (E8)', () => {
  it.each([
    ['Summer reads', 'summer-reads'],
    ['Holidays', 'holidays'],
    ['Été 2026!', 'ete-2026'],
    ['a"b\r\nc', 'a-b-c'],
    ['ABC def', 'abc-def'],
    ['  --a  b--  ', 'a-b'],
    ['ﬁle Ｓｕｍ', 'file-sum'],
  ])('turns %j into %j', (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it.each([['読む本'], [''], ['!!!'], ['---'], ['   ']])(
    'falls back to "reading-list" when %j leaves nothing',
    (name) => {
      expect(slugify(name)).toBe('reading-list');
    },
  );

  it('cuts the slug at 60 characters', () => {
    expect(slugify('x'.repeat(61))).toBe('x'.repeat(60));
  });

  it('trims a dash left at the end by the cut', () => {
    expect(slugify(`${'x'.repeat(59)} y`)).toBe('x'.repeat(59));
  });

  it('gives only lowercase ASCII letters, digits and single inner dashes', () => {
    const slug = slugify('  Ça, c\'est "LE" livre — n°1 <script>?\r\n\t[x](y) ~&| ');

    expect(slug).toBe('ca-c-est-le-livre-n-1-script-x-y');
  });
});
