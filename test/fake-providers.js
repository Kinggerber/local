// Поддельные OpenAI-совместимый API и Gemini для тестов: стримят эталонное решение задачи,
// имя функции которой встретилось в последнем промпте. GET /last отдаёт последний запрос.
const http = require('node:http');
const challenges = require('../challenges');

const PORT = Number(process.env.FAKE_PROVIDERS_PORT || 4998);
const KEYS = { openai: 'test-openai-key', gemini: 'test-gemini-key' };
let last = null;

// «Вредная» страница для проверки предпросмотра: пытается достать данные сайта и отправить запрос
const EVIL = `<!doctype html><html><head><title>evil</title></head><body><p id="r">running</p><script>
const out = [];
try { out.push('parent:' + parent.document.cookie.length); } catch (e) { out.push('parent:blocked'); }
try { out.push('storage:' + localStorage.length); } catch (e) { out.push('storage:blocked'); }
try { out.push('cookie:' + document.cookie.length); } catch (e) { out.push('cookie:blocked'); }
fetch('/api/me').then(() => out.push('fetch:ok'), () => out.push('fetch:blocked'))
  .finally(() => { document.getElementById('r').textContent = out.join(','); });
</script></body></html>`;

function answerFor(text) {
  if (text.includes('evil-page')) return 'Страница:\n\n```html\n' + EVIL + '\n```\n';
  const c = challenges.find((x) => text.includes(x.fnName)) || challenges.find((x) => x.slug === 'slugify');
  return `Решение:\n\n\`\`\`js\n${c.reference}\n\`\`\`\n`;
}
const chunks = (s) => s.match(/[\s\S]{1,7}/g);

const server = http.createServer((req, res) => {
  if (req.url === '/last') return res.end(JSON.stringify(last));
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const json = body ? JSON.parse(body) : {};
    last = { url: req.url, headers: req.headers, body: json };
    const sse = (events) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const e of events) res.write(`data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`);
      res.end();
    };

    if (req.url === '/openai/v1/chat/completions') {
      if (req.headers.authorization !== `Bearer ${KEYS.openai}`) return res.writeHead(401).end('{"error":{"message":"bad key"}}');
      if (json.model === 'broken') return res.writeHead(500).end('{"error":{"message":"overloaded"}}');
      const text = answerFor(json.messages.at(-1).content);
      return sse([
        ...chunks(text).map((t) => ({ choices: [{ delta: { content: t } }] })),
        { choices: [], usage: { prompt_tokens: 42, completion_tokens: 17 } },
        '[DONE]',
      ]);
    }
    const m = req.url.match(/^\/gemini\/v1beta\/models\/([^:]+):streamGenerateContent\?alt=sse$/);
    if (m) {
      if (req.headers['x-goog-api-key'] !== KEYS.gemini) return res.writeHead(403).end('{"error":{"message":"bad key"}}');
      const text = answerFor(json.contents.at(-1).parts[0].text);
      const parts = chunks(text);
      return sse(parts.map((t, i) => ({
        candidates: [{ content: { role: 'model', parts: [{ text: t }] }, ...(i === parts.length - 1 ? { finishReason: 'STOP' } : {}) }],
        ...(i === parts.length - 1 ? { usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 20 } } : {}),
      })));
    }
    res.writeHead(404).end();
  });
});

if (require.main === module) server.listen(PORT, () => console.log(`fake providers on ${PORT}`));
module.exports = { server, PORT, KEYS };
