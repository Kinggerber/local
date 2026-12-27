#!/usr/bin/env python3
"""Словари интерфейса Local: tools/i18n-*.tsv (русский \t узбекский \t английский) → public/i18n/uz.json, en.json.
Ключ — русская строка без эмодзи и знаков по краям (их i18n.js сохраняет сам).
Строки «re:...» — шаблоны с числами: {0}, {1} подставляются из групп."""
import glob, json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATTERNS = [  # русский шаблон, узбекский, английский
    (r'(Доброе утро|Добрый день|Добрый вечер|Доброй ночи), (.+?)!?', '{0}, {1}', '{0}, {1}'),
    (r'Совет дня: (.+?)\.?', 'Kun maslahati: {0}', 'Tip of the day: {0}'),
    (r'(\d+) / (\d+) опыта', '{0} / {1} tajriba', '{0} / {1} XP'),
    (r'дней подряд: (\d+)', 'ketma-ket kunlar: {0}', 'day streak: {0}'),
    (r'побед подряд: (\d+)', "ketma-ket g'alabalar: {0}", 'win streak: {0}'),
    (r'рейтинг (\d+)', 'reyting {0}', 'rating {0}'),
    (r'батлов (\d+)', 'battllar: {0}', 'battles: {0}'),
    (r'вклад (\d+)', 'hissa: {0}', 'contribution: {0}'),
    (r'до лиги «(.+)» (\d+) очков', '«{0}» ligasigacha {1} ochko', '{1} points to the “{0}” league'),
    (r'новичок: ещё (\d+) батлов в группе новичков', "yangi o'yinchi: yangilar guruhida yana {0} ta battl", 'rookie: {0} more battles in the rookie group'),
    (r'Тариф (\w+): тренировок (\d+) в день([^.]*)', 'Tarif {0}: kuniga {1} ta mashq{2}', 'Plan {0}: {1} practice sessions a day{2}'),
    (r'Тариф (\w+): тренировок без лимита([^.]*)', 'Tarif {0}: cheklovsiz mashq{1}', 'Plan {0}: unlimited practice{1}'),
    (r'Уровень (\d+)', '{0}-daraja', 'Level {0}'),
    (r'(\d+) мин назад', '{0} daqiqa oldin', '{0} min ago'),
    (r'(\d+) ч назад', '{0} soat oldin', '{0} h ago'),
    (r'(\d+) дн\. назад', '{0} kun oldin', '{0} days ago'),
    (r'(\d+) (января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)', '{0}-{1}', '{1} {0}'),
    (r'([\d.,]+) км', '{0} km', '{0} km'),
    (r'(\d+) (участник|участника|участников)', '{0} ishtirokchi', '{0} members'),
    (r'(\d+) (подписчик|подписчика|подписчиков)', '{0} obunachi', '{0} subscribers'),
    (r'(\d+) (комментарий|комментария|комментариев)', '{0} izoh', '{0} comments'),
    (r'(\d+) (сообщение|сообщения|сообщений)', '{0} xabar', '{0} messages'),
    # Базар «Мена»
    (r'([\d\s.,]+) (тыс|млн) кр', '{0} {1} kr.', '{0}{1} cr'),
    (r'спред ([\d\s.,]+)', 'spred {0}', 'spread {0}'),
    (r'(Купить|Продать) ([A-Z0-9]+)', '{1}: {0}', '{0} {1}'),
    (r'У каждого участника на старте ([\d\s.,]+) кр', 'Har bir ishtirokchida startda {0} kr.', 'Every participant starts with {0} cr'),
    (r'([\d\s.,]+) (шт|кг|т|м²|час|л|км|слов) по ([\d\s.,]+) кр', '{0} {1} × {2} kr.', '{0} {1} × {2} cr'),
    (r'(.+)  О (\S+)  М (\S+)  Н (\S+)  З (\S+)', '{0}  O {1}  Max {2}  Min {3}  Y {4}', '{0}  O {1}  H {2}  L {3}  C {4}'),
    (r'Ваша заявка исполнена: (.+)', 'Buyurtmangiz bajarildi: {0}', 'Your order was filled: {0}'),
    (r'Заявка выставлена в стакан: (.+)', 'Buyurtma kitobga qo\'yildi: {0}', 'Order placed in the book: {0}'),
    (r'Не хватает денег: доступно (.+)', 'Pul yetarli emas: mavjud {0}', 'Not enough money: {0} available'),
    (r'1 кр\. = (.+) (сум|₽)', '1 kr. = {0} {1}', '1 cr = {0} {1}'),
    (r'([\d\s.,]+) кр', '{0} kr', '{0} cr'),
    (r'(\d+(?:[.,]\d+)?)% за 24 ч', '24 soatda {0}%', '{0}% in 24h'),
    (r'Демо · (.+)', 'Demo · {0}', 'Demo · {0}'),
    (r'пополнено владельцем: (.+)', "egasi to'ldirdi: {0}", 'topped up by the owner: {0}'),
    (r'Решение: (.+)', 'Qaror: {0}', 'Decision: {0}'),
    # «Формула UZ»
    (r'мотор (.+?), 1,6 л V6 турбо-гибрид, (\d+) л\. с\. \+ 160 л\. с\. от электромотора\. (.+)', '{0} motori, 1,6 l V6 turbo-gibrid, {1} o.k. + elektromotordan 160 o.k. {2}', '{0} engine, 1.6 l V6 turbo hybrid, {1} hp + 160 hp from the electric motor. {2}'),
    (r'трасса: (.+)', 'trassa: {0}', 'track: {0}'),
    (r'Болид (\S+), вид сверху', "{0} bolidi, yuqoridan ko'rinish", '{0} car, top view'),
    (r'Круг ([\d,]+) км по парку «(.+)» \((.+)\)\. Ориентиры на круге: (.+)', "{1} bog'i bo'ylab {0} km aylana ({2}). Aylanadagi mo'ljallar: {3}", 'A {0} km lap of {1} ({2}). Landmarks on the lap: {3}'),
    (r'Круг ([\d,]+) км по парку «(.+)» \((.+)\)', "{1} bog'i bo'ylab {0} km aylana ({2})", 'A {0} km lap of {1} ({2})'),
    # квалификация
    (r'Квалификация: (\d+:\d\d)', 'Saralash: {0}', 'Qualifying: {0}'),
    (r'осталось (\d+:\d\d)', 'qoldi {0}', '{0} left'),
    (r'лучший (\d[\d:.]*)( · круг аннулируется)?', 'eng yaxshi {0}', 'best {0}'),
    (r'ВЫ · P(\d+)', 'SIZ · P{0}', 'YOU · P{0}'),
    (r'Квалификация окончена, ты стартуешь P(\d+)\.', 'Saralash tugadi, sen P{0} dan start olasan.', 'Qualifying is over, you start P{0}.'),
    (r'(.+) · вы стартуете (\d+)-м · ваши круги: (\d+)', '{0} · siz {1}-bo\'lib start olasiz · aylanalaringiz: {2}', '{0} · you start P{1} · your laps: {2}'),
    (r'(.+) · вы на поуле! · ваши круги: (\d+)', '{0} · siz poulda! · aylanalaringiz: {1}', '{0} · you\'re on pole! · your laps: {1}'),
    (r'Штраф \+(\d+) с', 'Jarima +{0} s', 'Penalty +{0} s'),
    (r'Квалификация, у тебя (\d+) минуты?\. Мягкие шины, бак почти пустой — выжми всё на быстром круге\.', "Saralash, senda {0} daqiqa bor. Yumshoq shinalar, bak deyarli bo'sh — tez aylanada hammasini ber.", 'Qualifying, you have {0} minutes. Soft tyres, almost no fuel — give it everything on the flying lap.'),
    (r'Квалификация окончена, ты стартуешь P(\d+)\.', 'Saralash tugadi, sen P{0} dan start olasan.', 'Qualifying is over, you start P{0}.'),
    # онлайн-гонка с друзьями: строки состояния комнаты
    (r'Все на трассе «([^«»]+)»\. Можно стартовать\. Погода гонки: (.+) \(меняется кнопкой «Погода» на трассе или в меню\)\.', "Hamma «{0}» trassasida. Start berish mumkin. Poyga ob-havosi: {1} (trassada yoki menyuda «Ob-havo» tugmasi bilan o'zgaradi).", 'Everyone is on «{0}». You can start. Race weather: {1} (change it with the Weather button on track or in the menu).'),
    (r'Погода гонки: (.+) \(меняется кнопкой «Погода» на трассе или в меню\)\.', "Poyga ob-havosi: {0} (trassada yoki menyuda «Ob-havo» tugmasi bilan o'zgaradi).", 'Race weather: {0} (change it with the Weather button on track or in the menu).'),
    (r'Погода гонки: (.+)', 'Poyga ob-havosi: {0}', 'Race weather: {0}'),
    (r'Входим в комнату «([^«»]+)»…', '«{0}» xonasiga kirmoqdamiz…', 'Joining room «{0}»…'),
    (r'([^·]+) · ([^·]+)', '{0} · {1}', '{0} · {1}'),
    # редактор шлема, ливреи и комбинезона
    (r'Добавить: (.+)', "Qo'shish: {0}", 'Add: {0}'),
    (r'Баланс: (.+?) кр\. Модели, визоры и часть рисунков покупаются за кредиты, остальное бесплатно\.', "Balans: {0} kr. Modellar, vizorlar va naqshlarning bir qismi kreditlarga sotib olinadi, qolgani bepul.", 'Balance: {0} cr. Models, visors and some patterns cost credits; the rest is free.'),
    (r'Шлем в выбранной раскраске; перетаскивайте, чтобы повернуть', "Tanlangan bo'yoqdagi dubulg'a; aylantirish uchun torting", 'The helmet in the chosen paint; drag to rotate'),
    (r'Баланс: ([\d  ]+) кр\. (.+)', 'Balans: {0} kr. {1}', 'Balance: {0} cr. {1}'),
    (r'Баланс: ([\d  ]+) кр\.', 'Balans: {0} kr.', 'Balance: {0} cr.'),
    (r'(\d+) из (\d+)', '{1} tadan {0}', '{0} of {1}'),
    (r'Гонка на (\d+) кругов — ждите огни', '{0} aylanali poyga — chiroqlarni kuting', '{0}-lap race — wait for the lights'),
    (r'Ваш бокс через (\d+) м — остановитесь у жёлтой рамки', "Boksingizgacha {0} m — sariq ramka oldida to'xtang", 'Your box in {0} m — stop at the yellow frame'),
    (r'Инженер: круг (.+)', 'Muhandis: aylana {0}', 'Engineer: lap {0}'),
    (r'Лучший круг (\d.*)', 'Eng yaxshi aylana {0}', 'Best lap {0}'),
    (r'Круг (\d[\d:.]*)', 'Aylana {0}', 'Lap {0}'),
    (r'Пит-стоп ([\d.]+) с', 'Pit-stop {0} s', 'Pit stop {0} s'),
    (r'(мягкие|средние|жёсткие|промежуточные) шины', 'shinalar: {0}', '{0} tyres'),
    (r'Контакт с (.+)', "{0} bilan to'qnashuv", 'Contact with {0}'),
    (r'Режим мотора: (.+)', 'Motor rejimi: {0}', 'Engine mode: {0}'),
    (r'Формула UZ · этап (\d+): (.+)', 'Formula UZ · {0}-bosqich: {1}', 'Formula UZ · round {0}: {1}'),
    (r'На старт этапа (\d+) →', '{0}-bosqich startiga →', 'To the start of round {0} →'),
    (r'Старт этапа (\d+) →', '{0}-bosqich starti →', 'Start round {0} →'),
    (r'Финиш: (\d+)-е место', "Finish: {0}-o'rin", 'Finish: place {0}'),
    (r'(\d+) (круг|круга|кругов)', '{0} aylana', '{0} laps'),
    (r'время (.+)', 'vaqt {0}', 'time {0}'),
    (r'пит-стопов: (\d+)', 'pit-stoplar: {0}', 'pit stops: {0}'),
    (r'Ваша команда: (.+)', 'Jamoangiz: {0}', 'Your team: {0}'),
    (r'Этап (\d+) из (\d+): (.+)', '{1} tadan {0}-bosqich: {2}', 'Round {0} of {1}: {2}'),
    (r'Выступать за (.+)', '{0} uchun chiqish', 'Race for {0}'),
    (r'Пилоты: (.+)', 'Uchuvchilar: {0}', 'Drivers: {0}'),
    (r'(.+) #(\d+)', '{0} #{1}', '{0} #{1}'),
    (r'Вы #(\d+)', 'Siz #{0}', 'You #{0}'),
    (r'хватит на ([\d,.]+) из (\d+) кругов', '{1} aylanadan {0} ga yetadi', 'enough for {0} of {1} laps'),
    (r'авто: ([\d.,]+) кг', 'avto: {0} kg', 'auto: {0} kg'),
    (r'\+([\d.,]+) кр', '+{0} ayl.', '+{0} laps'),
    (r'0 — авто \(нужно на (\d+) кр\. \+ 8%\)', '0 — avto ({0} ayl. + 8% kerak)', '0 — auto (needs {0} laps + 8%)'),
    (r'([\d.,]+) круга', '{0} aylana', '{0} laps'),
    (r'(\d+)% вперёд', '{0}% oldinga', '{0}% front'),
    (r'([\d.,]+) кг', '{0} kg', '{0} kg'),
    (r'≈([\d\s]+) л\.с\.', '≈{0} o.k.', '≈{0} hp'),
    (r'(.+) и в тоннеле × (\d+)', '{0} va tunnelda × {1}', '{0} and in the tunnel × {1}'),
    (r'(.+?)\. (Здесь — круги этой сессии .+)', '{0}. {1}', '{0}. {1}'),
    (r'шины (\d+)″', 'shinalar {0}″', '{0}″ tyres'),
    (r'Расчётный оптимум модели · (.+)', 'Modelning hisoblangan optimumi · {0}', "Model's calculated optimum · {0}"),
    (r'(\d+) за каждый чистый круг в свободной езде\.', 'erkin haydashda har bir toza aylana uchun {0}.', '{0} for each clean lap in free drive.'),
    (r'([\d.,]+) мм', '{0} mm', '{0} mm'),
    (r'([\d.,]+) км/ч', '{0} km/soat', '{0} km/h'),
    (r'(.+) × (\d+)', '{0} × {1}', '{0} × {1}'),
    (r'Сезон завершён — (.+)', 'Mavsum tugadi — {0}', 'Season over — {0}'),
    (r'Предлагаемый мост: (.+)', "Taklif etilayotgan ko'prik: {0}", 'Proposed bridge: {0}'),
    (r'Эвакуатор Э(\d+)', 'Evakuator E{0}', 'Recovery truck R{0}'),
    (r'Кран К(\d+)', 'Kran K{0}', 'Crane C{0}'),
    (r'П(\d+)', 'P{0}', 'P{0}'),
    (r'К(\d+)', 'K{0}', 'C{0}'),
    (r'Э(\d+)', 'E{0}', 'R{0}'),
    (r'поворот R≈(\d+) м', 'burilish R≈{0} m', 'corner R≈{0} m'),
    (r'длиннее обычного пути на ([\d.,]+) км', "odatdagi yo'ldan {0} km uzunroq", '{0} km longer than the usual route'),
    (r'Для постройки: около ([\d.,]+) км бетонных стен с сеткой( \(по обеим сторонам\))?, примерно (\d+) блоков', "Qurish uchun: taxminan {0} km to'rli beton devor{1}, taxminan {2} blok", 'To build: about {0} km of concrete walls with fencing{1}, roughly {2} blocks'),
    (r' \(по обеим сторонам\)', ' (ikkala tomonda)', ' (on both sides)'),
    (r'(\d+) перекрёстков и съездов перекрыть', 'yopiladigan chorrahalar va burilishlar: {0}', '{0} junctions and slip roads to close'),
    (r'участок уже 12 м — ([\d.,]+) км на (.+)', "12 m dan tor qism — {1}da {0} km", 'section narrower than 12 m — {0} km on {1}'),
    (r'(\d+) постов на ([\d.,]+) км: (\d+) у поворотов \(вход и выход, по внешней стороне\), остальные — линейные, не дальше ~210 м друг от друга, чтобы каждый видел соседний', "{1} km da {0} post: {2} tasi burilishlarda (kirish va chiqish, tashqi tomonda), qolganlari — chiziqli, bir-biridan ~210 m dan uzoq emas, har biri qo'shnisini ko'rishi uchun", '{0} posts over {1} km: {2} at corners (entry and exit, on the outside), the rest are line posts no more than ~210 m apart so each can see the next'),
    (r'По (\d+) маршала на пост — около (\d+) человек в смену, плюс маршалы на закрытых переходах и в резерве', "Har postda {0} marshal — smenada taxminan {1} kishi, yopiq o'tish joylari va zaxiradagi marshallar qo'shimcha", '{0} marshals per post — about {1} people per shift, plus marshals at closed crossings and in reserve'),
    (r'(\d+) временных боксов 8×15 м на краю Центрального парка, паддок ~5400 м² за ними', "Markaziy bog' chetida {0} ta 8×15 m vaqtinchalik boks, ularning ortida ~5400 m² paddok", '{0} temporary 8×15 m garages at the edge of Central Park, a ~5,400 m² paddock behind them'),
    (r'(\d+) временных боксов-шатров 8×15 м на встречной половине Сагбан, паддок на парковках за ними — без сноса и без строений в зоне паддока', "Sagbonning qarama-qarshi yarmida {0} ta 8×15 m vaqtinchalik chodir-boks, ularning ortidagi avtoturargohlarda paddok — buzishsiz va paddok hududida binolarsiz", '{0} temporary 8×15 m tent garages on the oncoming half of Sagbon, the paddock in the car parks behind them — no demolition and no buildings in the paddock area'),
    # 3D: «Страна» и живой город
    (r'(.+) здоровается с вами — E, чтобы ответить', '{0} siz bilan salomlashmoqda — javob berish uchun E', '{0} says hello — press E to reply'),
    (r'(.+) сигналит', '{0} signal chalmoqda', '{0} honks'),
    (r'Вы рядом с (.+)', '{0} yoningizda', "You're next to {0}"),
    (r'(.+): настоящий квартал — (.+)', '{0}: haqiqiy mavze — {1}', '{0}: real district — {1}'),
    (r'Заберите пассажира: (.+)', "Yo'lovchini olib keting: {0}", 'Pick up the passenger: {0}'),
    (r'Заберите груз \((.+)\): (.+)', 'Yukni olib keting ({0}): {1}', 'Pick up the cargo ({0}): {1}'),
    (r'«(.+?)! Мне на (.+)»', '«{0}! Menga {1} kerak»', '“{0}! To {1}, please”'),
    (r'Груз в багажнике\. Везите: (.+)\. Время: (\d+) с', 'Yuk bagajda. Olib boring: {0}. Vaqt: {1} s', 'The cargo is in the boot. Deliver to: {0}. Time: {1} s'),
    (r'Пассажир ждёт: (.+) → (.+)', "Yo'lovchi kutmoqda: {0} → {1}", 'Passenger waiting: {0} → {1}'),
    (r'(.+): вы на старте\. (Ждём, когда начнут|Отсчёт)', '{0}: siz startdasiz. {1}', "{0}: you're on the grid. {1}"),
    (r'(.+): заезд на время, кругов — (\d+)\. Старт через (\d+)', '{0}: vaqtga poyga, aylanalar — {1}. Start {2} dan keyin', '{0}: time trial, laps — {1}. Start in {2}'),
    (r'Круг (\d+) — ([\d.]+) с', '{0}-aylana — {1} s', 'Lap {0} — {1} s'),
    (r'Финиш! ([\d.]+) с — ждём остальных', 'Finish! {0} s — qolganlarni kutamiz', 'Finish! {0} s — waiting for the others'),
    (r'(.+): заезд закончился без вашего финиша', '{0}: poyga siz marraga yetmasdan tugadi', '{0}: the race ended before you finished'),
    (r'Приехали! ([★☆]+)', 'Yetib keldik! {0}', "We're here! {0}"),
    (r'Доставлено! Целость (\d+)%', 'Yetkazildi! Butunligi {0}%', 'Delivered! Condition {0}%'),
    (r'Финиш! (\d+)-е место', 'Finish! {0}-o\'rin', 'Finish! Place {0}'),
    (r'(.+): (\d+)-е место из (\d+)', "{0}: {2} tadan {1}-o'rin", '{0}: place {1} of {2}'),
    (r'рекорд ([\d.]+) с', 'rekord {0} s', 'record {0} s'),
    (r'([\d\s]+) сум \(с чаевыми\)', "{0} so'm (choychaqa bilan)", '{0} sum (with tip)'),
    (r'награда ([\d\s]+) сум', "mukofot {0} so'm", 'reward {0} sum'),
    (r'на всё (\d+) с', 'hammasiga {0} s', '{0} s in total'),
    (r'([\d\s]+) сум', "{0} so'm", '{0} sum'),
    (r'([\d.]+) с', '{0} s', '{0} s'),
    (r'([\d\s.,]+) м', '{0} m', '{0} m'),
    (r'(\d+) км/ч', '{0} km/soat', '{0} km/h'),
    (r'(\d+) см', '{0} sm', '{0} cm'),
    (r'Трасса у города (.+): отметок — (\d+), два соперника', '{0} shahri yonidagi trassa: belgilar — {1}, ikki raqib', 'Track near {0}: {1} markers, two rivals'),
    (r'Жителей: (\d+), сейчас не спят и не в школе: (\d+)', 'Aholi: {0}, hozir uyg\'oq va maktabda emas: {1}', 'Residents: {0}, awake and not at school now: {1}'),
    (r'Строится дом №(\d+): (\d+)%', '{0}-uy qurilmoqda: {1}%', 'House No. {0} under construction: {1}%'),
    (r'Домашний город: (.+)', 'Uy shahri: {0}', 'Home city: {0}'),
    (r'Сделать домашним: (.+)', 'Uy shahri qilish: {0}', 'Make home city: {0}'),
    (r'Круг ([\d.]+ к?м) \(настоящая трасса — ([\d.]+ к?м)\)', 'Aylana {0} (haqiqiy trassa — {1})', 'Lap {0} (real track — {1})'),
    (r'кругов: (\d+)', 'aylanalar: {0}', 'laps: {0}'),
    (r'отметка (\d+)/(\d+)', 'belgi {0}/{1}', 'marker {0}/{1}'),
    (r'(\d+) чел', '{0} kishi', '{0} people'),
    (r'В гостях у (.+)', '{0} mehmonida', 'Visiting {0}'),
    (r'Ещё (\d+) — в «🌍 Мой мир» → «В гости»', 'Yana {0} — «🌍 Mening dunyom» → «Mehmonga»da', '{0} more — in “🌍 My world” → “Visit”'),
    (r'Всего: (.+)', 'Jami: {0}', 'Total: {0}'),
    (r'Участок (.+)', '{0} uchastkasi', '{0}’s plot'),
    (r'ул\. ([^,→·/]+), (.+)', "{0} ko'chasi, {1}", '{0} St, {1}'),
    (r'ул\. ([^,→·/]+)', "{0} ko'chasi", '{0} St'),
    (r'склад, (.+)', 'ombor, {0}', 'warehouse, {0}'),
    (r'(.+), (\d+)', '{0}, {1}', '{0}, {1}'),
    (r'([^:→]+): ([^:→]+) → (.+)', '{0}: {1} → {2}', '{0}: {1} → {2}'),
    (r'([\d.,]+) км (.+)', '{0} km {1}', '{0} km {1}'),
    (r'([^()]+) \(([^()]+)\)', '{0} ({1})', '{0} ({1})'),
    (r'«([^«»]+)»', '«{0}»', '«{0}»'),  # реплика в кавычках (радио инженера в Формуле) — переводится по словарю целиком
]
MONTH = dict(zip('января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(),
                 [('yanvar', 'January'), ('fevral', 'February'), ('mart', 'March'), ('aprel', 'April'), ('may', 'May'), ('iyun', 'June'),
                  ('iyul', 'July'), ('avgust', 'August'), ('sentabr', 'September'), ('oktabr', 'October'), ('noyabr', 'November'), ('dekabr', 'December')]))


def main():
    out = {'uz': {}, 'en': {}}
    for f in sorted(glob.glob(os.path.join(ROOT, 'tools', 'i18n-*.tsv'))):
        for n, line in enumerate(open(f, encoding='utf-8'), 1):
            line = line.rstrip('\n')
            if not line.strip() or line.startswith('#'):
                continue
            ru, uz, en = line.split('\t')
            assert not re.search('[А-Яа-яЁё]', uz + en), f'{f}:{n}: кириллица в переводе'
            out['uz'].setdefault(ru, uz)
            out['en'].setdefault(ru, en)
    for k in ('uz', 'en'):  # словарь — по алфавиту, шаблоны — после него и в своём порядке: первый подходящий побеждает
        out[k] = dict(sorted(out[k].items()))
    for ru, uz, en in PATTERNS:
        out['uz']['re:' + ru] = uz
        out['en']['re:' + ru] = en
    for k in ('uz', 'en'):  # месяцы в шаблоне «5 марта» — перевод подставляет i18n.js по словарю месяцев
        out[k]['months'] = {m: v[0 if k == 'uz' else 1] for m, v in MONTH.items()}
        p = os.path.join(ROOT, 'public', 'i18n', k + '.json')
        json.dump(out[k], open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print(p, len(out[k]), 'строк,', os.path.getsize(p) // 1024, 'КБ')


if __name__ == '__main__':
    main()
