#!/usr/bin/env python3
"""Перенос биржи Rocket (сессия «Частная биржа товаров и услуг») в Local: public/tools/mena/index.html.

python3 tools/port-rocket.py <скачанный index.html артефакта>

Правки Local поверх исходника (каждая должна найтись ровно один раз, иначе скрипт остановится):
- без Google Fonts и миниатюры артефакта; общее хранилище Local — /tools/tooldb.js (вместо window.claude);
- «← В Local» и выход на улицу из мира (/inworld.js);
- язык — общий с Local (pb_lang);
- в сделке записывается встречная заявка (mo) — сервер проверяет сделку по ней;
- при входе на общую биржу старые события не всплывают уведомлениями;
- бот-маркетмейкер в общем режиме двигает только позиции из общего хранилища;
- деньги — только внутренние кредиты: режим реальных денег в настройках скрыт (сервер его тоже не включит);
  закрытый раздел долей виден только владельцу биржи — открыть его участникам нельзя;
- ссылки на оценки Анализатора ведут на этот сервер Local, а не на артефакт.
"""
import glob
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = sys.argv[1]
s = open(src, encoding='utf-8').read()


def rep(a, b):
    global s
    n = s.count(a)
    if n != 1:
        sys.exit(f'не найдено ровно один раз ({n}): {a[:80]!r}')
    s = s.replace(a, b)


rep('<title>Rocket</title>', '<title>Rocket — Local</title>')
rep('<link rel="artifact-thumbnail" href="thumb.png">\n', '')
rep('<link rel="preconnect" href="https://fonts.googleapis.com">\n', '')
rep('<link href="https://fonts.googleapis.com/css2?family=Sofia+Sans+Condensed:wght@600;800&family=Instrument+Sans:wght@400;500;600&display=swap" rel="stylesheet">\n', '')
rep('</head>', '<style>.tolocal{display:inline-flex;align-items:center;white-space:nowrap;text-decoration:none}</style>\n<script src="/inworld.js"></script>\n</head>')
rep('<header>\n  <div class="logo">', '<header>\n  <a href="/" class="btn tolocal" id="bLocal">← В Local</a>\n  <div class="logo">')
# общее хранилище Local
rep('\n<script>\n', '\n<script src="/tools/tooldb.js" data-tool="mena"></script>\n<script>\n')
# язык Local
rep("function setLang(L){if(!['ru','uz','en'].includes(L))L='ru';",
    "function setLang(L){if(!['ru','uz','en'].includes(L))L='ru';try{localStorage.setItem('pb_lang',L)}catch(e){}")
rep("try{const v=JSON.parse(localStorage.getItem('mena')||'{}');",
    "try{const pl=localStorage.getItem('pb_lang');if(['ru','uz','en'].includes(pl)){const v=JSON.parse(localStorage.getItem('mena')||'{}');v.lang=pl;localStorage.setItem('mena',JSON.stringify(v))}}catch(e){}\n"
    "try{const v=JSON.parse(localStorage.getItem('mena')||'{}');")
rep('const I18D=[', 'const I18D=[["← В Local", "← Local\'ga", "← To Local"], ["← На улицу", "← Ko\'chaga", "← Outside"], ["Демо", "Demo", "Demo"], ["войдите в Local", "Local\'ga kiring", "sign in to Local"], [", чтобы торговать", ", savdo qilish uchun", " to trade"], ["В Local деньги биржи — только внутренние кредиты: режим реальных денег выключен, закрытый раздел долей виден только владельцу биржи.", "Local\'da birja pullari — faqat ichki kreditlar: haqiqiy pul rejimi o\'chirilgan, yopiq ulushlar bo\'limini faqat birja egasi ko\'radi.", "In Local the exchange uses internal credits only: real-money mode is off, and only the exchange owner sees the closed shares section."], ')
# сделка — против конкретной встречной заявки
rep('const t={id:uid(),sym,price:m.price,qty:q,buyer,seller,taker:S.me,ts:Date.now(),fee:feeOf(I?.cat,!!ro)};',
    'const t={id:uid(),sym,price:m.price,qty:q,buyer,seller,taker:S.me,ts:Date.now(),fee:feeOf(I?.cat,!!ro),...(m.virt?{}:{mo:m.id})};')
rep("const t={id:'auc-'+i.sym,sym:i.sym,price:a.best.price,qty:1,buyer:a.best.by,seller:i.by,taker:i.by,ts:Date.now(),",
    "const t={id:'auc-'+i.sym,sym:i.sym,price:a.best.price,qty:1,buyer:a.best.by,seller:i.by,taker:i.by,mo:a.best.id,ts:Date.now(),")
# без входа — демо и подсказка войти
rep('  if(!d)return;\n', '''  if(!d){$('#mode').innerHTML='Демо · <a href="/" style="color:inherit">войдите в Local</a>, чтобы торговать';return}\n''')
# при подключении к общей бирже старые сделки и события не всплывают уведомлениями
rep('  db=d;let got=0;', '  db=d;primed=false;let got=0;')
# бот-маркетмейкер в общем режиме двигает только позиции из общего хранилища (встроенные индексы там не лежат)
rep('function botTick(){const L=S.ins.filter(i=>!i.uniq);', 'function botTick(){const L=S.ins.filter(i=>!i.uniq&&!(db&&i.by===DEMO));')
# только кредиты
rep('<fieldset class="fac"><legend>Режим реальных денег</legend>',
    '<p class="mut" id="cLocal" style="margin:0">В Local деньги биржи — только внутренние кредиты: режим реальных денег выключен, закрытый раздел долей виден только владельцу биржи.</p><fieldset class="fac" hidden><legend>Режим реальных денег</legend>')
# закрытый раздел (доли, акции, индексы клубов) — только владельцу биржи, для просмотра; участникам его не открыть
rep('<label class="ck"><input id="ceq" type="checkbox"> Открыть раздел для всех участников</label>',
    '<input id="ceq" type="checkbox" hidden style="display:none!important">')
rep('Открывайте его только после консультации юриста и получения нужной лицензии.</p>',
    'В Local раздел виден только владельцу биржи; открыть его участникам нельзя.</p>')
rep("ROCKET_URL='https://claude.ai/artifact/AkG4XQfumnKzhyzsshh6qb';", "ROCKET_URL=location.origin+'/tools/mena/';")

# «Запуск» и проверка продавцов нужны только для реальных денег — в Local их нет.
# Заявка продавца хранила бы ФИО, ИНН и телефон; без реальных денег собирать их незачем.
rep("if(b){b.hidden=!ARB;b.textContent=lnT().b}", "if(b){b.hidden=true;b.textContent=lnT().b}")
rep("function kyBox(){const v=$('#selv');", "function kyBox(){return;/* Local: проверка продавцов не нужна — реальных денег нет */const v=$('#selv');")
rep("{let tries=0,subMe='',subAll=false;const t=setInterval(()=>{if(++tries>240)return clearInterval(t);",
    "{let tries=0,subMe='',subAll=false;const t=setInterval(()=>{if(++tries>0)return clearInterval(t);/* Local: заявок продавцов нет */")

for bad in ('fonts.googleapis', 'claude.ai/artifact', 'cdn.jsdelivr', 'unpkg.com'):
    if bad in s:
        sys.exit('остался внешний адрес: ' + bad)
# без входа страница считала гостя владельцем (настройки, закрытый раздел) — в Local гость только смотрит
rep('ARB=true;local();', 'ARB=false;local();')
# серверный режим Rocket (вход по телефону, пополнения, выплаты) включает только этот тег — в Local его быть не должно
if 'rocket-api' in s.split('</head>')[0]:
    sys.exit('в странице включён серверный режим Rocket (rocket-api) — в Local его не переносим')
dst = os.path.join(ROOT, 'public', 'tools', 'mena', 'index.html')
open(dst, 'w', encoding='utf-8').write(s)
print(dst, len(s.encode()) // 1024, 'КБ')
# фото машин и продуктов (Wikimedia Commons, Open Food Facts; авторы и лицензии подписаны на странице)
for f in sorted(glob.glob(os.path.join(os.path.dirname(os.path.abspath(src)), '*', '*.jpg'))):
    d = os.path.join(os.path.dirname(dst), os.path.basename(os.path.dirname(f)))
    os.makedirs(d, exist_ok=True)
    shutil.copyfile(f, os.path.join(d, os.path.basename(f)))

# машины, продукты и «разница цен» есть только в коде страницы — серверу нужны их тикеры и цена по часам,
# иначе он не примет сделку. Данные и формулы цены берём из страницы дословно.
def cut(a, b):
    i = s.index(a)
    assert s.count(a) == 1, a
    return s[i:s.index(b, i)].rstrip()
cat = [cut('const r2=n=>', ', r3='), cut('const hsh=s=>', '\n'), cut('const CARS=[', '\nconst CAR_T0'), cut('const CAR_T0=', '\n'),
       'const carCr=' + cut(',carCr=', '\n')[len(',carCr='):], cut('function carShare(', '\nfunction carHist('),
       cut('const FOOD=[', '\nconst FD_CAT'), cut('function foodAt(', '\nfunction foodHist('),
       cut('const SHELF=[', '\nconst SHT='), cut('function shPx(', '\n')]
cat = [x if x.endswith((';', '}')) else x + ';' for x in cat]
out = os.path.join(ROOT, 'mena-catalog.js')
open(out, 'w', encoding='utf8').write('''// СОЗДАНО tools/port-rocket.py из страницы Rocket — руками не править.
// Игровые позиции, которых нет в базе: машины, продукты и «разница цен». Цена — функция времени, одинаковая у всех.
/* eslint-disable */
''' + '\n'.join(cat) + '''
const ITEMS = new Map([
  ...CARS.map((c) => [c.s, { cat: 'Автомобили', px: (t) => carPx(c, t) }]),
  ...FOOD.map((c) => [c.s, { cat: 'Продукты', px: (t) => foodPx(c, t) }]),
  ...SHELF.map((c) => [c.s, { cat: 'Разница цен', px: (t) => shPx(c, t) }]),
]);
// позиция каталога в том же виде, что документ instruments
function item(sym, now = Date.now()) {
  const c = ITEMS.get(sym);
  return c ? { id: sym, sym, by: 'demo', cat: c.cat, p0: c.px(now / 1000), catalog: true } : null;
}
module.exports = { item, syms: [...ITEMS.keys()] };
''')
