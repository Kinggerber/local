// Сквозное шифрование личных чатов Local (WebCrypto, без сторонних библиотек).
// У каждого устройства — своя пара ключей ECDH P-256; закрытый ключ создаётся в браузере как «невыгружаемый»
// и хранится в IndexedDB — на сервер он не попадает никогда. Каждое сообщение шифруется новым случайным ключом
// AES-256-GCM, а этот ключ «запечатывается» для каждого устройства обоих собеседников общим секретом ECDH → HKDF.
// Сервер видит только шифротекст, кому он адресован и время.
(function (root) {
  const subtle = (root.crypto || globalThis.crypto).subtle;
  const rnd = (n) => (root.crypto || globalThis.crypto).getRandomValues(new Uint8Array(n));
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => { const bin = atob(String(s)); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const ALG = { name: 'ECDH', namedCurve: 'P-256' };
  const INFO = enc.encode('local-e2e-v1');

  // новая пара ключей устройства: закрытый — невыгружаемый
  async function newDevice() {
    const kp = await subtle.generateKey(ALG, false, ['deriveBits']);
    return { priv: kp.privateKey, pub: b64(await subtle.exportKey('raw', kp.publicKey)) };
  }
  const pubCache = new Map(), wrapCache = new Map();
  async function importPub(pub) {
    if (!pubCache.has(pub)) {
      const raw = unb64(pub);
      if (raw.length !== 65 || raw[0] !== 4) throw new Error('bad key');
      pubCache.set(pub, subtle.importKey('raw', raw, ALG, false, []));
    }
    return pubCache.get(pub);
  }
  // общий ключ пары устройств: ECDH → HKDF-SHA-256 (соль — оба открытых ключа по порядку) → AES-GCM
  async function pairKey(myPriv, myPub, theirPub) {
    const k = myPub + '|' + theirPub;
    if (!wrapCache.has(k)) wrapCache.set(k, (async () => {
      const bits = await subtle.deriveBits({ name: 'ECDH', public: await importPub(theirPub) }, myPriv, 256);
      const hk = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
      const salt = enc.encode([myPub, theirPub].sort().join('|'));
      return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: INFO }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    })());
    return wrapCache.get(k);
  }
  // me = { id, priv, pub }; to = [{ id, pub }] — все устройства собеседника и свои (включая это)
  async function seal(payload, me, to) {
    const mk = rnd(32), iv = rnd(12);
    const key = await subtle.importKey('raw', mk, 'AES-GCM', false, ['encrypt']);
    const aad = enc.encode('msg|' + me.id);
    const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, enc.encode(JSON.stringify(payload)));
    const keys = {};
    for (const d of to) {
      const wiv = rnd(12);
      const wk = await subtle.encrypt({ name: 'AES-GCM', iv: wiv, additionalData: enc.encode('key|' + me.id + '|' + d.id) }, await pairKey(me.priv, me.pub, d.pub), mk);
      keys[d.id] = { iv: b64(wiv), wk: b64(wk) };
    }
    mk.fill(0);
    return { v: 1, dev: me.id, iv: b64(iv), ct: b64(ct), keys };
  }
  // расшифровка: нужен ключ этого устройства и открытый ключ устройства отправителя
  async function open(box, me, senderPub) {
    const slot = box?.keys?.[me.id];
    if (!slot) throw new Error('not for this device');
    const mk = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(slot.iv), additionalData: enc.encode('key|' + box.dev + '|' + me.id) }, await pairKey(me.priv, me.pub, senderPub), unb64(slot.wk)));
    const key = await subtle.importKey('raw', mk, 'AES-GCM', false, ['decrypt']);
    mk.fill(0);
    const pt = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: enc.encode('msg|' + box.dev) }, key, unb64(box.ct));
    return JSON.parse(dec.decode(pt));
  }
  // файлы (фото): свой случайный ключ, он едет внутри зашифрованного сообщения
  async function sealFile(bytes) {
    const k = rnd(32), iv = rnd(12);
    const key = await subtle.importKey('raw', k, 'AES-GCM', false, ['encrypt']);
    const data = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
    return { data, k: b64(k), iv: b64(iv) };
  }
  async function openFile(bytes, k, iv) {
    const key = await subtle.importKey('raw', unb64(k), 'AES-GCM', false, ['decrypt']);
    return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, bytes));
  }
  // код безопасности: одинаковый у обоих собеседников, меняется при появлении нового устройства.
  // Сверьте его при встрече или по телефону — тогда подменить ключи незаметно (даже серверу) не выйдет.
  async function safetyCode(pubsA, pubsB) {
    const side = (p) => [...p].sort().join(',');
    const sides = [side(pubsA), side(pubsB)].sort();
    let h = enc.encode('local-safety-v1|' + sides.join('|'));
    for (let i = 0; i < 1024; i++) h = new Uint8Array(await subtle.digest('SHA-256', h)); // растягивание — против подбора похожего кода
    const out = [];
    for (let i = 0; i < 12; i++) out.push(String(((h[i * 2] << 8) | h[i * 2 + 1]) % 100000).padStart(5, '0'));
    return out.join(' ');
  }
  // перенесённые чаты: у каждого архива свой ключ (32 байта), он запечатан для своих устройств через seal().
  // Сообщения и описание архива — AES-256-GCM этим ключом; aad привязывает шифротекст к месту (описание / архив).
  const akCache = new Map();
  const akKey = (ak) => { if (!akCache.has(ak)) akCache.set(ak, subtle.importKey('raw', unb64(ak), 'AES-GCM', false, ['encrypt', 'decrypt'])); return akCache.get(ak); };
  const archiveKey = () => b64(rnd(32));
  async function aseal(ak, payload, aad) {
    const iv = rnd(12);
    const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, await akKey(ak), enc.encode(JSON.stringify(payload)));
    return { v: 2, iv: b64(iv), ct: b64(ct) };
  }
  async function aopen(ak, box, aad) {
    if (box?.v !== 2) throw new Error('bad box');
    return JSON.parse(dec.decode(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: enc.encode(aad) }, await akKey(ak), unb64(box.ct))));
  }
  const E2E = { newDevice, seal, open, sealFile, openFile, safetyCode, archiveKey, aseal, aopen, b64, unb64, supported: !!subtle };
  if (typeof module !== 'undefined' && module.exports) module.exports = E2E; else root.E2E = E2E;
})(typeof window !== 'undefined' ? window : globalThis);
