// «Медиа»: каталог ИИ-инструментов (только названия и официальные адреса) и подборка батлов недели.
const CATEGORIES = {
  chat: { icon: '💬', title: 'Чат-ассистенты' }, code: { icon: '💻', title: 'Код' }, image: { icon: '🖼️', title: 'Картинки' }, video: { icon: '🎬', title: 'Видео' },
  audio: { icon: '🎵', title: 'Музыка и голос' }, search: { icon: '🔎', title: 'Поиск и исследования' }, learn: { icon: '🎓', title: 'Учёба' }, play: { icon: '🧪', title: 'Песочницы промптов' },
};
const T = (name, url, category, desc, free = true) => ({ name, url, category, desc, free });
// Список для старта: адреса официальных сайтов. «free» — есть бесплатный доступ (условия у сервисов меняются).
const TOOLS = [
  T('Claude', 'https://claude.ai', 'chat', 'Ассистент Anthropic: тексты, анализ, код, длинные документы'),
  T('ChatGPT', 'https://chatgpt.com', 'chat', 'Ассистент OpenAI: диалог, тексты, картинки, голос'),
  T('Gemini', 'https://gemini.google.com', 'chat', 'Ассистент Google, связан с сервисами Google'),
  T('Microsoft Copilot', 'https://copilot.microsoft.com', 'chat', 'Ассистент Microsoft с поиском по интернету'),
  T('DeepSeek', 'https://chat.deepseek.com', 'chat', 'Открытые модели с сильным рассуждением'),
  T('Mistral Le Chat', 'https://chat.mistral.ai', 'chat', 'Ассистент европейской компании Mistral'),
  T('Claude Code', 'https://claude.com/claude-code', 'code', 'Агент для программирования в терминале и редакторе', false),
  T('GitHub Copilot', 'https://github.com/features/copilot', 'code', 'Подсказки кода прямо в редакторе'),
  T('Cursor', 'https://cursor.com', 'code', 'Редактор кода со встроенным ИИ'),
  T('Replit', 'https://replit.com', 'code', 'Среда в браузере: описали — получили приложение'),
  T('Midjourney', 'https://www.midjourney.com', 'image', 'Художественные изображения по описанию', false),
  T('Ideogram', 'https://ideogram.ai', 'image', 'Картинки с хорошо читаемым текстом'),
  T('Leonardo', 'https://leonardo.ai', 'image', 'Генерация и доработка изображений'),
  T('Stability AI', 'https://stability.ai', 'image', 'Модели Stable Diffusion'),
  T('Runway', 'https://runwayml.com', 'video', 'Видео по тексту и картинке, монтаж'),
  T('Pika', 'https://pika.art', 'video', 'Короткие видео и анимация по описанию'),
  T('Suno', 'https://suno.com', 'audio', 'Песни с вокалом по текстовому описанию'),
  T('ElevenLabs', 'https://elevenlabs.io', 'audio', 'Озвучка и клонирование голоса'),
  T('Perplexity', 'https://www.perplexity.ai', 'search', 'Поиск с ответами и ссылками на источники'),
  T('NotebookLM', 'https://notebooklm.google.com', 'search', 'Разбор ваших документов, конспекты и аудиообзоры'),
  T('Khan Academy', 'https://www.khanacademy.org', 'learn', 'Бесплатные курсы и ИИ-помощник для учёбы'),
  T('Duolingo', 'https://www.duolingo.com', 'learn', 'Языки с упражнениями и разговорной практикой'),
  T('Anthropic Console', 'https://console.anthropic.com', 'play', 'Песочница и API моделей Claude', false),
  T('OpenAI Playground', 'https://platform.openai.com/playground', 'play', 'Песочница и API моделей OpenAI', false),
  T('Google AI Studio', 'https://aistudio.google.com', 'play', 'Песочница моделей Gemini'),
  T('Hugging Face', 'https://huggingface.co', 'play', 'Открытые модели, демо и наборы данных'),
];
module.exports = { CATEGORIES, TOOLS };
