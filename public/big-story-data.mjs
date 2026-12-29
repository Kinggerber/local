// Сюжет «Йўлдош» для «Большой карты». Герои, фирмы и события вымышлены. Каждая строка: [русский, o'zbekcha, English].
export const WHO = {
  dil: { n: ['Дильноза', 'Dilnoza', 'Dilnoza'], role: ['сестра, диспетчер', 'opa-singil, dispetcher', 'sister, dispatcher'], c: '#db2777', body: 'w_casual', cfg: { top: '#db2777', hairColor: '#2b1a12' } },
  usto: { n: ['Усто Рахим', 'Usta Rahim', 'Usto Rahim'], role: ['мастер из гаража', 'garaj ustasi', 'garage mechanic'], c: '#b45309', body: 'm_farmer', cfg: { hairColor: '#8a8a8a' } },
  tim: { n: ['Тимур', 'Temur', 'Timur'], role: ['водитель фирмы «Чақмоқ»', '«Chaqmoq» haydovchisi', 'driver at “Chaqmoq”'], c: '#dc2626', body: 'm_hoodie', cfg: {} },
  zar: { n: ['Зарина', 'Zarina', 'Zarina'], role: ['хранительница архива', 'arxiv saqlovchisi', 'archive keeper'], c: '#2563eb', body: 'w_suit', cfg: {} },
  salim: { n: ['Салим-ака', 'Salim aka', 'Salim-aka'], role: ['мастер по изразцам', 'koshin ustasi', 'tile master'], c: '#0f766e', body: 'm_adventurer', cfg: { hairColor: '#8a8a8a' } },
  zuh: { n: ['Зухра-опа', 'Zuhra opa', 'Zuhra-opa'], role: ['хранительница дома в Хиве', 'Xivadagi uy sohibasi', 'keeper of the house in Khiva'], c: '#7c3aed', body: 'w_formal', cfg: { hairColor: '#8a8a8a' } },
  oz: { n: ['Озода', 'Ozoda', 'Ozoda'], role: ['мастерица по шёлку', 'atlas ustasi', 'silk weaver'], c: '#c026d3', body: 'w_adventurer', cfg: { hairColor: '#1c1410' } },
  sar: { n: ['Сардор', 'Sardor', 'Sardor'], role: ['новый водитель «Чақмоқ»', '«Chaqmoq»ning yangi haydovchisi', 'new driver at “Chaqmoq”'], c: '#ca8a04', body: 'm_casual', cfg: {} },
  mad: { n: ['Мадина', 'Madina', 'Madina'], role: ['археолог из Термеза', 'termizlik arxeolog', 'archaeologist in Termez'], c: '#059669', body: 'w_worker', cfg: { hairColor: '#2f1e14' } },
  bah: { n: ['Бахром', 'Bahrom', 'Bahrom'], role: ['хозяин фирмы «Чақмоқ»', '«Chaqmoq» firmasi egasi', 'owner of “Chaqmoq”'], c: '#334155', body: 'm_adventurer', cfg: { hairColor: '#4b5563' } },
  me: { n: ['Вы', 'Siz', 'You'], role: ['', '', ''], c: '#475569' },
};
const T = 'tashkent', S = 'samarkand', B = 'bukhara', K = 'khiva', F = 'fergana', Q = 'kokand', A = 'andijan', N = 'namangan', R = 'karshi', M = 'termez', U = 'urgench', X = 'nukus';
// шаги: go — доехать и остановиться; talk — разговор; choice — выбор; race — обогнать соперника; tail — ехать за машиной; find — найти пешком; night — время суток; catch — догнать и держаться рядом hold секунд; у go: bumps — сколько ударов выдержит груз, limit — на время, slow — не быстрее (км/ч); foe — соперник не Тимур, а другой герой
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
  { id: 'fifth', ch: ['Глава 5. Долина шёлка', "5-bob. Ipak vodiysi", 'Chapter 5. The silk valley'], t: ['Пятый лист', 'Beshinchi varaq', 'The fifth page'], pay: 600, steps: [
    { k: 'go', at: [T, 'Чиланзар'], who: 'dil', goal: ['Дильноза что-то нашла в тетради', 'Dilnoza daftardan nimadir topibdi', 'Dilnoza has found something in the notebook'] },
    { k: 'talk', l: [
      ['dil', 'Смотри: обложка двойная. Внутри ещё один лист, пятый!', "Qara: muqova ikki qavatli ekan. Ichida yana bir varaq bor, beshinchisi!", 'Look, the cover is double. There is another page inside, a fifth one!'],
      ['dil', 'Адреса нет. Только слова: «Дорога записана на шёлке. Спроси в Фергане».', "Manzil yo'q. Faqat shunday yozilgan: «Yo'l ipakka yozilgan. Farg'onada so'ra».", 'No address. Only the words: “The road is written on silk. Ask in Fergana.”']] },
    { k: 'talk', if: ['help', true], l: [['tim', 'Осторожнее. В «Чақмоқ» взяли нового водителя, и он тоже спрашивал про эту тетрадь.', "Ehtiyot bo'l. «Chaqmoq»qa yangi haydovchi olishdi, u ham shu daftarni so'rab yuribdi.", 'Be careful. “Chaqmoq” has hired a new driver, and he has been asking about this notebook too.']] },
    { k: 'talk', if: ['help', false], l: [['usto', 'У гаража второй день стоит жёлтая машина. Не нравится она мне.', "Garaj oldida ikki kundan beri sariq mashina turibdi. Menga yoqmayapti.", 'A yellow car has been sitting by the garage for two days. I do not like it.']] },
    { k: 'go', at: [F, 'Парк аль-Фергани'], who: 'oz', goal: ['Найдите в Фергане мастерицу Озоду', "Farg'onada usta Ozodani toping", 'Find Ozoda the weaver in Fergana'] },
    { k: 'talk', l: [
      ['oz', 'Карим-бобо? Он заказал у моего отца отрез атласа с необычным узором. Мы думали, это просто красиво.', "Karim bobo? U otamga g'alati naqshli atlas buyurtma qilgan. Biz shunchaki chiroyli deb o'ylardik.", 'Karim-bobo? He ordered a length of silk from my father with an unusual pattern. We thought it was just pretty.'],
      ['me', 'А если узор это карта?', "Agar naqsh xarita bo'lsa-chi?", 'And what if the pattern is a map?'],
      ['oz', 'Тогда нужен весь отрез! Половина у меня, половину отец отдал в Коканд. Бери мою и покажи её старому ткачу у вокзала.', "Unda butun mato kerak! Yarmi menda, yarmini otam Qo'qonga bergan. Menikini ol, vokzal yonidagi keksa to'quvchiga ko'rsat.", 'Then you need all of it! I have half, and father gave the other half to Kokand. Take mine and show it to the old weaver by the station.']] },
    { k: 'go', at: [F, 'Вокзал'], who: 'salim', body: 'm_farmer', limit: 2, goal: ['Успейте к ткачу до поезда', "To'quvchi poyezdga chiqmasdan yetib oling", 'Reach the weaver before the train leaves'] },
    { k: 'talk', l: [['me', 'Он узнал узор: синяя нить это река, красная дорога. Дальше Коканд!', "U naqshni tanidi: ko'k ip — daryo, qizil ip — yo'l. Endi Qo'qonga!", 'He knew the pattern: the blue thread is a river, the red one a road. On to Kokand!']] }] },
  { id: 'silk', t: ['Узор из атласа', 'Atlas naqshi', 'The silk pattern'], pay: 600, steps: [
    { k: 'go', at: [Q, 'Дворец Худояр-хана'], who: 'oz', goal: ['Озода ждёт у дворца в Коканде', "Ozoda Qo'qonda, saroy yonida kutmoqda", 'Ozoda is waiting by the palace in Kokand'] },
    { k: 'talk', l: [
      ['oz', 'Я приехала раньше. Вторую половину разрезали на лоскуты для праздника, а вчера был ветер.', "Men oldinroq keldim. Ikkinchi yarmini bayramga atab qiyqimlarga bo'lishgan, kecha esa shamol bo'lgan.", 'I got here first. They cut the other half into ribbons for a holiday, and yesterday it was windy.'],
      ['oz', 'Пять лоскутов где-то здесь. Поищем пешком?', "Beshta qiyqim shu yaqin-atrofda. Piyoda qidiramizmi?", 'Five ribbons are somewhere around here. Shall we look on foot?']] },
    { k: 'find', n: 5, goal: ['Соберите пять лоскутов атласа', "Beshta atlas qiyqimini yig'ing", 'Collect the five silk ribbons'] },
    { k: 'talk', l: [['oz', 'Все пять! Отвези их в театр Хамзы, там костюмеры сошьют отрез обратно.', "Beshtasi ham topildi! Ularni Hamza teatriga olib bor, liboschilar matoni qayta tikib berishadi.", 'All five! Take them to the Hamza Theatre, the costume makers will sew the cloth back together.']] },
    { k: 'go', at: [Q, 'Театр Хамзы'], who: 'zar', body: 'w_formal', goal: ['Отвезите лоскуты костюмерам', "Qiyqimlarni liboschilarga eltib bering", 'Take the ribbons to the costume makers'] },
    { k: 'talk', l: [['me', 'Карта целая. На ней три узла: Карши, Термез и Нукус.', "Xarita butun. Unda uchta tugun bor: Qarshi, Termiz va Nukus.", 'The map is whole. There are three knots on it: Karshi, Termez and Nukus.'], ['dil', 'Это же через всю страну! Но сначала помоги Озоде в Андижане, она нас выручила.', "Bu axir butun mamlakat bo'ylab-ku! Lekin avval Andijonda Ozodaga yordam ber, u bizga yordam berdi.", 'That is right across the country! But first help Ozoda in Andijan, she did us a favour.']] }] },
  { id: 'bees', t: ['Пчёлы не любят спешки', "Asalarilar shoshqaloqlikni yoqtirmaydi", 'Bees hate a hurry'], pay: 700, steps: [
    { k: 'go', at: [A, 'Дом Бабура'], who: 'oz', goal: ['Встретьтесь с Озодой в Андижане', 'Andijonda Ozoda bilan uchrashing', 'Meet Ozoda in Andijan'] },
    { k: 'talk', l: [
      ['oz', 'Это улей моего дяди. Он переезжает в сад у парка Пушкина.', "Bu amakimning asalari uyasi. Uni Pushkin bog'i yonidagi boqqa ko'chiryapmiz.", "This is my uncle's beehive. It is moving to a garden by Pushkin Park."],
      ['oz', 'Быстрее пятидесяти нельзя: пчёлы проснутся. И тогда проснёмся мы все.', "Ellikdan tez yurma: asalarilar uyg'onadi. Keyin hammamiz uyg'onamiz.", 'No faster than fifty or the bees will wake up. And then we all will.']] },
    { k: 'go', at: [A, 'Парк Пушкина'], who: 'usto', body: 'm_farmer', slow: 50, goal: ['Довезите улей спокойно', "Uyani shoshmasdan yetkazing", 'Deliver the beehive calmly'] },
    { k: 'talk', l: [['oz', 'Ни одного укуса! Держи банку мёда. И отрез, он сшит. Не потеряй!', "Birorta ham chaqmadi! Mana bir banka asal. Mato ham tayyor, tikildi. Yo'qotib qo'yma!", 'Not a single sting! Here is a jar of honey. And the cloth, all sewn up. Do not lose it!']] }] },
  { id: 'snatch', t: ['Жёлтая машина', 'Sariq mashina', 'The yellow car'], pay: 800, steps: [
    { k: 'go', at: [N, 'Чорсу'], who: 'oz', goal: ['Заедьте к Озоде в Наманган', 'Namanganga, Ozodaning oldiga kiring', 'Stop by Ozoda in Namangan'] },
    { k: 'talk', l: [
      ['oz', 'Какой-то парень попросил посмотреть шёлк, схватил его и бежать!', "Bir yigit atlasni ko'rsam maylimi dedi-yu, olib qochdi!", 'Some guy asked to see the silk, grabbed it and ran!'],
      ['oz', 'Вон его жёлтая машина! Держись рядом, пока он не остановится.', "Ana uning sariq mashinasi! To'xtaguncha yonidan qolma.", 'There is his yellow car! Stay close until he stops.']] },
    { k: 'catch', at: [N, 'Парк Афсона'], sp: 19, hold: 8, foe: 'sar', goal: ['Догоните жёлтую машину', 'Sariq mashinaga yetib oling', 'Catch the yellow car'] },
    { k: 'talk', l: [
      ['sar', 'Всё, стою, стою! Забирай. Я не вор, мне велели привезти карту.', "Bo'ldi, to'xtadim! Ol. Men o'g'ri emasman, xaritani olib kel deyishdi.", 'All right, I am stopping! Take it. I am no thief, I was told to bring the map.'],
      ['me', 'Кто велел?', 'Kim aytdi?', 'Who told you?'],
      ['sar', 'Бахром, хозяин «Чақмоқ». Он сказал, что ваш дед обокрал его отца.', "Bahrom, «Chaqmoq» egasi. Bobongiz otasini talagan, dedi u.", 'Bahrom, the owner of “Chaqmoq”. He says your grandfather robbed his father.']] }] },
  { id: 'dust', ch: ['Глава 6. Южная дорога', "6-bob. Janub yo'li", 'Chapter 6. The southern road'], t: ['Двое на снимке', 'Suratdagi ikki kishi', 'Two men in a photo'], pay: 700, steps: [
    { k: 'go', at: [R, 'Мечеть Кок-Гумбаз'], who: 'salim', goal: ['Салим-ака чинит изразцы в Карши', "Salim aka Qarshida koshinlarni ta'mirlayapti", 'Salim-aka is mending tiles in Karshi'] },
    { k: 'talk', l: [
      ['salim', 'Первый узел это набережная. Там твой дед взял свою первую посылку. Они были вдвоём.', "Birinchi tugun — daryo bo'yi. Bobong birinchi jo'natmasini o'sha yerda olgan. Ular ikki kishi edi.", 'The first knot is the embankment. That is where your grandfather took his first parcel. There were two of them.'],
      ['me', 'Вдвоём? Он никогда об этом не говорил.', "Ikki kishi? U bu haqda hech qachon aytmagan.", 'Two of them? He never spoke about it.'],
      ['salim', 'Его друга звали Юнус. Поезжай, пока не стемнело совсем.', "Do'stining ismi Yunus edi. Qorong'i tushmasdan bor.", 'His friend was called Yunus. Go before it gets too dark.']] },
    { k: 'night', on: true },
    { k: 'go', at: [R, 'Набережная Кашкадарьи'], who: 'zuh', body: 'w_casual', limit: 1.9, goal: ['Успейте на набережную', "Daryo bo'yiga ulguring", 'Make it to the embankment in time'] },
    { k: 'talk', l: [['me', 'Сторож отдаёт жестяную коробку. Крышка слетела, снимки рассыпались в темноте!', "Qorovul tunuka quti berdi. Qopqog'i ochilib, suratlar qorong'ida sochilib ketdi!", 'The keeper hands over a tin box. The lid flew off and the photos scattered in the dark!']] },
    { k: 'find', n: 3, goal: ['Соберите старые снимки', "Eski suratlarni yig'ing", 'Collect the old photos'] },
    { k: 'night', on: false },
    { k: 'talk', l: [['me', 'Дед и Юнус под одной вывеской. На обороте: «Термез. Здесь мы поссорились».', "Bobom va Yunus bitta peshlavha ostida. Orqasida: «Termiz. Shu yerda urishib qoldik».", 'Grandfather and Yunus under one sign. On the back: “Termez. This is where we fell out.”']] }] },
  { id: 'letter', t: ['Письмо Юнусу', 'Yunusga maktub', 'A letter to Yunus'], pay: 900, steps: [
    { k: 'go', at: [M, 'Кокильдор-ота'], who: 'mad', goal: ['Мадина ждёт в Термезе, у Кокильдор-ота', "Madina Termizda, Ko'kildor ota yonida kutmoqda", 'Madina is waiting in Termez, by Kokildor-ota'] },
    { k: 'talk', l: [
      ['mad', 'Письмо вашего деда нашли при ремонте. Но его уже спрашивал парень на жёлтой машине.', "Bobongizning maktubi ta'mir paytida topildi. Lekin uni sariq mashinali bir yigit ham so'radi.", 'Your grandfather\'s letter turned up during repairs. But a young man in a yellow car has already asked for it.'],
      ['mad', 'Он как раз отъезжает. Узнайте, куда, только не спугните.', "U hozir jo'nayapti. Qayerga ketishini biling, faqat cho'chitib yubormang.", 'He is just leaving. Find out where he goes, but do not scare him off.']] },
    { k: 'tail', at: [M, 'Султан-Саодат'], sp: 14, foe: 'sar', goal: ['Проследите за Сардором', 'Sardorni kuzatib boring', 'Follow Sardor'] },
    { k: 'talk', l: [
      ['sar', 'Опять ты... Я просто смотрю. Бахром приезжает сюда каждый год. Здесь жил его отец, Юнус.', "Yana senmi... Shunchaki qarab turibman. Bahrom har yili shu yerga keladi. Bu yerda otasi Yunus yashagan.", 'You again... I am only looking. Bahrom comes here every year. His father Yunus lived here.'],
      ['mad', 'Тогда слушайте письмо: «Юнус, прости. Вывеску я повесил один, а дорогу мы строили вдвоём. Твоя половина ждёт в Нукусе».', "Unda maktubni eshiting: «Yunus, kechir. Peshlavhani yolg'iz osdim, yo'lni esa birga qurganmiz. Sening yarming Nukusda kutyapti».", 'Then listen to the letter: “Yunus, forgive me. I hung the sign alone, but we built the road together. Your half is waiting in Nukus.”']] },
    { k: 'choice', key: 'truth', who: 'mad', q: ['Бахром не знает об этом письме. Рассказать ему?', "Bahrom bu maktubdan bexabar. Unga aytasizmi?", 'Bahrom does not know about this letter. Will you tell him?'], o: [[['Рассказать сейчас', 'Hozir aytish', 'Tell him now'], true], [['Сначала найти посылку', "Avval jo'natmani topish", 'Find the parcel first'], false]] },
    { k: 'talk', if: ['truth', true], l: [['bah', 'Отец ждал этого письма до последнего дня... Мне нужно подумать.', "Otam bu maktubni so'nggi kunigacha kutgan... O'ylab ko'rishim kerak.", 'My father waited for this letter until his last day... I need to think.']] },
    { k: 'talk', if: ['truth', false], l: [['mad', 'Как знаете. Но у тайны короткие ноги: Сардор слышал всё.', "O'zingiz bilasiz. Lekin sirning oyog'i kalta: Sardor hammasini eshitdi.", 'As you wish. But secrets do not keep: Sardor heard everything.']] }] },
  { id: 'canvas', ch: ['Глава 7. Северный узел', '7-bob. Shimoliy tugun', 'Chapter 7. The northern knot'], t: ['Картина Юнуса', 'Yunusning surati', "Yunus's painting"], pay: 800, steps: [
    { k: 'go', at: [U, 'Вокзал Ургенча'], who: 'zuh', goal: ['Зухра-опа ждёт на вокзале Ургенча', 'Zuhra opa Urganch vokzalida kutmoqda', 'Zuhra-opa is waiting at Urgench station'] },
    { k: 'talk', l: [
      ['zuh', 'Юнус писал картины. Эту он подарил мне. На ней тот дом в Нукусе, где лежит посылка.', "Yunus rasm chizardi. Buni menga sovg'a qilgan. Unda jo'natma yotgan Nukusdagi uy tasvirlangan.", 'Yunus used to paint. He gave me this one. It shows the house in Nukus where the parcel is.'],
      ['zuh', 'Краска старая, сыплется. Одно касание, не больше! В музее Авесто её укрепят.', "Bo'yog'i eski, to'kilyapti. Bir marta tegsa bo'ldi, ortiq emas! Avesto muzeyida mustahkamlashadi.", 'The paint is old and flaking. One bump at most! They will fix it at the Avesto Museum.']] },
    { k: 'go', at: [U, 'Музей Авесто'], who: 'mad', body: 'w_suit', bumps: 1, goal: ['Довезите картину до музея', 'Suratni muzeyga yetkazing', 'Bring the painting to the museum'] },
    { k: 'talk', l: [['me', 'Под рамой ключ и надпись: «Нукус, вокзал, камера семь».', "Rom ostida kalit va yozuv bor: «Nukus, vokzal, yettinchi kamera».", 'Under the frame there is a key and a note: “Nukus, station, locker seven.”'], ['zuh', 'Полвека висела у меня на стене, а я и не знала!', "Yarim asr devorimda osilib turibdi-yu, bilmabman!", 'It hung on my wall for half a century and I never knew!']] }] },
  { id: 'north', t: ['Камера семь', 'Yettinchi kamera', 'Locker seven'], pay: 1000, steps: [
    { k: 'go', at: [X, 'Музей Савицкого'], who: 'zar', goal: ['Зарина прилетела в Нукус', 'Zarina Nukusga uchib keldi', 'Zarina has flown to Nukus'] },
    { k: 'talk', l: [['zar', 'Я проверила архив: старые камеры на вокзале сегодня вывозят. Навсегда!', "Arxivni tekshirdim: vokzaldagi eski kameralarni bugun olib ketishyapti. Butunlay!", 'I checked the archive: they are taking the old station lockers away today. For good!']] },
    { k: 'talk', if: ['truth', true], l: [['sar', 'Бахром просил помочь. Я позвоню на вокзал и задержу их, а ты гони!', "Bahrom yordam ber dedi. Men vokzalga qo'ng'iroq qilib, ularni ushlab turaman, sen hayda!", 'Bahrom asked me to help. I will call the station and hold them up, you drive!']] },
    { k: 'go', if: ['truth', true], at: [X, 'Вокзал'], who: 'zar', limit: 1.8, goal: ['Успейте на вокзал, пока камеры не увезли', 'Kameralarni olib ketishmasdan vokzalga yeting', 'Reach the station before the lockers are gone'] },
    { k: 'talk', if: ['truth', false], l: [['sar', 'Бахром знает про письмо, и он в ярости. Кто первый на вокзале, того и посылка!', "Bahrom maktubni bilib qoldi, g'azabda. Vokzalga kim birinchi yetsa, jo'natma o'shaniki!", 'Bahrom knows about the letter and he is furious. First to the station takes the parcel!']] },
    { k: 'race', if: ['truth', false], at: [X, 'Вокзал'], sp: 22, foe: 'sar', goal: ['Обгоните Сардора', "Sardordan o'zib keting", 'Beat Sardor'] },
    { k: 'talk', l: [
      ['zar', 'Успели! Камера семь, вот она. Открывай.', "Ulgurdik! Yettinchi kamera, mana u. Och.", 'We made it! Locker seven, here it is. Open it.'],
      ['me', 'Внутри половина старой вывески. На ней три буквы: «ДОШ».', "Ichida eski peshlavhaning yarmi. Unda shunday yozilgan: «DOSH».", 'Inside is half of an old sign. It reads “DOSH”.'],
      ['dil', 'А на чердаке гаража лежит вторая, «ЙЎЛ»! Дорога и друг. Одно слово, распиленное надвое.', "Garaj chordog'ida esa ikkinchisi yotibdi: «YO'L»! Yo'l va do'st. Ikkiga arralangan bitta so'z.", "And the other half, “YO'L”, is in the garage attic! Road and friend. One word, sawn in two."]] }] },
  { id: 'parcel', t: ['Пятая посылка', "Beshinchi jo'natma", 'The fifth parcel'], pay: 2500, steps: [
    { k: 'go', at: [T, 'Сквер'], who: 'bah', goal: ['Отвезите посылку Бахрому в Ташкент', "Jo'natmani Toshkentga, Bahromga olib boring", 'Take the parcel to Bahrom in Tashkent'] },
    { k: 'talk', if: ['truth', true], l: [['bah', 'Я прочёл письмо сто раз. Всю жизнь я строил «Чақмоқ» назло человеку, который просил прощения.', "Maktubni yuz marta o'qidim. Umr bo'yi «Chaqmoq»ni kechirim so'ragan odamga qasdma-qasd qurdim.", 'I have read the letter a hundred times. All my life I built “Chaqmoq” to spite a man who was asking for forgiveness.']] },
    { k: 'talk', if: ['truth', false], l: [
      ['bah', 'Почему я узнаю об этом от водителя? Вся ваша семья одинаковая: молчите до последнего!', "Nega buni haydovchidan eshitishim kerak? Butun oilangiz bir xil: oxirigacha jim yurasizlar!", 'Why do I hear this from a driver? Your whole family is the same: silent to the last!'],
      ['me', 'Он молчал пятьдесят лет и жалел об этом. Поэтому я здесь. Это ваше.', "U ellik yil jim yurdi va afsuslandi. Shuning uchun keldim. Bu sizniki.", 'He was silent for fifty years and regretted it. That is why I am here. This is yours.']] },
    { k: 'talk', l: [['bah', 'Почерк отца на обороте... Поехали. Эту вывеску надо собрать.', "Orqasida otamning yozuvi... Ketdik. Bu peshlavhani butun qilish kerak.", "My father's handwriting on the back... Let us go. This sign has to be put together."]] },
    { k: 'night', on: true },
    { k: 'go', at: [T, 'Чиланзар'], who: 'dil', slow: 70, bumps: 2, goal: ['Довезите вывеску до гаража', 'Peshlavhani garajga yetkazing', 'Bring the sign to the garage'] },
    { k: 'talk', if: ['help', true], l: [['tim', 'Держу лестницу! Кто бы сказал, что я буду вешать вывеску вместе с Бахромом.', "Narvonni ushlab turibman! Bahrom bilan birga peshlavha osaman deb kim o'ylabdi.", 'I have got the ladder! Who would have thought I would be hanging a sign with Bahrom.']] },
    { k: 'talk', if: ['help', false], l: [['usto', 'Второе сиденье больше не пустует. Дед бы улыбнулся.', "Ikkinchi o'rindiq endi bo'sh emas. Bobong jilmaygan bo'lardi.", 'The second seat is no longer empty. Your grandfather would smile.']] },
    { k: 'talk', l: [
      ['bah', '«Йўлдош» и «Чақмоқ» теперь ездят вместе. Быстро, но без злости.', "«Yo'ldosh» va «Chaqmoq» endi birga yuradi. Tez, lekin adovatsiz.", "“Yo'ldosh” and “Chaqmoq” ride together now. Fast, but without the anger."],
      ['dil', 'Тетрадь закончилась. Я купила новую. Первая страница твоя.', "Daftar tugadi. Yangisini oldim. Birinchi sahifasi seniki.", 'The notebook is full. I bought a new one. The first page is yours.']] },
    { k: 'night', on: false }] },
];
export const UI = {
  voices: ['Голоса героев', 'Qahramonlar ovozi', 'Character voices'],
  tomate: ['К другу', "Do'stimning oldiga", 'Go to my friend'], waitMate: ['ждём друга', "do'stimizni kutyapmiz", 'waiting for your friend'], waitYou: ['друг ждёт вас', "do'stingiz kutyapti", 'your friend is waiting for you'], cargo: ['груз у друга, вы сопровождаете', "yuk do'stingizda, siz hamrohsiz", 'your friend has the cargo, you escort'],
  both: ['Решаете вместе: нужен одинаковый ответ.', "Birga hal qilasiz: javob bir xil bo'lishi kerak.", 'You decide together: your answers must match.'], pickHost: ['Задание выбирает друг, который вас позвал.', "Topshiriqni sizni chaqirgan do'stingiz tanlaydi.", 'The friend who invited you picks the mission.'],
  next: ['Дальше', 'Davom', 'Next'], retry: ['Ещё раз', 'Yana bir bor', 'Try again'], quit: ['Закончить', 'Tugatish', 'Stop'], train: ['Доехать поездом', 'Poyezdda yetib olish', 'Take the train'], win: ['Задание выполнено', 'Topshiriq bajarildi', 'Mission complete'], left: ['Осталось', 'Qoldi', 'Left'], knocks: ['удары', 'zarbalar', 'knocks'],
  far: ['отстаёте!', 'ortda qolyapsiz!', 'falling behind!'], near: ['слишком близко!', 'juda yaqin!', 'too close!'], start: ['Старт!', 'Start!', 'Go!'], walk: ['выйдите из машины (F)', 'mashinadan tushing (F)', 'get out of the car (F)'], found: ['Нашли!', 'Topdingiz!', 'Found it!'],
  slow: ['не быстрее', "tezligi ko'pi bilan", 'no faster than'], kmh: ['км/ч', 'km/soat', 'km/h'], fast: ['слишком быстро!', 'juda tez!', 'too fast!'], close: ['рядом', 'yonida', 'close'],
  f_slow: ['Слишком быстро! Груз этого не выдержал.', "Juda tez! Yuk bunga chidamadi.", 'Too fast! The cargo could not take it.'], f_gone: ['Машина ушла.', 'Mashina qochib ketdi.', 'The car got away.'], f_raceb: ['Сардор приехал первым.', 'Sardor birinchi yetib keldi.', 'Sardor got there first.'], f_lostb: ['Вы потеряли Сардора из виду.', "Sardorni ko'zdan qochirdingiz.", 'You lost sight of Sardor.'], f_seenb: ['Сардор вас заметил.', 'Sardor sizni sezib qoldi.', 'Sardor noticed you.'],
  f_time: ['Время вышло.', 'Vaqt tugadi.', 'Time is up.'], f_bump: ['Груз разбился: слишком много ударов.', "Yuk sindi: zarbalar ko'p bo'ldi.", 'The cargo broke: too many knocks.'], f_race: ['Тимур приехал первым.', 'Temur birinchi yetib keldi.', 'Timur got there first.'], f_lost: ['Вы потеряли Тимура из виду.', "Temurni ko'zdan qochirdingiz.", 'You lost sight of Timur.'], f_seen: ['Тимур вас заметил.', 'Temur sizni sezib qoldi.', 'Timur noticed you.'], f_foot: ['Вы вышли из машины.', 'Mashinadan tushdingiz.', 'You got out of the car.'], f_road: ['Не получилось проложить путь.', "Yo'l topilmadi.", 'No route could be found.'],
};
