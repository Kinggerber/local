module.exports = {
  slug: 'is-valid-ipv4',
  title: 'isValidIPv4(s)',
  difficulty: 1,
  fnName: 'isValidIPv4',
  statement:
    'Напишите функцию isValidIPv4(s), которая возвращает true, если строка является корректным IPv4-адресом, иначе false. ' +
    'Ровно четыре числа от 0 до 255 через точку, только цифры, без пробелов и знаков, ' +
    'ведущие нули запрещены (кроме самого числа 0).',
  tests: [
    { args: ['192.168.0.1'], expected: true },
    { args: ['256.1.1.1'], expected: false },
    { args: ['1.2.3'], expected: false },
    { args: ['0.0.0.0'], expected: true },
  ],
  hidden: [
    { args: ['01.2.3.4'], expected: false },
    { args: ['1..3.4'], expected: false },
    { args: ['1.2.3.4.'], expected: false },
    { args: [' 1.2.3.4'], expected: false },
    { args: ['1.2.3.+4'], expected: false },
    { args: ['255.255.255.255'], expected: true },
    { args: ['1e1.2.3.4'], expected: false },
  ],
  requirements: [
    ['ведущ', 'leading', 'нулями', 'нули'],
    ['пуст', 'empty', 'две точки'],
    ['только цифр', 'digits only', 'only digits', 'пробел', 'знак'],
  ],
  reference: `function isValidIPv4(s) {
  if (typeof s !== 'string') return false;
  const parts = s.split('.');
  return parts.length === 4 &&
    parts.every((p) => /^(0|[1-9][0-9]{0,2})$/.test(p) && Number(p) <= 255);
}`,
  naive: `function isValidIPv4(s) {
  const parts = s.split('.');
  return parts.length === 4 && parts.every((p) => Number(p) >= 0 && Number(p) <= 255);
}`,
};
