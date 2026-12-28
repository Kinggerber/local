#!/usr/bin/env python3
"""Перенос свежей «Формулы UZ» в Local: python3 tools/port-formula.py <скачанный index.html>
Пишет public/formula/index.html. Каждая правка должна найтись ровно один раз,
иначе скрипт останавливается (значит, в новой версии что-то поменялось — смотреть руками)."""
import sys
src = open(sys.argv[1], encoding='utf-8').read()
s = src
def rep(a, b):
    global s
    n = s.count(a)
    if n != 1:
        sys.exit(f'правка найдена {n} раз: {a[:80]!r}')
    s = s.replace(a, b)
import re
s, n = re.subn(r'<title>[^<]*</title>', '<title>Formula X — Local</title>', s, count=1)
assert n == 1
# Google Fonts убираем: внешних запросов в Local быть не должно
rep('<link rel="preconnect" href="https://fonts.googleapis.com">\n', '')
s, n = re.subn(r'<link href="https://fonts\.googleapis\.com/[^"]*" rel="stylesheet">\n', '', s)
assert n == 1, n
rep('</style>\n</head>', '.tolocal{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border:1px solid var(--line);border-radius:10px;color:var(--ink);text-decoration:none;font-weight:600}.tolocal:hover{background:#353a40}\n</style>\n<script src="/i18n.js"></script>\n<script src="/inworld.js"></script>\n</head>')
rep('    <button id="bPlan">План перекрытий</button>\n', '    <button id="bPlan">План перекрытий</button>\n    <a href="/" class="tolocal" id="bLocal">← В Local</a>\n')
rep('<script src="https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.min.js"></script>',
    '<!-- three.js r158 (MIT) — копия в Local: страница работает без внешних серверов -->\n<script src="/vendor/three/three.min.js"></script>')
rep('  for(const [name,x,z] of D.labels){', '  for(let [name,x,z] of D.labels){if(window.I18N)name=I18N.t(name); /* подписи на карте — на языке Local */')
rep('function poiLabel(n,x,z,y,big){const t=', 'function poiLabel(n,x,z,y,big){if(window.I18N)n=I18N.t(n);const t=')
# онлайн-гонка с друзьями: комнаты claude.ai заменяет сервер Local (public/formula/local-room.js, сообщения fr_*)
rep('<script src="/i18n.js"></script>\n', '<script src="/i18n.js"></script>\n<script src="/formula/local-room.js"></script>\n')
rep('Игрой нужно поделиться с ними через меню «Поделиться» в claude.ai: в комнату попадают те, кто открыл игру одновременно с вами.',
    'Друзья открывают Formula X в Local под своим аккаунтом и вводят этот код. Друзья видят только ник в игре, команду, болид на трассе и чат комнаты.')
rep("mpSay('Онлайн-гонка недоступна в этом окне: откройте игру на claude.ai под своей учётной записью.',true)", "mpSay('Нет связи с сервером Local. Обновите страницу.',true)")
rep("'Нет доступа к комнатам в этом окне.'", "(e.code==='full'?'В комнате уже 12 пилотов.':'Войдите в Local, чтобы гоняться с друзьями онлайн.')")
# общей таблицы рекордов и сохранения файлов claude.ai в Local нет — честно пишем об этом
rep("'Онлайн-таблица сейчас недоступна: она работает, когда игра открыта на claude.ai под вашей учётной записью.'", "'Онлайн-рекорды в Local пока не подключены: ваши лучшие круги хранятся на этом устройстве.'")
rep("'Онлайн-таблица недоступна в этом окне. Войдите в claude.ai, чтобы видеть рекорды других пилотов.'", "'Онлайн-рекорды в Local пока не подключены: ваши лучшие круги хранятся на этом устройстве.'")
# портал серии — отдельная страница claude.ai автора, в Local его нет: кнопки отправки гонок туда скрыты
rep('<button id="bPor">', '<button id="bPor" hidden style="display:none!important">')
rep('<button id="mpRPor" hidden>', '<button id="mpRPor" hidden style="display:none!important">')
rep('<button id="resPor">', '<button id="resPor" hidden style="display:none!important">')
s, n = re.subn(r"PORU='https://claude\.ai/artifact/\w+'", "PORU=''", s)
assert n == 1, n
bad = [u for u in re.findall(r'(?:src|href)="(https?://[^"]+)"', s) if 'openstreetmap.org' not in u]
if 'claude.ai' in s:
    sys.exit('в тексте осталось упоминание claude.ai: ' + s[s.find('claude.ai')-120:s.find('claude.ai')+40])
if bad:
    sys.exit('остались внешние ссылки: ' + ', '.join(bad))
open('public/formula/index.html', 'w', encoding='utf-8').write(s)
# данные трасс и парков лежат рядом со скачанной страницей — копируем новые и изменённые
import glob, os, shutil
for f in sorted(glob.glob(os.path.join(os.path.dirname(os.path.abspath(sys.argv[1])), '*.json'))):
    dst = 'public/formula/' + os.path.basename(f)
    if not os.path.exists(dst) or open(dst, 'rb').read() != open(f, 'rb').read():
        shutil.copyfile(f, dst); print('  данные:', os.path.basename(f))
print('ok', len(s))
