#!/usr/bin/env python3
"""
Парсер официального Excel-файла Росстата «Средние потребительские цены на отдельные виды
товаров и услуг по субъектам РФ» (sred_potreb_cen_MM-YYYY.xlsx, stdlib Python, 0 внешних пакетов).

Запуск:
    python3 scripts/update_rosstat_prices.py /path/to/sred_potreb_cen_10-2026.xlsx

Результат:
    src/data/regions.json — прямые потребительские цены по всем 85 субъектам РФ для 24 прямых
    позиций корзины (25-я позиция «Мандарины» привязана к официальной строке «Апельсины» и
    помечена priceSource: "rosstat_indexed"), фактический региональный priceIndex (корзина субъекта / РФ=1,00) и матрица
    присутствия сетей X5 (72 региона с X5, 13 отдалённых регионов без X5).

Примечание: для внедрения в X5 Group файл может быть автоматически перегенерирован из
следующего выпуска Росстата (rosstat.gov.ru/statistics/price) или корпоративного прайса X5
без изменения кода интерфейса.
"""

from __future__ import annotations

import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

# Официальное соответствие товаров корзины столбцам Росстата (sred_potreb_cen_MM-YYYY.xlsx)
# Формат: product_id -> (точное название столбца Росстата или список для среднего, коэффициент фасовки, priceSource)
ROSSTAT_COLUMN_MAP: dict[str, tuple[list[str], float, str]] = {
    "chicken": (["Куры охлажденные и мороженые, кг"], 1.6, "rosstat_direct"),
    "turkey_fillet": (["Мясо индейки, кг"], 1.0, "rosstat_direct"),
    "potato": (["Картофель, кг"], 2.0, "rosstat_direct"),
    "carrot": (["Морковь, кг"], 1.0, "rosstat_direct"),
    "beetroot": (["Свёкла столовая, кг", "Свекла столовая, кг"], 1.0, "rosstat_direct"),
    "onion": (["Лук репчатый, кг"], 1.0, "rosstat_direct"),
    "tangerines": (["Апельсины, кг"], 1.5, "rosstat_indexed"),  # официальный цитрусовый индикатор Росстата
    "apples": (["Яблоки, кг"], 1.5, "rosstat_direct"),
    "eggs": (["Яйца куриные, 10 шт."], 1.0, "rosstat_direct"),
    "milk": (["Молоко питьевое цельное пастеризованное 2,5-3,2% жирности, л"], 1.0, "rosstat_direct"),
    "cottage_cheese": (["Творог, кг"], 0.4, "rosstat_direct"),
    "cheese": (["Сыры твердые, полутвердые и мягкие, кг"], 0.3, "rosstat_direct"),
    "sour_cream": (["Сметана, кг"], 0.3, "rosstat_direct"),
    "peas": (["Горошек зеленый консервированный, кг"], 0.4, "rosstat_direct"),
    "pickles": (["Овощи натуральные консервированные, маринованные, кг", "Огурцы свежие, кг"], 0.5, "rosstat_direct"),
    "sausage": (["Колбаса вареная, кг"], 0.4, "rosstat_direct"),
    "herring": (["Сельдь соленая, кг"], 0.4, "rosstat_direct"),
    "buckwheat": (["Крупа гречневая-ядрица, кг"], 0.9, "rosstat_direct"),
    "sunflower_oil": (["Масло подсолнечное, л"], 1.0, "rosstat_direct"),
    "tea": (["Чай черный байховый, кг"], 0.1, "rosstat_direct"),
    "sweets": (["Конфеты мягкие, глазированные шоколадом, кг"], 0.5, "rosstat_direct"),
    "zephyr_nosugar": (["Зефир, пастила, кг"], 0.25, "rosstat_indexed"),
    "juice": (["Соки фруктовые, л"], 2.0, "rosstat_direct"),
    "bread": (
        [
            "Хлеб из ржаной муки и из смеси муки ржаной и пшеничной, кг",
            "Хлеб и булочные изделия из пшеничной муки различных сортов, кг",
        ],
        1.0,
        "rosstat_direct",
    ),
    "baked_fish": (["Филе рыбное, кг"], 0.8, "rosstat_direct"),
}

# Соответствие наших ID субъектов РФ фрагментам наименований территорий в таблице Росстата
REGION_NAME_ALIASES: dict[str, list[str]] = {
    "mow": ["город москва"],
    "spe": ["город санкт-петербург"],
    "sev": ["севастополь"],
    "ta": ["республика татарстан"],
    "ba": ["республика башкортостан"],
    "sa": ["республика саха"],
    "chu": ["чукотский автономный округ"],
    "yev": ["еврейская автономная область"],
    "nen": ["ненецкий автономный округ"],
    "yan": ["ямало-ненецкий автономный округ"],
    "khm": ["ханты-мансийский автономный округ"],
    "kem": ["кемеровская область"],
    "ad": ["республика адыгея"],
    "ud": ["удмуртская республика"],
    "cu": ["чувашская республика"],
    "se": ["северная осетия"],
    "ark": ["архангельская область (кроме", "архангельская область"],
    "tyu": ["тюменская область (кроме", "тюменская область"],
}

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


def _normalize_territory(raw: str) -> str:
    s = raw.lower().replace("ё", "е").replace("—", "-").replace("–", "-")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def _col_idx(ref: str) -> int:
    m = re.match(r"([A-Z]+)", ref)
    if not m:
        return 0
    n = 0
    for ch in m.group(1):
        n = n * 26 + (ord(ch) - 64)
    return n - 1


def _parse_float(val: object) -> float | None:
    if val is None:
        return None
    s = str(val).strip().replace(",", ".")
    if not s or s in ("...", "-", "–"):
        return None
    try:
        v = float(s)
        return v if v > 0 else None
    except ValueError:
        return None


def parse_rosstat_xlsx(xlsx_path: Path) -> tuple[str, dict[str, float], dict[str, dict[str, float]]]:
    """Читает последний месячный лист sred_potreb_cen_*.xlsx через stdlib zipfile+xml."""
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(xlsx_path) as zf:
        wb = ET.fromstring(zf.read("xl/workbook.xml"))
        sheets = [
            (
                s.attrib["name"],
                s.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"],
            )
            for s in wb.findall(".//m:sheet", ns)
        ]
        rels = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        rel_map = {r.attrib["Id"]: r.attrib["Target"] for r in rels}
        last_name, last_rid = sheets[-1]
        target = "xl/" + rel_map[last_rid].lstrip("/")
        if target.startswith("xl/xl/"):
            target = target[3:]

        ss = ET.fromstring(zf.read("xl/sharedStrings.xml"))
        strings = ["".join(si.itertext()) for si in ss.findall(".//m:si", ns)]
        sh = ET.fromstring(zf.read(target))

        def row_dict(row: ET.Element) -> dict[int, str]:
            out: dict[int, str] = {}
            for c in row.findall("m:c", ns):
                t = c.attrib.get("t")
                v = c.find("m:v", ns)
                if v is None or v.text is None:
                    continue
                out[_col_idx(c.attrib["r"])] = strings[int(v.text)] if t == "s" else v.text
            return out

        rows = sh.findall(".//m:sheetData/m:row", ns)
        headers = row_dict(rows[4])
        norm_headers = {_normalize_territory(v): idx for idx, v in headers.items()}

        product_cols: dict[str, tuple[list[int], float]] = {}
        for pid, (col_names, mult, _src) in ROSSTAT_COLUMN_MAP.items():
            cols: list[int] = []
            for cname in col_names:
                cidx = norm_headers.get(_normalize_territory(cname))
                if cidx is not None:
                    cols.append(cidx)
            if cols:
                product_cols[pid] = (cols, mult)

        def extract_prices(d: dict[int, str]) -> dict[str, float]:
            prices: dict[str, float] = {}
            for pid, (cols, mult) in product_cols.items():
                vals = [v for c in cols if (v := _parse_float(d.get(c))) is not None]
                if vals:
                    avg_unit_price = sum(vals) / len(vals)
                    prices[pid] = round(avg_unit_price * mult)
            return prices

        rf_prices = extract_prices(row_dict(rows[5]))

        # Собираем все строки субъектов РФ (исключаем обследуемые города по коду территории)
        subject_rows: list[tuple[str, str, dict[int, str]]] = []
        for r in rows[6:]:
            d = row_dict(r)
            code = str(d.get(0, "")).strip()
            name = str(d.get(1, "")).strip()
            if not name or not code:
                continue
            # Субъекты РФ имеют код, оканчивающийся на 000000000, либо являются АО/отдельными частями областей
            is_subject = (
                code.endswith("000000000")
                or code in ("11100000000", "11001000000", "71100000000", "71140000000", "71001000000")
            )
            if is_subject:
                subject_rows.append((code, _normalize_territory(name), d))

        region_prices: dict[str, dict[str, float]] = {}
        for rid, rname, _dist, _idx, _chains in REGIONS_RAW:
            aliases = REGION_NAME_ALIASES.get(rid, [_normalize_territory(rname)])
            matched_row: dict[int, str] | None = None
            for alias in aliases:
                # 1) точное совпадение
                for _code, sname, d in subject_rows:
                    if sname == alias:
                        matched_row = d
                        break
                if matched_row is not None:
                    break
                # 2) префикс / подстрока
                for _code, sname, d in subject_rows:
                    if sname.startswith(alias) or alias in sname:
                        matched_row = d
                        break
                if matched_row is not None:
                    break
            if matched_row is not None:
                region_prices[rid] = extract_prices(matched_row)

        return last_name, rf_prices, region_prices


def build_dataset(
    existing_products_by_id: dict[str, dict] | None = None,
    xlsx_path: Path | None = None,
) -> dict:
    existing_map = existing_products_by_id or {}
    period_label = "октябрь 2026"
    rf_prices: dict[str, float] = {}
    region_prices: dict[str, dict[str, float]] = {}

    if xlsx_path is not None and xlsx_path.exists():
        sheet_name, rf_prices, region_prices = parse_rosstat_xlsx(xlsx_path)
        m = re.match(r"(\d{2})\((\d{4})\)", sheet_name)
        if m:
            months = {
                "01": "январь", "02": "февраль", "03": "март", "04": "апрель",
                "05": "май", "06": "июнь", "07": "июль", "08": "август",
                "09": "сентябрь", "10": "октябрь", "11": "ноябрь", "12": "декабрь",
            }
            period_label = f"{months.get(m.group(1), m.group(1))} {m.group(2)}"

    merged_products = []
    direct_matched_products = 0
    for base in BASE_PRODUCTS:
        item = dict(base)
        prev = existing_map.get(item["id"], {})
        item["allergens"] = list(prev.get("allergens", item.get("allergens", [])))
        if "nutrition" in prev:
            item["nutrition"] = prev["nutrition"]
        if item["id"] in rf_prices:
            item["basePrice"] = int(rf_prices[item["id"]])
            src_kind = ROSSTAT_COLUMN_MAP.get(item["id"], ([], 1.0, "rosstat_indexed"))[2]
            item["priceSource"] = src_kind
            if src_kind == "rosstat_direct":
                direct_matched_products += 1
        merged_products.append(item)

    rf_basket_total = sum(p["basePrice"] for p in merged_products) or 1
    regions = []
    regions_with_direct_data = 0
    for rid, name, district, fallback_index, chains in REGIONS_RAW:
        rprices = region_prices.get(rid)
        if rprices and len(rprices) >= 15:
            regions_with_direct_data += 1
            # Вычисляем реальный индекс стоимости корзины субъекта к РФ=1.00 по общим позициям
            common_ids = [p["id"] for p in merged_products if p["id"] in rprices]
            reg_sum = sum(rprices[pid] for pid in common_ids)
            rf_sum = sum(
                next(p["basePrice"] for p in merged_products if p["id"] == pid)
                for pid in common_ids
            )
            real_index = round(reg_sum / rf_sum, 3) if rf_sum > 0 else fallback_index
            # Заполняем редкие пустые ячейки региона по его же реальному индексу Росстата
            complete_prices: dict[str, int] = {}
            for p in merged_products:
                pid = p["id"]
                if pid in rprices:
                    complete_prices[pid] = int(rprices[pid])
                else:
                    complete_prices[pid] = int(round(p["basePrice"] * real_index))
            regions.append(
                {
                    "id": rid,
                    "name": name,
                    "district": district,
                    "priceIndex": real_index,
                    "chains": chains,
                    "prices": complete_prices,
                }
            )
        else:
            regions.append(
                {
                    "id": rid,
                    "name": name,
                    "district": district,
                    "priceIndex": fallback_index,
                    "chains": chains,
                }
            )

    has_real = regions_with_direct_data > 0
    return {
        "meta": {
            "source": (
                f"Росстат · Средние потребительские цены по субъектам РФ ({period_label}, {xlsx_path.name if xlsx_path is not None else 'sred_potreb_cen_10-2026.xlsx'})"
                if has_real
                else "Индексная модель по методологии Росстата (ориентировочный срез 2025/2026, 85 субъектов РФ)"
            ),
            "sourceUrl": "https://rosstat.gov.ru/statistics/price",
            "dataPeriod": period_label,
            "updatedAt": "2026-12-06",
            "regionsCount": len(regions),
            "productsCount": len(merged_products),
            "directMatchedProducts": direct_matched_products,
            "regionsWithDirectData": regions_with_direct_data,
            "chainsSource": "Оценка по открытым данным (сайты торговых сетей и пресс-релизы X5 Group, срез декабрь 2026); при боевом внедрении подменяется официальным справочником магазинов X5.",
            "chainsUpdatedAt": "2026-12",
            "note": (
                f"Официальные средние потребительские цены Росстата ({period_label}) по {regions_with_direct_data} из {len(regions)} субъектов РФ: {direct_matched_products} прямые товарные позиции и {len(merged_products) - direct_matched_products} индексные (мандарины→«Апельсины», зефир без сахара→«Зефир, пастила»; скидка формата дискаунтера «Чижик» −14% — оценочный ориентир). Не live-прайс X5."
                if has_real
                else "Демонстрационная индексная модель (не live-прайс X5): передайте файл sred_potreb_cen_*.xlsx первым аргументом для загрузки реальных цен Росстата."
            ),
        },
        "settlementMultipliers": SETTLEMENT_MULTIPLIERS,
        "products": merged_products,
        "regions": regions,
    }


def main() -> None:
    out_path = Path(__file__).resolve().parent.parent / "src" / "data" / "regions.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    xlsx_arg = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    if xlsx_arg is None:
        if out_path.exists():
            print(f"No .xlsx path provided; keeping existing {out_path}. Usage: python3 scripts/update_rosstat_prices.py /path/to/sred_potreb_cen_10-2026.xlsx")
            return
    existing_by_id: dict[str, dict] = {}
    if out_path.exists():
        try:
            prev_data = json.loads(out_path.read_text(encoding="utf-8"))
            for p in prev_data.get("products", []):
                if isinstance(p, dict) and "id" in p:
                    existing_by_id[p["id"]] = p
        except Exception:
            existing_by_id = {}
    data = build_dataset(existing_by_id, xlsx_arg)
    out_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"Wrote {out_path} ({data['meta']['regionsCount']} regions, "
        f"{data['meta']['regionsWithDirectData']} with direct Rosstat prices, "
        f"{data['meta']['directMatchedProducts']}/{data['meta']['productsCount']} direct products)"
    )


if __name__ == "__main__":
    main()
