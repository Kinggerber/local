// Сюжет «Йўлдош» для «Большой карты». Герои, фирмы и события вымышлены. Каждая строка: [русский, o'zbekcha, English].
export const WHO = {
  dil: { n: ['Дильноза', 'Dilnoza', 'Dilnoza'], role: ['сестра, диспетчер', 'opa-singil, dispetcher', 'sister, dispatcher'], c: '#db2777', body: 'w_casual', cfg: { top: '#db2777', hairColor: '#2b1a12' } },
  usto: { n: ['Усто Рахим', 'Usta Rahim', 'Usto Rahim'], role: ['мастер из гаража', 'garaj ustasi', 'garage mechanic'], c: '#b45309', body: 'm_farmer', cfg: { hairColor: '#8a8a8a' } },
  tim: { n: ['Тимур', 'Temur', 'Timur'], role: ['водитель фирмы «Чақмоқ»', '«Chaqmoq» haydovchisi', 'driver at “Chaqmoq”'], c: '#dc2626', body: 'm_hoodie', cfg: {} },
  zar: { n: ['Зарина', 'Zarina', 'Zarina'], role: ['хранительница архива', 'arxiv saqlovchisi', 'archive keeper'], c: '#2563eb', body: 'w_suit', cfg: {} },
  salim: { n: ['Салим-ака', 'Salim aka', 'Salim-aka'], role: ['мастер по изразцам', 'koshin ustasi', 'tile master'], c: '#0f766e', body: 'm_adventurer', cfg: { hairColor: '#8a8a8a' } },
  zuh: { n: ['Зухра-опа', 'Zuhra opa', 'Zuhra-opa'], role: ['хранительница дома в Хиве', 'Xivadagi uy sohibasi', 'keeper of the house in Khiva'], c: '#7c3aed', body: 'w_formal', cfg: { hairColor: '#8a8a8a' } },
  me: { n: ['Вы', 'Siz', 'You'], role: ['', '', ''], c: '#475569' },
};
const T = 'tashkent', S = 'samarkand', B = 'bukhara', K = 'khiva';
// шаги: go — доехать и остановиться; talk — разговор; choice — выбор; race — обогнать соперника; tail — ехать за машиной; find — найти пешком; night — время суток
export const MISSIONS = [
  { id: 'garage', ch: ['Глава 1. Ташкент', '1-bob. Toshkent', 'Chapter 1. Tashkent'], t: ['Дедушкин гараж', 'Boboning garaji', "Grandfather's garage"], pay: 200, steps: [
    { k: 'go', at: [T, 'Чиланзар'], who: 'dil', goal: ['Встретьтесь с Дильнозой', 'Dilnoza bilan uchrashing', 'Meet Dilnoza'] },
    { k: 'talk', l: [
      ['dil', 'Наконец-то! Дедушкин «Йўлдош» закрывают. Фирма «Чақмоқ» хочет забрать гараж до конца недели.', "Nihoyat! Bobomning «Yo'ldosh»ini yopishmoqchi. «Chaqmoq» firmasi garajni hafta oxirigacha olmoqchi.", "At last! They are closing grandfather's “Yo'ldosh”. The firm “Chaqmoq” wants the garage by the end of the week."],
      ['me', 'Он же полвека возил посылки по всей стране.', "U yarim asr butun mamlakat bo'ylab jo'natma tashigan-ku.", 'But he carried parcels across the whole country for half a century.'],
      ['dil', 'И четыре так и не довёз. Он записал их в свою тетрадь, а листы раздал друзьям. Поезжай к усто Рахиму, он знает больше.', "To'rttasini esa yetkaza olmagan. Ularni daftariga yozib, varaqlarini do'stlariga bergan. Usta Rahimga bor, u ko'proq biladi.", 'And four he never delivered. He wrote them in his notebook and gave the pages to friends. Go to Usto Rahim, he knows more.']] },
    { k: 'go', at: [T, 'Яккасарай'], who: 'usto', goal: ['Поезжайте к усто Рахиму', 'Usta Rahimning oldiga boring', 'Drive to Usto Rahim'] },
    { k: 'talk', l: [
      ['usto', 'Вылитый дед! Вот первый лист. Остальные в Самарканде, Бухаре и Хиве.', "Xuddi bobongning o'zi! Mana birinchi varaq. Qolganlari Samarqand, Buxoro va Xivada.", 'The very image of your grandfather! Here is the first page. The others are in Samarkand, Bukhara and Khiva.'],
      ['usto', 'Он говорил: посылка без адресата это камень на сердце. Довезёшь все четыре, и «Йўлдош» будет жить.', "U aytardi: egasiga yetmagan jo'natma — yurakdagi tosh. To'rttalasini yetkazsang, «Yo'ldosh» yashaydi.", "He used to say an undelivered parcel is a stone on the heart. Deliver all four and “Yo'ldosh” will live."]] }] },
  { id: 'glass', t: ['Хрупкий груз', "Mo'rt yuk", 'Fragile cargo'], pay: 300, steps: [
    { k: 'go', at: [T, 'Мирабад'], who: 'dil', goal: ['Заберите первую посылку', "Birinchi jo'natmani oling", 'Pick up the first parcel'] },
    { k: 'talk', l: [
      ['dil', 'Сервиз для учительницы из Юнусабада. Пятьдесят лет пролежал в опилках.', "Yunusoboddagi o'qituvchi uchun choynak-piyola. Ellik yil qipiqda yotgan.", 'A tea set for a teacher in Yunusobod. It lay in sawdust for fifty years.'],
      ['dil', 'Больше двух ударов он не выдержит. Езжай мягко.', "Ikki martadan ko'p urilishga chidamaydi. Yumshoq hayda.", 'It will not survive more than two knocks. Drive gently.']] },
    { k: 'go', at: [T, 'Юнусабад'], who: 'zar', body: 'w_formal', bumps: 2, goal: ['Довезите сервиз целым', 'Choynak-piyolani butun yetkazing', 'Deliver the tea set intact'] },
    { k: 'talk', l: [['me', 'Вам посылка. От Карима-бобо. Простите, что так долго.', "Sizga jo'natma. Karim bobodan. Kechikkanimiz uchun uzr.", 'A parcel for you. From Karim-bobo. Sorry it took so long.'], ['dil', 'Она плачет и смеётся. Я слышу по телефону! Один есть.', "U ham yig'layapti, ham kulayapti. Telefonda eshityapman! Bittasi bajarildi.", 'She is crying and laughing. I can hear it on the phone! One down.']] }] },
  { id: 'rival', t: ['«Чақмоқ»', '«Chaqmoq»', '“Chaqmoq”'], pay: 400, steps: [
    { k: 'go', at: [T, 'Сквер'], who: 'tim', goal: ['Тимур хочет поговорить', 'Temur gaplashmoqchi', 'Timur wants to talk'] },
    { k: 'talk', l: [
      ['tim', 'Так это ты развозишь старьё? У меня заказ на весь ваш гараж.', "Eski-tuskini sen tashiyapsanmi? Butun garajingizga buyurtmam bor.", 'So you are the one hauling old junk? I have an order for your whole garage.'],
      ['tim', 'Давай так: доедешь до Шайхантахура раньше меня, и я молчу неделю.', "Kelishamiz: Shayxontohurga mendan oldin yetsang, bir hafta jim turaman.", 'Deal: reach Shayxontohur before me and I keep quiet for a week.']] },
    { k: 'race', at: [T, 'Шайхантахур'], sp: 21, goal: ['Обгоните Тимура', "Temurdan o'zib keting", 'Beat Timur'] },
    { k: 'talk', l: [['tim', 'Ладно. Неделя твоя. Но дорога длинная, увидимся.', "Mayli. Bir hafta seniki. Lekin yo'l uzoq, ko'rishamiz.", 'Fine. The week is yours. But the road is long, see you around.']] }] },
  { id: 'archive', ch: ['Глава 2. Самарканд', '2-bob. Samarqand', 'Chapter 2. Samarkand'], t: ['Письмо у Регистана', 'Registondagi maktub', 'The letter by the Registan'], pay: 500, steps: [
    { k: 'go', at: [S, 'Регистан'], who: 'zar', goal: ['Найдите Зарину у Регистана', 'Registon yonida Zarinani toping', 'Find Zarina by the Registan'] },
    { k: 'talk', l: [
      ['zar', 'Второй лист у меня. Но ветер разнёс письма, которые лежали внутри!', "Ikkinchi varaq menda. Lekin ichidagi maktublarni shamol uchirib ketdi!", 'I have the second page. But the wind scattered the letters that were inside!'],
      ['zar', 'Их три. Выйди из машины и поищи рядом, они светятся на солнце.', "Uchta edi. Mashinadan tushib, yaqin-atrofni qidir, quyoshda yaltiraydi.", 'There are three. Get out of the car and look around, they shine in the sun.']] },
    { k: 'find', n: 3, goal: ['Соберите письма пешком', "Maktublarni piyoda yig'ing", 'Collect the letters on foot'] },
    { k: 'talk', l: [['zar', 'Все целы! Это письма солдата своей матери. Она живёт у вокзала.', "Hammasi butun! Bu askarning onasiga yozgan maktublari. U vokzal yonida yashaydi.", "All safe! A soldier's letters to his mother. She lives near the station."]] },
    { k: 'go', at: [S, 'Вокзал'], who: 'zuh', body: 'w_casual', limit: 1.9, goal: ['Отвезите письма, пока она дома', 'U uyda ekan, maktublarni olib boring', 'Deliver the letters while she is home'] },
    { k: 'talk', l: [['me', 'Письма вашего сына. Они всё это время были в пути.', "O'g'lingizning maktublari. Shu paytgacha yo'lda edi.", "Your son's letters. They have been on the way all this time."]] }] },
  { id: 'shadow', t: ['Тень на дороге', "Yo'ldagi soya", 'Shadow on the road'], pay: 500, steps: [
    { k: 'go', at: [S, 'Гур-Эмир'], who: 'zar', goal: ['Зарина что-то заметила', 'Zarina nimanidir sezibdi', 'Zarina has noticed something'] },
    { k: 'talk', l: [
      ['zar', 'Красная машина стоит здесь с утра. Это же ваш Тимур?', "Qizil mashina ertalabdan beri shu yerda. Bu Temuringiz emasmi?", 'That red car has been here since morning. Is it your Timur?'],
      ['dil', 'Узнай, куда он едет. Только не близко и не отставай!', "Qayerga ketayotganini bil. Faqat juda yaqinlashma va ortda qolma!", 'Find out where he is going. Not too close, and do not fall behind!']] },
    { k: 'tail', at: [S, 'Биби-Ханум'], sp: 12, goal: ['Держитесь за Тимуром: 12–140 метров', 'Temurning ortidan yuring: 12–140 metr', 'Stay behind Timur: 12–140 metres'] },
    { k: 'talk', l: [['me', 'Он едет в Бухару. За третьим листом!', "U Buxoroga ketyapti. Uchinchi varaqqa!", 'He is going to Bukhara. For the third page!'], ['dil', 'Тогда и тебе туда. Ночью дорога пустая.', "Unda sen ham o'sha yoqqa. Tunda yo'l bo'sh.", 'Then so are you. The road is empty at night.']] }] },
  { id: 'night', ch: ['Глава 3. Бухара', '3-bob. Buxoro', 'Chapter 3. Bukhara'], t: ['Ночной рейс', 'Tungi reys', 'Night run'], pay: 600, steps: [
    { k: 'night', on: true },
    { k: 'go', at: [B, 'Аэропорт'], who: 'dil', goal: ['Доберитесь до аэропорта Бухары', 'Buxoro aeroportiga yeting', 'Get to Bukhara airport'] },
    { k: 'talk', l: [['dil', 'Я прилетела первым рейсом. Лекарство для Салима-ака, его ждут срочно! Гони к Ляби-Хаузу, но без аварий.', "Birinchi reysda uchib keldim. Salim akaga dori, shoshilinch kutishyapti! Labi Hovuzga hayda, lekin avariyasiz.", 'I took the first flight. Medicine for Salim-aka, it is urgent! Drive to Labi Hovuz, but no crashes.']] },
    { k: 'go', at: [B, 'Ляби-Хауз'], who: 'salim', limit: 1.7, bumps: 3, goal: ['Успейте с лекарством', 'Dorini yetkazib ulguring', 'Bring the medicine in time'] },
    { k: 'talk', l: [['salim', 'Успели, балам. Дед твой тоже приезжал по ночам. Утром приходи к Калян, поговорим.', "Ulgurding, bolam. Bobong ham tunda kelardi. Ertalab Kalonga kel, gaplashamiz.", 'You made it, my child. Your grandfather came at night too. Come to the Kalyan in the morning, we will talk.']] },
    { k: 'night', on: false }] },
  { id: 'tile', t: ['Бирюзовый изразец', 'Feruza koshin', 'The turquoise tile'], pay: 600, steps: [
    { k: 'go', at: [B, 'Пои-Калян'], who: 'salim', goal: ['Встретьтесь с Салимом-ака', 'Salim aka bilan uchrashing', 'Meet Salim-aka'] },
    { k: 'talk', l: [
      ['salim', 'Третья посылка: изразец с купола. Дед обещал вернуть его в крепость.', "Uchinchi jo'natma — gumbazdan koshin. Bobong uni qal'aga qaytarishga va'da bergan.", 'The third parcel: a tile from a dome. Your grandfather promised to return it to the fortress.'],
      ['salim', 'Один сильный удар, и от него останется пыль.', "Bitta qattiq zarba — va undan chang qoladi.", 'One hard knock and it is dust.']] },
    { k: 'go', at: [B, 'Крепость Арк'], who: 'usto', bumps: 0, goal: ['Довезите изразец к Арку без ударов', "Koshinni Arkka zarbasiz yetkazing", 'Bring the tile to the Ark without a knock'] },
    { k: 'talk', l: [['usto', 'Не удержался, приехал сам. Встал как родной! Остался последний лист, в Хиве.', "Chidolmadim, o'zim keldim. Joyiga tushdi! Oxirgi varaq qoldi, Xivada.", 'I could not resist and came myself. A perfect fit! The last page is in Khiva.']] }] },
  { id: 'choice', t: ['Красная машина', 'Qizil mashina', 'The red car'], pay: 500, steps: [
    { k: 'go', at: [B, 'Мавзолей Саманидов'], who: 'tim', goal: ['Тимур стоит у дороги. Узнайте, что случилось', "Temur yo'l chetida turibdi. Nima bo'lganini biling", 'Timur is by the roadside. Find out what happened'] },
    { k: 'talk', l: [['tim', 'Приехали. Мотор молчит, телефон сел. Радуйся, гонка твоя.', "Tamom. Motor jim, telefon o'chdi. Xursand bo'l, poyga seniki.", 'That is it. The engine is dead, so is my phone. Enjoy, the race is yours.']] },
    { k: 'choice', key: 'help', who: 'tim', q: ['Запчасть есть у аэропорта. Помочь ему?', "Ehtiyot qism aeroport yonida bor. Unga yordam berasizmi?", 'There is a spare part near the airport. Help him?'], o: [[['Помочь Тимуру', 'Temurga yordam berish', 'Help Timur'], true], [['Ехать дальше', 'Yo\'lda davom etish', 'Drive on'], false]] },
    { k: 'go', if: ['help', true], at: [B, 'Аэропорт'], who: 'dil', goal: ['Заберите запчасть', 'Ehtiyot qismni oling', 'Pick up the spare part'] },
    { k: 'go', if: ['help', true], at: [B, 'Мавзолей Саманидов'], who: 'tim', limit: 2.2, goal: ['Верните Тимура на дорогу', "Temurni yo'lga qaytaring", 'Get Timur back on the road'] },
    { k: 'talk', if: ['help', true], l: [['tim', 'Зачем ты это сделал?.. Я бы проехал мимо.', "Nega bunday qilding?.. Men o'tib ketardim.", 'Why did you do that?.. I would have driven past.'], ['me', 'Дед бы остановился.', "Bobom to'xtagan bo'lardi.", 'Grandfather would have stopped.']] },
    { k: 'talk', if: ['help', false], l: [['dil', 'Значит, к Хиве ты будешь первым. Дед, наверное, остановился бы... Но решать тебе.', "Demak, Xivaga birinchi bo'lib yetasan. Bobom, balki, to'xtagan bo'lardi... Lekin qaror seniki.", 'So you will be first in Khiva. Grandfather might have stopped... But it is your call.']] }] },
  { id: 'khiva', ch: ['Глава 4. Хива', '4-bob. Xiva', 'Chapter 4. Khiva'], t: ['Последний лист', 'Oxirgi varaq', 'The last page'], pay: 700, steps: [
    { k: 'go', at: [K, 'Ичан-Кала'], who: 'zuh', goal: ['Найдите Зухру-опу у стен Ичан-Калы', "Ichan qal'a devorlari yonida Zuhra opani toping", 'Find Zuhra-opa by the walls of Ichan Qala'] },
    { k: 'talk', l: [
      ['zuh', 'Карим обещал вернуться до зимы. Я ждала пятьдесят зим.', "Karim qishgacha qaytaman degan edi. Men ellik qish kutdim.", 'Karim promised to be back before winter. I waited fifty winters.'],
      ['zuh', 'Лист я порвала сгоряча и бросила здесь же, у стены. Найдёшь четыре клочка, прочтём вместе.', "Varaqni jahl bilan yirtib, shu yerga, devor yoniga tashlaganman. To'rtta parchasini topsang, birga o'qiymiz.", 'I tore the page in anger and threw it right here by the wall. Find the four pieces and we will read it together.']] },
    { k: 'find', n: 4, goal: ['Найдите четыре клочка листа', "Varaqning to'rtta parchasini toping", 'Find the four pieces of the page'] },
    { k: 'talk', l: [
      ['zuh', '«Последняя посылка это не вещь. Это мастерская. Отдай её тому, кто объедет всех четверых».', "«Oxirgi jo'natma — buyum emas. Bu ustaxona. Uni to'rtovini ham aylanib chiqqan odamga ber».", '“The last parcel is not a thing. It is the workshop. Give it to the one who visits all four.”'],
      ['me', 'Значит, она была для меня.', 'Demak, u men uchun ekan.', 'So it was meant for me.']] }] },
  { id: 'home', t: ['Дорога домой', "Uyga yo'l", 'The road home'], pay: 1500, steps: [
    { k: 'go', at: [K, 'Восточные ворота'], who: 'tim', goal: ['У ворот ждёт Тимур', 'Darvoza oldida Temur kutmoqda', 'Timur is waiting at the gates'] },
    { k: 'talk', if: ['help', true], l: [['tim', 'Я сказал начальству: гараж не трогаем. А теперь просто погоняем? Без ставок.', "Boshliqlarga aytdim: garajga tegmaymiz. Endi shunchaki poyga qilamizmi? Garovsiz.", 'I told my bosses: we leave the garage alone. Now, a race just for fun? No stakes.']] },
    { k: 'talk', if: ['help', false], l: [['tim', 'Доехал на попутке. Бумаги на гараж у меня. Обгонишь до вокзала, и они твои.', "Yo'lovchi mashinada yetib keldim. Garaj hujjatlari menda. Vokzalgacha o'zsang, seniki.", 'I hitched a ride. I have the papers for the garage. Beat me to the station and they are yours.']] },
    { k: 'race', at: [K, 'Вокзал'], sp: 23, goal: ['Последняя гонка: до вокзала', 'Oxirgi poyga: vokzalgacha', 'The last race: to the station'] },
    { k: 'go', at: [T, 'Чиланзар'], who: 'dil', goal: ['Возвращайтесь к Дильнозе в Ташкент', 'Toshkentga, Dilnozaning oldiga qayting', 'Return to Dilnoza in Tashkent'] },
    { k: 'talk', if: ['help', true], l: [['dil', 'Четыре посылки, четыре города. И Тимур просится к нам водителем!', "To'rtta jo'natma, to'rtta shahar. Temur ham bizga haydovchi bo'lmoqchi!", 'Four parcels, four cities. And Timur is asking to drive for us!'], ['usto', '«Йўлдош» значит попутчик. Теперь понимаешь, почему дед так его назвал.', "«Yo'ldosh» — yo'l hamrohi degani. Endi bobong nega shunday nomlaganini tushunasan.", "“Yo'ldosh” means companion on the road. Now you see why your grandfather chose the name."]] },
    { k: 'talk', if: ['help', false], l: [['dil', 'Четыре посылки, четыре города. Гараж наш, вывеска горит!', "To'rtta jo'natma, to'rtta shahar. Garaj bizniki, peshlavha yonyapti!", 'Four parcels, four cities. The garage is ours and the sign is lit!'], ['usto', 'Дед бы гордился. Но в машине есть и второе сиденье. Подумай, кого на него посадить.', "Bobong faxrlanardi. Lekin mashinada ikkinchi o'rindiq ham bor. Unga kimni o'tqazishni o'yla.", 'Your grandfather would be proud. But a car has a second seat. Think about who should take it.']] }] },
];
export const UI = {
  tomate: ['К другу', "Do'stimning oldiga", 'Go to my friend'], waitMate: ['ждём друга', "do'stimizni kutyapmiz", 'waiting for your friend'], waitYou: ['друг ждёт вас', "do'stingiz kutyapti", 'your friend is waiting for you'], cargo: ['груз у друга, вы сопровождаете', "yuk do'stingizda, siz hamrohsiz", 'your friend has the cargo, you escort'],
  both: ['Решаете вместе: нужен одинаковый ответ.', "Birga hal qilasiz: javob bir xil bo'lishi kerak.", 'You decide together: your answers must match.'], pickHost: ['Задание выбирает друг, который вас позвал.', "Topshiriqni sizni chaqirgan do'stingiz tanlaydi.", 'The friend who invited you picks the mission.'],
  next: ['Дальше', 'Davom', 'Next'], retry: ['Ещё раз', 'Yana bir bor', 'Try again'], quit: ['Закончить', 'Tugatish', 'Stop'], train: ['Доехать поездом', 'Poyezdda yetib olish', 'Take the train'], win: ['Задание выполнено', 'Topshiriq bajarildi', 'Mission complete'], left: ['Осталось', 'Qoldi', 'Left'], knocks: ['удары', 'zarbalar', 'knocks'],
  far: ['отстаёте!', 'ortda qolyapsiz!', 'falling behind!'], near: ['слишком близко!', 'juda yaqin!', 'too close!'], start: ['Старт!', 'Start!', 'Go!'], walk: ['выйдите из машины (F)', 'mashinadan tushing (F)', 'get out of the car (F)'], found: ['Нашли!', 'Topdingiz!', 'Found it!'],
  f_time: ['Время вышло.', 'Vaqt tugadi.', 'Time is up.'], f_bump: ['Груз разбился: слишком много ударов.', "Yuk sindi: zarbalar ko'p bo'ldi.", 'The cargo broke: too many knocks.'], f_race: ['Тимур приехал первым.', 'Temur birinchi yetib keldi.', 'Timur got there first.'], f_lost: ['Вы потеряли Тимура из виду.', "Temurni ko'zdan qochirdingiz.", 'You lost sight of Timur.'], f_seen: ['Тимур вас заметил.', 'Temur sizni sezib qoldi.', 'Timur noticed you.'], f_foot: ['Вы вышли из машины.', 'Mashinadan tushdingiz.', 'You got out of the car.'], f_road: ['Не получилось проложить путь.', "Yo'l topilmadi.", 'No route could be found.'],
};
