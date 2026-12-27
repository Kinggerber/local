// Все задачи из этой папки. Порядок файлов не важен: в БД задачи синхронизируются по slug.
const fs = require('node:fs');

module.exports = fs
  .readdirSync(__dirname)
  .filter((f) => f.endsWith('.js') && f !== 'index.js')
  .sort()
  .map((f) => require('./' + f));
