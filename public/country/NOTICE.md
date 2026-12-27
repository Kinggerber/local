# Карта Узбекистана

Собрана скриптом `tools/build-uz.py`.

- **Natural Earth** (https://www.naturalearthdata.com) — граница страны, области, реки, озёра, дороги, города. Общественное достояние.
- **Рельеф** — Terrain Tiles (Mapzen, Amazon Web Services Open Data: https://registry.opendata.aws/terrain-tiles/).
  Источники высот в этих тайлах: SRTM и GMTED2010 (USGS), ETOPO1 (NOAA) и другие —
  полный список и условия: https://github.com/tilezen/joerd/blob/master/docs/attribution.md

- **Трассы** (`tracks.json`) — осевые линии трасс «Формулы UZ» (`public/formula/*.json`), © участники OpenStreetMap, лицензия ODbL (https://www.openstreetmap.org/copyright). Уменьшены, чтобы поместиться рядом с городом; собирает `tools/build-uz-tracks.py`.
- **Настоящие кварталы** (`osm-districts.json`) — контуры и высоты зданий, улицы, газоны, вода и деревья вокруг парков «Формулы UZ», © участники OpenStreetMap, ODbL (https://www.openstreetmap.org/copyright). Исторические центры и центры остальных городов скачаны через Overpass API (`tools/fetch-uz-osm.py`, файлы `tools/osm-src/`), включая части зданий (`building:part`) с высотами и формой крыши. Вырезан круг плотной застройки, в натуральную величину; собирает `tools/build-uz-osm.py`. Квартал ставится внутри города со стороны настоящего места (город на карте сжат, поэтому расстояние до центра меньше настоящего).

Масштаб игрового мира — 1:100 по горизонтали, высоты преувеличены в 4 раза (1:25).
Зоны (пустыня, оазисы, плато) — упрощённая оценка по рельефу и рекам, не точная карта землепользования.
