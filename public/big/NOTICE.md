# Данные «Большой карты»

- **Дороги, здания, деревья, вода, названия** — © участники OpenStreetMap, лицензия ODbL 1.0 (https://www.openstreetmap.org/copyright). Производная база — файлы этой папки, доступна на тех же условиях ODbL.
- **Рельеф** — Terrain Tiles (Mapzen / AWS Open Data): SRTM, GMTED2010, ETOPO1 и другие источники (https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- **Граница страны** — Natural Earth, общественное достояние.

Вывески, входы, остановки, скамейки и заборы — тоже из OSM; имена людей с вывесок заменены общим словом. Где в данных нет высоты дома, ширины дороги, цвета и отделки фасада, они подобраны по виду объекта; глухие стены вдоль улиц махаллей — примерные. Собирает `tools/build-big.py` из данных, скачанных `tools/fetch-big.py`.
- **Места и часы работы** (`doors-*.json.gz`) и **трассы** (`tracks.json.gz`) — © участники OpenStreetMap, лицензия ODbL (https://www.openstreetmap.org/copyright). Имена людей в названиях заменены общими словами.
