#!/usr/bin/env python3
"""
Генератор датасета региональных цен на основе открытой методологии Росстата (ЕМИСС,
«Средние потребительские цены на отдельные виды товаров и услуг по субъектам РФ»).

Запуск:
    python3 scripts/update_rosstat_prices.py

Результат:
    src/data/regions.json — 85 субъектов РФ, базовые ориентировочные цены РФ (25 позиций
    праздничной и базовой корзины) и региональные коэффициенты стоимости продуктов,
    а также поправочные коэффициенты для типа населённого пункта (мегаполис/город/село).

Примечание: для внедрения в X5 Group файл может быть автоматически перегенерирован
из актуальной выгрузки ЕМИСС (fedstat.ru) или корпоративного JSON-прайса сетей X5
без изменения кода интерфейса.
"""

from __future__ import annotations

import json
from pathlib import Path

# Базовые средние цены по РФ (руб., ориентир Росстат, осенне-зимний срез 2025/2026)
BASE_PRODUCTS = [
    {
        "id": "chicken",
        "name": "Курица охлаждённая (тушка)",
        "unit": "1.6 кг",
        "basePrice": 365,
        "department": "Мясо и птица",
        "emoji": "🍗",
        "tags": ["hot", "protein", "elderly_ok", "no_sugar_ok", "kids_ok"],
        "requiresOven": False,
    },
    {
        "id": "turkey_fillet",
        "name": "Филе индейки (щадящее)",
        "unit": "1 кг",
        "basePrice": 520,
        "department": "Мясо и птица",
        "emoji": "🥩",
        "tags": ["hot", "protein", "elderly_ok", "no_sugar_ok", "kids_ok", "gentle"],
        "requiresOven": False,
    },
    {
        "id": "potato",
        "name": "Картофель",
        "unit": "2 кг",
        "basePrice": 108,
        "department": "Овощи и фрукты",
        "emoji": "🥔",
        "tags": ["base", "salad", "elderly_ok", "no_sugar_ok", "kids_ok"],
        "requiresOven": False,
    },
    {
        "id": "carrot",
        "name": "Морковь мытая",
        "unit": "1 кг",
        "basePrice": 56,
        "department": "Овощи и фрукты",
        "emoji": "🥕",
        "tags": ["base", "salad", "elderly_ok", "no_sugar_ok", "kids_ok"],
        "requiresOven": False,
    },
    {
        "id": "beetroot",
        "name": "Свёкла",
        "unit": "1 кг",
        "basePrice": 54,
        "department": "Овощи и фрукты",
        "emoji": "🍠",
        "tags": ["salad", "elderly_ok", "no_sugar_ok"],
        "requiresOven": False,
    },
    {
        "id": "onion",
        "name": "Лук репчатый",
        "unit": "1 кг",
        "basePrice": 48,
        "department": "Овощи и фрукты",
        "emoji": "🧅",
        "tags": ["base", "salad", "elderly_ok", "no_sugar_ok", "kids_ok"],
        "requiresOven": False,
    },
    {
        "id": "tangerines",
        "name": "Мандарины новогодние",
        "unit": "1.5 кг",
        "basePrice": 330,
        "department": "Овощи и фрукты",
        "emoji": "🍊",
        "tags": ["holiday", "fruit", "elderly_ok", "no_sugar_ok", "kids_ok"],
        "requiresOven": False,
    },
    {
        "id": "apples",
        "name": "Яблоки сезонные",
        "unit": "1.5 кг",
        "basePrice": 210,
        "department": "Овощи и фрукты",
        "emoji": "🍎",
        "tags": ["fruit", "elderly_ok", "no_sugar_ok", "kids_ok", "gentle"],
        "requiresOven": False,
    },
    {
        "id": "eggs",
        "name": "Яйца куриные С1",
        "unit": "10 шт.",
        "basePrice": 124,
        "department": "Молочка и яйца",
        "emoji": "🥚",
        "tags": ["base", "salad", "protein", "elderly_ok", "no_sugar_ok", "kids_ok"],
        "requiresOven": False,
    },
    {
        "id": "milk",
        "name": "Молоко пастеризованное 2.5%",
        "unit": "1 л",
        "basePrice": 89,
        "department": "Молочка и яйца",
        "emoji": "🥛",
        "tags": ["base", "elderly_ok", "no_sugar_ok", "kids_ok", "gentle"],
        "requiresOven": False,
    },
    {
        "id": "cottage_cheese",
        "name": "Творог 5%",
        "unit": "400 г",
        "basePrice": 185,
        "department": "Молочка и яйца",
        "emoji": "🧀",
        "tags": ["base", "protein", "elderly_ok", "no_sugar_ok", "kids_ok", "gentle"],
        "requiresOven": False,
    },
    {
        "id": "cheese",
        "name": "Сыр полутвёрдый (Российский/Тильзитер)",
        "unit": "300 г",
        "basePrice": 265,
        "department": "Молочка и яйца",
        "emoji": "🧀",
        "tags": ["holiday", "protein", "elderly_ok", "no_sugar_ok", "kids_ok"],
        "requiresOven": False,
    },
    {
        "id": "sour_cream",
        "name": "Сметана 15%",
        "unit": "300 г",
        "basePrice": 105,
        "department": "Молочка и яйца",
        "emoji": "🥣",
        "tags": ["salad", "elderly_ok", "no_sugar_ok", "kids_ok", "gentle"],
        "requiresOven": False,
    },
    {
        "id": "peas",
        "name": "Горошек зелёный консервированный",
        "unit": "400 г",
        "basePrice": 108,
        "department": "Бакалея и консервы",
        "emoji": "🫛",
        "tags": ["salad", "elderly_ok", "no_sugar_ok", "kids_ok"],
        "requiresOven": False,
    },
    {
        "id": "pickles",
        "name": "Огурцы маринованные / свежие",
        "unit": "500 г",
        "basePrice": 145,
        "department": "Бакалея и консервы",
        "emoji": "🥒",
        "tags": ["salad", "no_sugar_ok", "kids_ok"],
        "requiresOven": False,
    },
    {
        "id": "sausage",
        "name": "Колбаса варёная «Докторская»",
        "unit": "400 г",
        "basePrice": 240,
        "department": "Мясо и птица",
        "emoji": "🥓",
        "tags": ["salad", "holiday", "no_sugar_ok", "kids_ok"],
        "requiresOven": False,
    },
    {
        "id": "herring",
        "name": "Сельдь филе слабосолёная",
        "unit": "400 г",
        "basePrice": 245,
        "department": "Мясо и птица",
        "emoji": "🐟",
        "tags": ["salad", "holiday", "protein", "no_sugar_ok"],
        "requiresOven": False,
    },
    {
        "id": "buckwheat",
        "name": "Крупа гречневая",
        "unit": "900 г",
        "basePrice": 92,
        "department": "Бакалея и консервы",
        "emoji": "🌾",
        "tags": ["base", "elderly_ok", "no_sugar_ok", "kids_ok", "gentle"],
        "requiresOven": False,
    },
    {
        "id": "sunflower_oil",
        "name": "Масло подсолнечное рафинированное",
        "unit": "1 л",
        "basePrice": 148,
        "department": "Бакалея и консервы",
        "emoji": "🌻",
        "tags": ["base", "elderly_ok", "no_sugar_ok", "kids_ok"],
        "requiresOven": False,
    },
    {
        "id": "tea",
        "name": "Чай чёрный листовой/пакетированный",
        "unit": "100 г",
        "basePrice": 165,
        "department": "К чаю",
        "emoji": "🫖",
        "tags": ["holiday", "base", "elderly_ok", "no_sugar_ok", "kids_ok", "gentle"],
        "requiresOven": False,
    },
    {
        "id": "sweets",
        "name": "Новогодний набор конфет и печенья",
        "unit": "500 г",
        "basePrice": 340,
        "department": "К чаю",
        "emoji": "🍬",
        "tags": ["holiday", "kids_ok", "sweet"],
        "requiresOven": False,
    },
    {
        "id": "zephyr_nosugar",
        "name": "Пастила / зефир без добавления сахара",
        "unit": "250 г",
        "basePrice": 215,
        "department": "К чаю",
        "emoji": "🍡",
        "tags": ["holiday", "elderly_ok", "no_sugar_ok", "kids_ok", "gentle"],
        "requiresOven": False,
    },
    {
        "id": "juice",
        "name": "Морс ягодный / сок без сахара",
        "unit": "2 л",
        "basePrice": 230,
        "department": "К чаю",
        "emoji": "🧃",
        "tags": ["holiday", "elderly_ok", "no_sugar_ok", "kids_ok", "gentle"],
        "requiresOven": False,
    },
    {
        "id": "bread",
        "name": "Хлеб пшеничный и ржаной (2 буханки)",
        "unit": "2 шт.",
        "basePrice": 115,
        "department": "Бакалея и консервы",
        "emoji": "🍞",
        "tags": ["base", "elderly_ok", "no_sugar_ok", "kids_ok", "gentle"],
        "requiresOven": False,
    },
    {
        "id": "baked_fish",
        "name": "Форель / горбуша стейки для запекания",
        "unit": "800 г",
        "basePrice": 640,
        "department": "Мясо и птица",
        "emoji": "🐠",
        "tags": ["holiday", "hot", "protein", "elderly_ok", "no_sugar_ok", "kids_ok"],
        "requiresOven": True,
    },
]

# 85 субъектов РФ: (id, название, федеральный округ, индекс цен Росстата к РФ=1.00, примерное наличие сетей X5)
REGIONS_RAW = [
    ("mow", "Москва", "ЦФО", 1.18, ["5ka", "perekrestok", "chizhik"]),
    ("spe", "Санкт-Петербург", "СЗФО", 1.13, ["5ka", "perekrestok", "chizhik"]),
    ("mos", "Московская область", "ЦФО", 1.07, ["5ka", "perekrestok", "chizhik"]),
    ("len", "Ленинградская область", "СЗФО", 1.06, ["5ka", "perekrestok", "chizhik"]),
    ("kda", "Краснодарский край", "ЮФО", 0.96, ["5ka", "perekrestok", "chizhik"]),
    ("ta", "Республика Татарстан", "ПФО", 0.91, ["5ka", "perekrestok", "chizhik"]),
    ("sve", "Свердловская область", "УФО", 0.99, ["5ka", "perekrestok", "chizhik"]),
    ("per", "Пермский край", "ПФО", 0.96, ["5ka", "perekrestok", "chizhik"]),
    ("niz", "Нижегородская область", "ПФО", 0.94, ["5ka", "perekrestok", "chizhik"]),
    ("sam", "Самарская область", "ПФО", 0.93, ["5ka", "perekrestok", "chizhik"]),
    ("ros", "Ростовская область", "ЮФО", 0.94, ["5ka", "perekrestok", "chizhik"]),
    ("ba", "Республика Башкортостан", "ПФО", 0.92, ["5ka", "perekrestok", "chizhik"]),
    ("che", "Челябинская область", "УФО", 0.95, ["5ka", "perekrestok", "chizhik"]),
    ("nvs", "Новосибирская область", "СФО", 0.98, ["5ka", "chizhik"]),
    ("vor", "Воронежская область", "ЦФО", 0.92, ["5ka", "perekrestok", "chizhik"]),
    ("sa", "Республика Саха (Якутия)", "ДФО", 1.46, ["5ka"]),
    ("kam", "Камчатский край", "ДФО", 1.54, []),
    ("chu", "Чукотский АО", "ДФО", 1.72, []),
    ("mag", "Магаданская область", "ДФО", 1.52, []),
    ("sak", "Сахалинская область", "ДФО", 1.38, []),
    ("pri", "Приморский край", "ДФО", 1.24, ["5ka"]),
    ("kha", "Хабаровский край", "ДФО", 1.22, ["5ka"]),
    ("amu", "Амурская область", "ДФО", 1.15, ["5ka"]),
    ("yev", "Еврейская АО", "ДФО", 1.18, ["5ka"]),
    ("zab", "Забайкальский край", "ДФО", 1.14, ["5ka"]),
    ("bu", "Республика Бурятия", "ДФО", 1.11, ["5ka"]),
    ("mur", "Мурманская область", "СЗФО", 1.21, ["5ka", "perekrestok"]),
    ("ark", "Архангельская область", "СЗФО", 1.12, ["5ka", "perekrestok"]),
    ("nen", "Ненецкий АО", "СЗФО", 1.39, []),
    ("ko", "Республика Коми", "СЗФО", 1.13, ["5ka"]),
    ("kr", "Республика Карелия", "СЗФО", 1.09, ["5ka", "perekrestok"]),
    ("kgd", "Калининградская область", "СЗФО", 1.08, ["5ka"]),
    ("vlg", "Вологодская область", "СЗФО", 1.01, ["5ka", "perekrestok", "chizhik"]),
    ("ngr", "Новгородская область", "СЗФО", 1.00, ["5ka", "perekrestok"]),
    ("psk", "Псковская область", "СЗФО", 0.99, ["5ka"]),
    ("yan", "Ямало-Ненецкий АО", "УФО", 1.34, ["5ka"]),
    ("khm", "Ханты-Мансийский АО — Югра", "УФО", 1.17, ["5ka", "perekrestok"]),
    ("tyu", "Тюменская область", "УФО", 1.02, ["5ka", "perekrestok", "chizhik"]),
    ("kgn", "Курганская область", "УФО", 0.94, ["5ka", "chizhik"]),
    ("kya", "Красноярский край", "СФО", 1.08, ["5ka"]),
    ("irk", "Иркутская область", "СФО", 1.07, ["5ka"]),
    ("kem", "Кемеровская область — Кузбасс", "СФО", 0.97, ["5ka", "chizhik"]),
    ("oms", "Омская область", "СФО", 0.93, ["5ka", "chizhik"]),
    ("tom", "Томская область", "СФО", 1.01, ["5ka"]),
    ("alt", "Алтайский край", "СФО", 0.94, ["5ka", "chizhik"]),
    ("al", "Республика Алтай", "СФО", 1.06, ["5ka"]),
    ("kk", "Республика Хакасия", "СФО", 1.02, ["5ka"]),
    ("ty", "Республика Тыва", "СФО", 1.09, ["5ka"]),
    ("yar", "Ярославская область", "ЦФО", 0.97, ["5ka", "perekrestok", "chizhik"]),
    ("tve", "Тверская область", "ЦФО", 0.98, ["5ka", "perekrestok", "chizhik"]),
    ("tul", "Тульская область", "ЦФО", 0.96, ["5ka", "perekrestok", "chizhik"]),
    ("klu", "Калужская область", "ЦФО", 0.98, ["5ka", "perekrestok", "chizhik"]),
    ("vla", "Владимирская область", "ЦФО", 0.96, ["5ka", "perekrestok", "chizhik"]),
    ("rya", "Рязанская область", "ЦФО", 0.95, ["5ka", "perekrestok", "chizhik"]),
    ("smo", "Смоленская область", "ЦФО", 0.95, ["5ka", "perekrestok"]),
    ("bry", "Брянская область", "ЦФО", 0.92, ["5ka", "chizhik"]),
    ("bel", "Белгородская область", "ЦФО", 0.91, ["5ka", "perekrestok", "chizhik"]),
    ("krs", "Курская область", "ЦФО", 0.91, ["5ka", "perekrestok"]),
    ("orl", "Орловская область", "ЦФО", 0.91, ["5ka", "chizhik"]),
    ("lip", "Липецкая область", "ЦФО", 0.90, ["5ka", "perekrestok", "chizhik"]),
    ("tam", "Тамбовская область", "ЦФО", 0.89, ["5ka", "chizhik"]),
    ("iva", "Ивановская область", "ЦФО", 0.95, ["5ka", "perekrestok", "chizhik"]),
    ("kos", "Костромская область", "ЦФО", 0.96, ["5ka", "chizhik"]),
    ("sar", "Саратовская область", "ПФО", 0.90, ["5ka", "perekrestok", "chizhik"]),
    ("pnz", "Пензенская область", "ПФО", 0.89, ["5ka", "perekrestok", "chizhik"]),
    ("uly", "Ульяновская область", "ПФО", 0.90, ["5ka", "perekrestok", "chizhik"]),
    ("ore", "Оренбургская область", "ПФО", 0.91, ["5ka", "perekrestok", "chizhik"]),
    ("kir", "Кировская область", "ПФО", 0.94, ["5ka", "chizhik"]),
    ("ud", "Удмуртская Республика", "ПФО", 0.93, ["5ka", "perekrestok", "chizhik"]),
    ("cu", "Чувашская Республика", "ПФО", 0.89, ["5ka", "perekrestok", "chizhik"]),
    ("me", "Республика Марий Эл", "ПФО", 0.90, ["5ka", "perekrestok"]),
    ("mo", "Республика Мордовия", "ПФО", 0.88, ["5ka", "perekrestok"]),
    ("vgg", "Волгоградская область", "ЮФО", 0.92, ["5ka", "perekrestok", "chizhik"]),
    ("ast", "Астраханская область", "ЮФО", 0.94, ["5ka", "perekrestok"]),
    ("ad", "Республика Адыгея", "ЮФО", 0.94, ["5ka", "perekrestok"]),
    ("kl", "Республика Калмыкия", "ЮФО", 0.95, ["5ka"]),
    ("cri", "Республика Крым", "ЮФО", 1.03, []),
    ("sev", "Севастополь", "ЮФО", 1.05, []),
    ("sta", "Ставропольский край", "СКФО", 0.94, ["5ka", "perekrestok", "chizhik"]),
    ("da", "Республика Дагестан", "СКФО", 0.96, []),
    ("ce", "Чеченская Республика", "СКФО", 0.95, []),
    ("in", "Республика Ингушетия", "СКФО", 0.93, []),
    ("kb", "Кабардино-Балкарская Республика", "СКФО", 0.93, []),
    ("kc", "Карачаево-Черкесская Республика", "СКФО", 0.94, []),
    ("se", "Республика Северная Осетия — Алания", "СКФО", 0.94, []),
]

SETTLEMENT_MULTIPLIERS = {
    "megapolis": {"label": "Мегаполис (1 млн+)", "factor": 1.03},
    "city": {"label": "Средний город", "factor": 1.00},
    "town": {"label": "Малый город", "factor": 1.02},
    "village": {"label": "Село / посёлок", "factor": 1.06},
}


def build_dataset(existing_products_by_id: dict[str, dict] | None = None) -> dict:
    existing_map = existing_products_by_id or {}
    merged_products = []
    for base in BASE_PRODUCTS:
        item = dict(base)
        prev = existing_map.get(item["id"], {})
        item["allergens"] = list(prev.get("allergens", item.get("allergens", [])))
        if "nutrition" in prev:
            item["nutrition"] = prev["nutrition"]
        merged_products.append(item)

    regions = [
        {
            "id": rid,
            "name": name,
            "district": district,
            "priceIndex": index,
            "chains": chains,
        }
        for rid, name, district, index, chains in REGIONS_RAW
    ]
    return {
        "meta": {
            "source": "Индексная модель по методологии Росстата (ориентировочный срез 2025/2026, 85 субъектов РФ)",
            "updatedAt": "2026-12-05",
            "regionsCount": len(regions),
            "productsCount": len(merged_products),
            "note": "Демонстрационная индексная модель (не live-прайс X5): фонд или X5 может заменить цены выгрузкой ЕМИСС или прайсом сетей без правки кода.",
        },
        "settlementMultipliers": SETTLEMENT_MULTIPLIERS,
        "products": merged_products,
        "regions": regions,
    }


def main() -> None:
    out_path = Path(__file__).resolve().parent.parent / "src" / "data" / "regions.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    existing_by_id: dict[str, dict] = {}
    if out_path.exists():
        try:
            prev_data = json.loads(out_path.read_text(encoding="utf-8"))
            for p in prev_data.get("products", []):
                if isinstance(p, dict) and "id" in p:
                    existing_by_id[p["id"]] = p
        except Exception:
            existing_by_id = {}
    data = build_dataset(existing_by_id)
    out_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {out_path} ({data['meta']['regionsCount']} regions, {data['meta']['productsCount']} products)")


if __name__ == "__main__":
    main()
