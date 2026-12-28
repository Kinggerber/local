# Данные «Большой карты»

- **Дороги, здания, деревья, вода, названия** — © участники OpenStreetMap, лицензия ODbL 1.0 (https://www.openstreetmap.org/copyright). Производная база — файлы этой папки, доступна на тех же условиях ODbL.
- **Рельеф** — Terrain Tiles (Mapzen / AWS Open Data): SRTM, GMTED2010, ETOPO1 и другие источники (https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- **Граница страны** — Natural Earth, общественное достояние.

Где в данных нет высоты дома или ширины дороги, они подобраны по виду объекта и числу полос. Собирает `tools/build-big.py` из данных, скачанных `tools/fetch-big.py`.
