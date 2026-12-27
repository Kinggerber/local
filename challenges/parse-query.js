module.exports = {
  slug: 'parse-query',
  title: 'parseQuery(qs)',
  difficulty: 3,
  fnName: 'parseQuery',
  statement:
    'Напишите функцию parseQuery(qs), которая разбирает строку запроса URL в объект. ' +
    'Ведущий "?" необязателен, пары разделены "&", ключ и значение разделены первым "=". ' +
    'Ключи и значения декодируются: "+" это пробел, %XX как в decodeURIComponent. ' +
    'Ключ без "=" получает пустую строку. Повторяющийся ключ даёт массив значений в порядке появления. ' +
    'Пустые сегменты пропускаются. Любой ключ, включая "__proto__", сохраняется как обычное свойство.',
  tests: [
    { args: ['?a=1&b=2'], expected: { a: '1', b: '2' } },
    { args: ['a=1&a=2'], expected: { a: ['1', '2'] } },
    { args: ['q=hello+world%21'], expected: { q: 'hello world!' } },
    { args: [''], expected: {} },
  ],
  hidden: [
    { args: ['flag'], expected: { flag: '' } },
    { args: ['a=1&&b=2&'], expected: { a: '1', b: '2' } },
    { args: ['x=a=b'], expected: { x: 'a=b' } },
    { args: ['a=1&a=2&a=3'], expected: { a: ['1', '2', '3'] } },
    { args: ['k%20ey=v'], expected: { 'k ey': 'v' } },
    { args: ['__proto__=1'], expected: JSON.parse('{"__proto__":"1"}') },
  ],
  requirements: [
    ['массив', 'array', 'повтор'],
    ['декод', 'decode', 'процент', 'percent'],
    ['без "="', 'без =', 'пустую строку', 'empty string'],
    ['__proto__', 'прототип', 'prototype'],
  ],
  reference: `function parseQuery(qs) {
  const out = Object.create(null);
  const dec = (x) => decodeURIComponent(x.replace(/\\+/g, ' '));
  for (const seg of String(qs).replace(/^\\?/, '').split('&')) {
    if (!seg) continue;
    const i = seg.indexOf('=');
    const k = dec(i < 0 ? seg : seg.slice(0, i));
    const v = i < 0 ? '' : dec(seg.slice(i + 1));
    out[k] = k in out ? [].concat(out[k], v) : v;
  }
  return out;
}`,
  naive: `function parseQuery(qs) {
  const out = {};
  for (const pair of qs.replace('?', '').split('&')) {
    if (!pair) continue;
    const [k, v] = pair.split('=');
    const val = decodeURIComponent((v || '').replace(/\\+/g, ' '));
    out[k] = out[k] === undefined ? val : [].concat(out[k], val);
  }
  return out;
}`,
};
