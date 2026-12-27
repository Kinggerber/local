// Своя лента: проверка поста, хэштеги, проверка фото по содержимому, удаление EXIF/GPS, порядок ленты.
const P = require('../posts');
const { assert } = require('./helpers');

// ---- пост ----
let v = P.validatePost({ text: 'Пробежка 10 км! #бег #Утро #бег', photos: [], visibility: 'friends', place: 'Парк Навруз' });
assert(v.post.tags.join() === 'бег,утро' && v.post.topics.includes('running') && v.post.visibility === 'friends' && v.post.place === 'Парк Навруз', 'хэштеги без повторов, тема, видимость, место');
assert(/Нужен текст или фото/.test(P.validatePost({ text: '   ' }).error), 'пустой пост отклонён');
assert(/2000/.test(P.validatePost({ text: 'x'.repeat(2001) }).error), 'слишком длинный текст');
assert(/Не больше 4 фото/.test(P.validatePost({ photos: ['a', 'b', 'c', 'd', 'e'] }).error) && !P.validatePost({ photos: ['a', 'b', 'c', 'd', 'e'] }, { premium: true }).error, 'фото: 4 у обычного, до 10 в Plus и Pro');
assert(P.validatePost({ photos: ['a', 'a'] }).post.photos.length === 1, 'одно фото дважды не добавить');
assert(/одно фото/.test(P.validatePost({ story: true, photos: [] }).error) && P.validatePost({ story: true, photos: ['a'], visibility: 'everyone' }).post.visibility === 'friends', 'история: одно фото и только для друзей');
assert(/клуб/.test(P.validatePost({ text: 'x', visibility: 'club' }).error), 'пост для клуба — нужен клуб');
assert(P.validatePost({ text: 'ну ты сука' }).post.text.includes('****'), 'фильтр мата');
assert(P.validatePost({ text: 'a‮b' }).post.text === 'ab', 'невидимые управляющие символы убраны');

// ---- фото: тип по содержимому ----
const seg = (m, str) => { const d = Buffer.from(str, 'latin1'), h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(d.length + 2, 2); return Buffer.concat([h, d]); };
const jpegWithExif = Buffer.concat([
  Buffer.from([0xff, 0xd8]), // SOI
  Buffer.from([0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1'), // APP0 (оставляем)
  seg(0xe1, 'Exif\0\0GPS 41.3111 69.2797 iPhone'), // APP1: EXIF с GPS
  Buffer.from([0xff, 0xfe, 0x00, 0x08]), Buffer.from('secret', 'latin1'), // комментарий
  Buffer.from([0xff, 0xdb, 0x00, 0x04, 0x00, 0x00]), // DQT
  Buffer.from([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0x33, 0xff, 0xd9]), // SOS + данные + EOI
]);
let r = P.preparePhoto(jpegWithExif);
assert(r.mime === 'image/jpeg' && !r.data.toString('latin1').includes('GPS') && !r.data.toString('latin1').includes('secret') && r.data.toString('latin1').includes('JFIF'), 'JPEG: EXIF с GPS и комментарий удалены, остальное цело');
assert(r.data.slice(-9).equals(Buffer.from([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0x33, 0xff, 0xd9])), 'JPEG: данные изображения не тронуты');

const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); return b; };
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', Buffer.alloc(13)), chunk('eXIf', Buffer.from('GPS 41.3')), chunk('tEXt', Buffer.from('Author\0me')), chunk('IDAT', Buffer.from('pixels')), chunk('IEND', Buffer.alloc(0))]);
r = P.preparePhoto(png);
assert(r.mime === 'image/png' && !/GPS|Author/.test(r.data.toString('latin1')) && r.data.toString('latin1').includes('pixels') && r.data.toString('latin1').endsWith('IEND\0\0\0\0'), 'PNG: eXIf и текст удалены');

const wchunk = (type, data) => { const pad = data.length % 2; const b = Buffer.alloc(8 + data.length + pad); b.write(type, 0, 'latin1'); b.writeUInt32LE(data.length, 4); data.copy(b, 8); return b; };
const vp8x = Buffer.alloc(10); vp8x[0] = 0x08 | 0x04 | 0x10;
const wbody = Buffer.concat([wchunk('VP8X', vp8x), wchunk('VP8 ', Buffer.from('imagedata')), wchunk('EXIF', Buffer.from('GPS 41.3 69.2')), wchunk('XMP ', Buffer.from('<x:xmp/>'))]);
const whead = Buffer.alloc(12); whead.write('RIFF', 0, 'latin1'); whead.writeUInt32LE(4 + wbody.length, 4); whead.write('WEBP', 8, 'latin1');
r = P.preparePhoto(Buffer.concat([whead, wbody]));
assert(r.mime === 'image/webp' && !/GPS|xmp/.test(r.data.toString('latin1')) && r.data.toString('latin1').includes('imagedata'), 'WebP: EXIF и XMP удалены');
assert(r.data.readUInt32LE(4) === r.data.length - 8 && (r.data[20] & 0x0c) === 0 && (r.data[20] & 0x10) === 0x10, 'WebP: размер и флаги поправлены');

assert(/JPEG, PNG или WebP/.test(P.preparePhoto(Buffer.from('<html><script>alert(1)</script></html>')).error), 'HTML под видом фото отклонён');
assert(/JPEG, PNG или WebP/.test(P.preparePhoto(Buffer.from('GIF89a......')).error), 'GIF не принимается');
assert(/повреждён/.test(P.preparePhoto(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0x00])).error), 'битый JPEG отклонён');
assert(/8 МБ/.test(P.preparePhoto(Buffer.alloc(P.PHOTO_MAX + 1)).error), 'больше 8 МБ — нельзя');

// ---- порядок ленты ----
const now = new Date('2026-11-27T12:00:00Z');
const h = (n) => new Date(now - n * 3600000);
const list = P.rankPosts([
  { id: 'old', created_at: h(72), likes: 0 },
  { id: 'friend', created_at: h(5), is_friend: true, likes: 0 },
  { id: 'fresh', created_at: h(1), likes: 0 },
  { id: 'run', created_at: h(5), topics: ['running'], likes: 0 },
  { id: 'seen', created_at: h(1), likes: 0, me_seen: true },
], { interests: { running: 60 }, now });
assert(list[0].id === 'run' && list[1].id === 'friend' && list[list.length - 1].id === 'old', 'интерес и друзья выше, старое ниже');
assert(list.findIndex((x) => x.id === 'seen') > list.findIndex((x) => x.id === 'fresh'), 'уже увиденное ниже');
assert(list[0].why.some((w) => /Бег/.test(w)) && list[1].why.includes('от друга'), 'объяснение');
console.log('POSTS UNIT: все проверки пройдены');
