// Провайдеры моделей. Интерфейс: stream(messages, onDelta, { challenge }) -> { text, tokensIn, tokensOut }
// messages: [{ role: 'user'|'assistant', content: string }]

const { SYSTEM_FREE, mockPage } = require('./freeform');
const { SYSTEM_SCENE, mockScene } = require('./scene3d');
const { SYSTEM_TEXT, mockText } = require('./creative');
// подсказка модели по виду задачи: функция, страница или 3D-сцена
const systemFor = (challenge) => (challenge?.kind === 'text' ? SYSTEM_TEXT : challenge?.kind === 'scene' ? SYSTEM_SCENE : challenge?.kind === 'free' ? SYSTEM_FREE : SYSTEM);

const SYSTEM =
  'Ты участвуешь в батле по vibe coding. Отвечай кратко: одна функция на JavaScript ' +
  'в блоке ```js```, без примеров вызова и без лишнего текста.';

// ---------------------------------------------------------------------
// Mock: работает без ключа. Качество кода зависит от того, насколько
// точно промпт описал требования, поэтому батл остаётся честным.
// ---------------------------------------------------------------------
function mockProvider() {
  return {
    provider: 'mock',
    key: 'mock-coder',
    name: 'Mock Coder',
    // Код зависит от того, насколько полно промпты описали требования задачи:
    // упомянуты все группы ключевых слов -> эталонное решение, иначе типичное слабое.
    async stream(messages, onDelta, { challenge } = {}) {
      const all = messages
        .filter((m) => m.role === 'user')
        .map((m) => m.content.toLowerCase())
        .join(' ');
      if (challenge?.kind === 'text') return emit(mockText(messages.filter((m) => m.role === 'user').map((m) => m.content), challenge), all, onDelta);
      if (challenge?.kind === 'scene') {
        return emit(mockScene(messages.filter((m) => m.role === 'user').map((m) => m.content), challenge), all, onDelta);
      }
      if (challenge?.kind === 'free') {
        const prompts = messages.filter((m) => m.role === 'user').map((m) => m.content);
        const page = `Готово, страница по вашему описанию:\n\n\`\`\`html\n${mockPage(prompts, challenge)}\n\`\`\`\n`;
        return emit(page, all, onDelta);
      }
      const groups = challenge?.requirements || [];
      const covered = groups.filter((g) => g.some((w) => all.includes(w.toLowerCase()))).length;
      // Промпт вообще не о задаче (нет ни имени функции, ни требований): отвечаем на то, что попросили,
      // как ответила бы настоящая модель. Иначе тестовая модель «подглядывала» бы в условие.
      const onTopic = !challenge || all.includes(challenge.fnName.toLowerCase()) || covered > 0;
      const code = !onTopic ? null : covered === groups.length ? challenge.reference : challenge.naive;
      // не о задаче: просили страницу — делает страницу, иначе пишет какую-то функцию, но не ту
      const askedPage = /сайт|лендинг|страниц|html|landing|page/.test(all);
      const offTopic = askedPage
        ? 'Сделал по вашему запросу:\n\n```html\n<!doctype html>\n<title>Страница</title>\n<h1>Заголовок</h1>\n<p>Текст по вашему описанию.</p>\n```\n'
        : 'Сделал по вашему запросу:\n\n```js\nfunction solve(input) {\n  return String(input).split(/\\s+/);\n}\n```\n';
      const text = code
        ? `Вот решение:\n\n\`\`\`js\n${code}\n\`\`\`\n`
        : onTopic
          ? 'Не понял задачу, уточните, какую функцию написать.\n'
          : offTopic;

      return emit(text, all, onDelta);
    },
  };
}

// ---------------------------------------------------------------------
// Anthropic (Claude). Включается, если задан ANTHROPIC_API_KEY.
// ---------------------------------------------------------------------
function claudeProvider() {
  const Anthropic = require('@anthropic-ai/sdk').default;
  const client = new Anthropic();
  const model = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
  return {
    provider: 'anthropic',
    key: model,
    name: 'Claude',
    async stream(messages, onDelta, ctx = {}) {
      // fallbacks: 'default' - если запрос отклонён классификатором,
      // сервер сам повторит его на подходящей модели.
      const stream = client.beta.messages.stream({
        model,
        max_tokens: ctx.challenge?.kind === 'free' ? 16000 : ctx.challenge?.kind === 'scene' ? 12000 : 4000, // функция короткая, страница длиннее
        system: systemFor(ctx.challenge),
        output_config: { effort: 'low' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        messages,
      });
      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          onDelta(event.delta.text);
        }
      }
      const msg = await stream.finalMessage();
      if (msg.stop_reason === 'refusal') throw new Error('Модель отклонила запрос');
      const text = msg.content
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('');
      return { text, tokensIn: msg.usage.input_tokens, tokensOut: msg.usage.output_tokens };
    },
  };
}

// ---------------------------------------------------------------------
// Общее для HTTP-провайдеров: запрос со стримом Server-Sent Events
// ---------------------------------------------------------------------
const TIMEOUT_MS = Number(process.env.PROVIDER_TIMEOUT_MS || 120_000);

async function* sse(url, init) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) {
    // тело ошибки обрезаем: в нём не должно быть ключа, но и логировать его целиком незачем
    const body = (await res.text().catch(() => '')).slice(0, 200);
    throw new Error(`провайдер ответил ${res.status}: ${body}`);
  }
  const decoder = new TextDecoder();
  let buf = '';
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, '');
      buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      if (data) yield JSON.parse(data);
    }
  }
}

// ---------------------------------------------------------------------
// OpenAI-совместимый API (Chat Completions). Подходит для OpenAI и сервисов с тем же API
// (Llama, Mistral и др.): задайте OPENAI_BASE_URL. Включается при OPENAI_API_KEY и OPENAI_MODEL.
// ---------------------------------------------------------------------
function openaiProvider() {
  const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.OPENAI_MODEL;
  return {
    provider: 'openai',
    key: model,
    name: process.env.OPENAI_DISPLAY_NAME || 'GPT',
    async stream(messages, onDelta, ctx = {}) {
      let text = '';
      let usage = null;
      const events = sse(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body: JSON.stringify({
          model,
          stream: true,
          stream_options: { include_usage: true },
          messages: [{ role: 'system', content: systemFor(ctx.challenge) }, ...messages],
        }),
      });
      for await (const ev of events) {
        if (ev.error) throw new Error(`провайдер: ${ev.error.message || 'ошибка'}`);
        const delta = ev.choices?.[0]?.delta?.content;
        if (delta) {
          text += delta;
          onDelta(delta);
        }
        if (ev.usage) usage = ev.usage;
      }
      return { text, tokensIn: usage?.prompt_tokens ?? 0, tokensOut: usage?.completion_tokens ?? 0 };
    },
  };
}

// ---------------------------------------------------------------------
// Google Gemini (Generative Language API, streamGenerateContent).
// Включается при GEMINI_API_KEY и GEMINI_MODEL.
// ---------------------------------------------------------------------
function geminiProvider() {
  const base = (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
  const model = process.env.GEMINI_MODEL;
  return {
    provider: 'google',
    key: model,
    name: process.env.GEMINI_DISPLAY_NAME || 'Gemini',
    async stream(messages, onDelta, ctx = {}) {
      let text = '';
      let usage = null;
      const events = sse(`${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        // ключ в заголовке, а не в адресе: адреса попадают в логи прокси
        headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemFor(ctx.challenge) }] },
          contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        }),
      });
      for await (const ev of events) {
        if (ev.error) throw new Error(`провайдер: ${ev.error.message || 'ошибка'}`);
        const cand = ev.candidates?.[0];
        const delta = (cand?.content?.parts || []).map((p) => p.text || '').join('');
        if (delta) {
          text += delta;
          onDelta(delta);
        }
        if (cand?.finishReason === 'SAFETY') throw new Error('Модель отклонила запрос');
        if (ev.usageMetadata) usage = ev.usageMetadata;
      }
      return { text, tokensIn: usage?.promptTokenCount ?? 0, tokensOut: usage?.candidatesTokenCount ?? 0 };
    },
  };
}

// Имитация стрима тестовой модели: ~80 кусков, чтобы и длинная страница печаталась пару секунд
async function emit(text, prompt, onDelta) {
  const size = Math.max(6, Math.ceil(text.length / 80));
  const chunks = text.match(new RegExp(`[\\s\\S]{1,${size}}`, 'g'));
  await sleep(250); // "время до первого токена"
  for (const c of chunks) {
    onDelta(c);
    await sleep(25);
  }
  return { text, tokensIn: Math.round(prompt.length / 4) + 40, tokensOut: Math.round(text.length / 4) };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Включаем тех, для кого заданы ключ и модель. Без модели провайдер не включается:
// названия моделей меняются, поэтому их задают явно, а не зашивают в код.
const providers = [mockProvider()];
if (process.env.ANTHROPIC_API_KEY) providers.push(claudeProvider());
for (const [name, keyVar, modelVar, make] of [
  ['OpenAI-совместимый', 'OPENAI_API_KEY', 'OPENAI_MODEL', openaiProvider],
  ['Gemini', 'GEMINI_API_KEY', 'GEMINI_MODEL', geminiProvider],
]) {
  if (process.env[keyVar] && process.env[modelVar]) providers.push(make());
  else if (process.env[keyVar]) console.warn(`${name}: задан ${keyVar}, но нет ${modelVar}, провайдер выключен`);
}

module.exports = {
  list: () => providers.map((p) => ({ provider: p.provider, key: p.key, name: p.name })),
  get: (key) => providers.find((p) => p.key === key) || providers[0],
  find: (key) => providers.find((p) => p.key === key) || null, // без подстановки: для повторных запусков нужна именно та модель
};
