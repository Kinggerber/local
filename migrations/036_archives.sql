-- Перенесённые чаты (из Telegram, WhatsApp, Instagram и др.): архив только для владельца.
-- Ключ архива зашифрован для устройств владельца (akey), название и участники — этим ключом (ameta),
-- сообщения — тоже им (messages.enc с v = 2). Сервер видит только количество и размер.
ALTER TABLE conversations ADD COLUMN akey JSONB;
ALTER TABLE conversations ADD COLUMN ameta JSONB;
