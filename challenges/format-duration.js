module.exports = {
  slug: 'format-duration',
  title: 'formatDuration(seconds)',
  difficulty: 2,
  fnName: 'formatDuration',
  statement:
    'Напишите функцию formatDuration(seconds), которая возвращает длительность строкой вида "1 ч 2 мин 5 с". ' +
    'Части с нулём пропускаются, для 0 возвращается "0 с". Дробные секунды округляются вниз. ' +
    'Для отрицательного числа, NaN или не-числа функция бросает RangeError.',
  tests: [
    { args: [3725], expected: '1 ч 2 мин 5 с' },
    { args: [60], expected: '1 мин' },
    { args: [0], expected: '0 с' },
    { args: [59.9], expected: '59 с' },
  ],
  hidden: [
    { args: [3600], expected: '1 ч' },
    { args: [3601], expected: '1 ч 1 с' },
    { args: [86400], expected: '24 ч' },
    { args: [61.5], expected: '1 мин 1 с' },
    { args: [-1], throws: true },
    { args: ['10'], throws: true },
  ],
  requirements: [
    ['пропуск', 'нулев', 'с нулём', 'skip', 'omit'],
    ['вниз', 'округл', 'floor'],
    ['отрицат', 'negative', 'RangeError', 'ошибк'],
  ],
  reference: `function formatDuration(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    throw new RangeError('seconds must be a non-negative number');
  }
  let s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  s %= 3600;
  const m = Math.floor(s / 60);
  s %= 60;
  const parts = [];
  if (h) parts.push(h + ' ч');
  if (m) parts.push(m + ' мин');
  if (s || !parts.length) parts.push(s + ' с');
  return parts.join(' ');
}`,
  naive: `function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return [h && h + ' ч', m && m + ' мин', s + ' с'].filter(Boolean).join(' ');
}`,
};
