// Задача батла. Поля:
//   tests    - открытые тесты: игроки видят их как примеры и подробный результат проверки
//   hidden   - скрытые: игроки видят только счёт. Защищают от кода «под примеры»
//   reference - эталон; test/challenges.js проверяет, что он проходит все тесты
//   naive    - типичное слабое решение; должно падать хотя бы на одном скрытом тесте
//   requirements - группы ключевых слов для Mock Coder: упомянуты все группы -> эталон, иначе naive
module.exports = {
  slug: 'slugify',
  title: 'slugify(str)',
  difficulty: 1,
  fnName: 'slugify',
  statement:
    'Напишите на JavaScript функцию slugify(str), которая превращает строку в URL-slug: ' +
    'нижний регистр, всё кроме латинских букв и цифр заменяется дефисом, ' +
    'повторные дефисы схлопываются, дефисы по краям убираются.',
  tests: [
    { args: ['Hello World'], expected: 'hello-world' },
    { args: ['  Hello   World  '], expected: 'hello-world' },
    { args: ['Hello, World!'], expected: 'hello-world' },
    { args: [''], expected: '' },
  ],
  hidden: [
    { args: ['a--b'], expected: 'a-b' },
    { args: ['Top 10 Tips (2026)'], expected: 'top-10-tips-2026' },
    { args: ['--Already-Slug--'], expected: 'already-slug' },
    { args: ['Café au lait'], expected: 'caf-au-lait' },
    { args: ['a_b.c/d'], expected: 'a-b-c-d' },
    { args: ['   '], expected: '' },
  ],
  requirements: [
    ['нижн', 'строчн', 'регистр', 'lower'],
    ['латин', 'букв', 'символ', 'alnum', 'letters'],
    ['повтор', 'схлоп', 'дубл', 'несколько', 'collapse'],
    ['края', 'краям', 'в начале', 'в конце', 'leading', 'trailing'],
  ],
  reference: `function slugify(str) {
  return String(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}`,
  naive: `function slugify(str) {
  return str.trim().toLowerCase().replace(/ +/g, '-');
}`,
};
