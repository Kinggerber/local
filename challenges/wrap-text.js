module.exports = {
  slug: 'wrap-text',
  title: 'wrapText(text, width)',
  difficulty: 3,
  fnName: 'wrapText',
  statement:
    'Напишите функцию wrapText(text, width), которая разбивает текст на строки не длиннее width и возвращает массив строк. ' +
    'Слова разделены любыми пробельными символами (пробелы, переводы строк), лишние пробелы не сохраняются. ' +
    'Слова в строке через один пробел, слово не переносится, если помещается целиком. ' +
    'Слово длиннее width режется на куски по width символов. Пустой текст даёт пустой массив.',
  tests: [
    { args: ['the quick brown fox', 10], expected: ['the quick', 'brown fox'] },
    { args: ['a b c', 1], expected: ['a', 'b', 'c'] },
    { args: ['', 5], expected: [] },
    { args: ['hello', 5], expected: ['hello'] },
  ],
  hidden: [
    { args: ['  many   spaces  here ', 6], expected: ['many', 'spaces', 'here'] },
    { args: ['abcdefgh ij', 3], expected: ['abc', 'def', 'gh', 'ij'] },
    { args: ['supercalifragilistic', 5], expected: ['super', 'calif', 'ragil', 'istic'] },
    { args: ['one two three', 100], expected: ['one two three'] },
    { args: ['line\nbreak', 20], expected: ['line break'] },
  ],
  requirements: [
    ['пробельн', 'перевод', 'whitespace', 'лишние пробелы'],
    ['длиннее', 'режь', 'реж', 'куски', 'long word'],
    ['пуст', 'empty'],
  ],
  reference: `function wrapText(text, width) {
  const lines = [];
  let cur = '';
  for (let w of String(text).split(/\\s+/).filter(Boolean)) {
    while (w.length > width) {
      if (cur) { lines.push(cur); cur = ''; }
      lines.push(w.slice(0, width));
      w = w.slice(width);
    }
    if (!w) continue;
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= width) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}`,
  naive: `function wrapText(text, width) {
  if (!text) return [];
  const out = [];
  let line = '';
  for (const w of text.split(' ')) {
    const next = (line + ' ' + w).trim();
    if (next.length > width) { out.push(line); line = w; } else line = next;
  }
  out.push(line);
  return out;
}`,
};
