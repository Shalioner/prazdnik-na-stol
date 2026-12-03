import type {
  AchievementDef,
  ApartmentCompletion,
  ApartmentMeta,
  ApartmentState,
  BrandChallengeDef,
  ChallengeDeckDef,
  CharityEventDef,
  CityCommunityDef,
  DecorCategory,
  DecorItem,
  DecorSlot,
  WardrobeCategory,
} from "./types";

export {
  CAMPAIGNS,
  CHAIN_LABELS,
  INITIAL_COMMUNITIES,
  PARTNER_COUPONS,
  type CampaignConfig,
} from "../data/campaigns";

export const APARTMENT_META: Record<string, ApartmentMeta> = {
  "studio": {
    "id": "studio",
    "title": "Уютная студия X5",
    "subtitle": "Стартовая квартира — обустрой все 12 категорий, чтобы открыть новостройку",
    "unlockPrice": 0
  },
  "whitebox_jk": {
    "id": "whitebox_jk",
    "title": "ЖК «Зелёный Квартал» · Whitebox",
    "subtitle": "Новая квартира с черновой отделкой: паркет, обои, мебель и свет с нуля!",
    "unlockPrice": 500
  }
};

export const STUDIO_REQUIRED_SLOTS: readonly DecorSlot[] = [
  "floor",
  "wall",
  "sofa",
  "pouf",
  "tv",
  "chandelier",
  "lamp",
  "curtains",
  "shelf",
  "table",
  "rug",
  "decor"
] as const;

export const WARDROBE_CATALOG: WardrobeCategory[] = [
  {
    "key": "top",
    "label": "Верх и мерч",
    "items": [
      {
        "id": "top_base",
        "name": "Базовая футболка",
        "price": 0,
        "color": "#f2f4ef",
        "male": {
          "torso": "#eef1eb",
          "sleeve": "#e4b292",
          "accent": "#5faf2d",
          "badge": "X5",
          "style": "tee"
        },
        "female": {
          "torso": "#fff4f6",
          "sleeve": "#e8b89a",
          "accent": "#e30613",
          "badge": "heart",
          "style": "tee"
        }
      },
      {
        "id": "top_x5_classic",
        "name": "Свитшот X5 Клуб",
        "price": 0,
        "color": "#5faf2d",
        "male": {
          "torso": "#4e9d24",
          "sleeve": "#3d7f1a",
          "accent": "#ffffff",
          "badge": "X5",
          "style": "sweatshirt"
        },
        "female": {
          "torso": "#e30613",
          "sleeve": "#c10510",
          "accent": "#ffffff",
          "badge": "heart",
          "style": "sweatshirt"
        }
      },
      {
        "id": "top_5ka_hoodie",
        "name": "Худи «Пятёрочка»",
        "price": 120,
        "color": "#e30613",
        "male": {
          "torso": "#d91620",
          "sleeve": "#b71019",
          "accent": "#5faf2d",
          "badge": "5ka",
          "style": "hoodie"
        },
        "female": {
          "torso": "#ef2c36",
          "sleeve": "#d61822",
          "accent": "#ffe6eb",
          "badge": "5ka",
          "style": "cropped_hoodie"
        }
      },
      {
        "id": "top_perek_polo",
        "name": "Поло «Перекрёсток»",
        "price": 140,
        "color": "#007a33",
        "male": {
          "torso": "#007a33",
          "sleeve": "#055b26",
          "accent": "#b8e6be",
          "badge": "perek",
          "style": "polo"
        },
        "female": {
          "torso": "#119447",
          "sleeve": "#076e32",
          "accent": "#f6fff7",
          "badge": "perek",
          "style": "polo"
        }
      },
      {
        "id": "top_chizhik_bomber",
        "name": "Бомбер «Чижик»",
        "price": 180,
        "color": "#f5b800",
        "male": {
          "torso": "#f5b800",
          "sleeve": "#1f2428",
          "accent": "#1f2428",
          "badge": "chizhik",
          "style": "bomber"
        },
        "female": {
          "torso": "#ffd029",
          "sleeve": "#ffffff",
          "accent": "#1f2428",
          "badge": "chizhik",
          "style": "bomber"
        }
      },
      {
        "id": "top_vyruchaem_mint",
        "name": "Мерч БФ «Выручаем»",
        "price": 160,
        "color": "#8ad49c",
        "male": {
          "torso": "#26734d",
          "sleeve": "#99d9aa",
          "accent": "#eef7e7",
          "badge": "heart",
          "style": "sweatshirt"
        },
        "female": {
          "torso": "#78c98e",
          "sleeve": "#ffffff",
          "accent": "#193022",
          "badge": "heart",
          "style": "cardigan"
        }
      },
      {
        "id": "top_volunteer_vest",
        "name": "Жилет волонтёра X5 (3D)",
        "price": 220,
        "color": "#3f8e1f",
        "glbNode": "Wear_Vest_Volunteer",
        "male": {
          "torso": "#ffffff",
          "sleeve": "#e6ebe4",
          "accent": "#5faf2d",
          "badge": "X5",
          "style": "tee"
        },
        "female": {
          "torso": "#fff9f5",
          "sleeve": "#f7ede6",
          "accent": "#e30613",
          "badge": "heart",
          "style": "tee"
        }
      },
      {
        "id": "top_knit_sweater",
        "name": "Уютный вязаный свитер",
        "price": 190,
        "color": "#d49b6a",
        "male": {
          "torso": "#b87a4b",
          "sleeve": "#9e6338",
          "accent": "#f5eadb",
          "badge": "knit",
          "style": "knit"
        },
        "female": {
          "torso": "#e5a38d",
          "sleeve": "#d68d75",
          "accent": "#fff6ef",
          "badge": "knit",
          "style": "knit"
        }
      }
    ]
  },
  {
    "key": "pants",
    "label": "Низ",
    "items": [
      {
        "id": "pants_base",
        "name": "Домашние брюки",
        "price": 0,
        "color": "#334766",
        "male": {
          "legs": "#334766",
          "stitch": "#5d769b",
          "stripe": null,
          "shoe": "#f0f2f4"
        },
        "female": {
          "legs": "#394d6e",
          "stitch": "#738db8",
          "stripe": null,
          "shoe": "#fff5f7"
        }
      },
      {
        "id": "pants_classic_denim",
        "name": "Классические джинсы",
        "price": 110,
        "color": "#2b528c",
        "male": {
          "legs": "#274e87",
          "stitch": "#d99b43",
          "stripe": null,
          "shoe": "#ffffff"
        },
        "female": {
          "legs": "#2f5da0",
          "stitch": "#e6aa53",
          "stripe": null,
          "shoe": "#fdf6ec"
        }
      },
      {
        "id": "pants_light_jeans",
        "name": "Светлый деним",
        "price": 130,
        "color": "#76a2d4",
        "male": {
          "legs": "#6e98c9",
          "stitch": "#e8eef5",
          "stripe": null,
          "shoe": "#f2f4f0"
        },
        "female": {
          "legs": "#82afe3",
          "stitch": "#ffffff",
          "stripe": null,
          "shoe": "#ffe9ee"
        }
      },
      {
        "id": "pants_black_slim",
        "name": "Графитовые джинсы",
        "price": 140,
        "color": "#25292e",
        "male": {
          "legs": "#24282e",
          "stitch": "#4a515c",
          "stripe": null,
          "shoe": "#5faf2d"
        },
        "female": {
          "legs": "#2c2f36",
          "stitch": "#606670",
          "stripe": null,
          "shoe": "#e30613"
        }
      },
      {
        "id": "pants_cargo_khaki",
        "name": "Брюки карго хаки",
        "price": 160,
        "color": "#6b7352",
        "male": {
          "legs": "#626b49",
          "stitch": "#88916b",
          "stripe": "#4d5438",
          "shoe": "#3d332a"
        },
        "female": {
          "legs": "#78805d",
          "stitch": "#a3ac87",
          "stripe": "#596043",
          "shoe": "#f3ece1"
        }
      },
      {
        "id": "pants_joggers_x5",
        "name": "Джоггеры X5 Club",
        "price": 150,
        "color": "#204029",
        "male": {
          "legs": "#1f3d28",
          "stitch": "#5faf2d",
          "stripe": "#5faf2d",
          "shoe": "#ffffff"
        },
        "female": {
          "legs": "#234a30",
          "stitch": "#b3e2b7",
          "stripe": "#8be072",
          "shoe": "#ffffff"
        }
      }
    ]
  },
  {
    "key": "hat",
    "label": "Головные уборы",
    "items": [
      {
        "id": "hat_none",
        "name": "Снять головной убор",
        "price": 0,
        "color": "#e8ebe6",
        "glbNode": null
      },
      {
        "id": "hat_default",
        "name": "Фирменный (кепка / бант)",
        "price": 0,
        "color": "#5faf2d",
        "glbNode": "DEFAULT"
      },
      {
        "id": "hat_beanie_green",
        "name": "Шапка-бини X5",
        "price": 110,
        "color": "#4e9d24",
        "glbNode": "Wear_Beanie_X5"
      },
      {
        "id": "hat_bucket_chizhik",
        "name": "Панама «Чижик»",
        "price": 130,
        "color": "#f5b800",
        "glbNode": "Wear_BucketHat_Chizhik"
      },
      {
        "id": "hat_beret_berry",
        "name": "Берет «Перекрёсток»",
        "price": 150,
        "color": "#ab1f46",
        "glbNode": "Wear_Beret_Berry"
      },
      {
        "id": "hat_chef",
        "name": "Колпак шеф-повара",
        "price": 140,
        "color": "#ffffff",
        "glbNode": "Wear_ChefHat"
      },
      {
        "id": "hat_crown",
        "name": "Корона добра X5",
        "price": 280,
        "color": "#f0c23c",
        "glbNode": "Wear_Crown_Dobro"
      }
    ]
  },
  {
    "key": "acc",
    "label": "Аксессуары",
    "items": [
      {
        "id": "acc_none",
        "name": "Снять аксессуар",
        "price": 0,
        "color": "#e8ebe6",
        "glbNode": null
      },
      {
        "id": "acc_glasses_round",
        "name": "Очки в золотой оправе",
        "price": 90,
        "color": "#e5c158",
        "glbNode": "Wear_Glasses_Round",
        "mount": "head"
      },
      {
        "id": "acc_sunglasses_x5",
        "name": "Солнцезащитные X5",
        "price": 120,
        "color": "#1d2b24",
        "glbNode": "Wear_Sunglasses_X5",
        "mount": "head"
      },
      {
        "id": "acc_headphones",
        "name": "Наушники X5 Club",
        "price": 170,
        "color": "#3d8521",
        "glbNode": "Wear_Headphones_X5",
        "mount": "head"
      },
      {
        "id": "acc_scarf",
        "name": "Вязаный шарф",
        "price": 130,
        "color": "#d91620",
        "glbNode": "Wear_Scarf_Knit",
        "mount": "torso"
      },
      {
        "id": "acc_backpack",
        "name": "Рюкзак волонтёра",
        "price": 190,
        "color": "#4e9d24",
        "glbNode": "Wear_Backpack_X5",
        "mount": "torso"
      },
      {
        "id": "acc_heart_pendant",
        "name": "Подвеска «Сердце»",
        "price": 150,
        "color": "#e30613",
        "glbNode": "Wear_HeartPendant",
        "mount": "torso"
      }
    ]
  }
];

export const DECOR_CATALOG: DecorCategory[] = [
  {
    "key": "floor",
    "label": "Паркет",
    "items": [
      {
        "id": "concrete_whitebox",
        "name": "Бетонная стяжка",
        "price": 0,
        "color": "#b6b7b4",
        "whiteboxOnly": true
      },
      {
        "id": "oak",
        "name": "Дуб «ёлочка»",
        "price": 120,
        "studioPrice": 0,
        "color": "#b67e49"
      },
      {
        "id": "pine",
        "name": "Светлая сосна",
        "price": 150,
        "color": "#d4b384"
      },
      {
        "id": "walnut",
        "name": "Тёмный орех",
        "price": 190,
        "color": "#6c472c"
      },
      {
        "id": "terrazzo",
        "name": "Мрамор терраццо",
        "price": 240,
        "color": "#e0dcd3"
      }
    ]
  },
  {
    "key": "wall",
    "label": "Обои",
    "items": [
      {
        "id": "whitebox_plaster",
        "name": "Черновая шпаклёвка",
        "price": 0,
        "color": "#e5e6e2",
        "whiteboxOnly": true
      },
      {
        "id": "cream",
        "name": "Тёплый крем",
        "price": 100,
        "studioPrice": 0,
        "color": "#e6d5bc"
      },
      {
        "id": "sage",
        "name": "Шалфей X5",
        "price": 140,
        "color": "#c7d6bf"
      },
      {
        "id": "stripe",
        "name": "Обои в полоску",
        "price": 180,
        "color": "#dfd4c2"
      },
      {
        "id": "brick_loft",
        "name": "Светлый лофт-кирпич",
        "price": 220,
        "color": "#d8b8a4"
      },
      {
        "id": "botanical",
        "name": "Ботанические обои",
        "price": 260,
        "color": "#b6cbb1"
      }
    ]
  },
  {
    "key": "sofa",
    "label": "Диван",
    "items": [
      {
        "id": "none",
        "name": "Без дивана",
        "price": 0,
        "color": "#ebeae4"
      },
      {
        "id": "cream_plaid",
        "name": "Графит (классика)",
        "price": 220,
        "studioPrice": 0,
        "color": "#4a4d52"
      },
      {
        "id": "terracotta",
        "name": "Тёплый бронзовый",
        "price": 240,
        "color": "#8c5c4a"
      },
      {
        "id": "sage_x5",
        "name": "Оливковый X5",
        "price": 280,
        "color": "#566b4e"
      },
      {
        "id": "navy_scandi",
        "name": "Глубокий синий",
        "price": 310,
        "color": "#43536b"
      }
    ]
  },
  {
    "key": "pouf",
    "label": "Пуфик",
    "items": [
      {
        "id": "none",
        "name": "Без пуфика",
        "price": 0,
        "color": "#ebeae4"
      },
      {
        "id": "pouf_knit",
        "name": "Вязаный пуф",
        "price": 140,
        "color": "#efe6d8"
      },
      {
        "id": "pouf_velvet",
        "name": "Изумрудный бархат",
        "price": 180,
        "color": "#3d853d"
      },
      {
        "id": "pouf_beanbag",
        "name": "Кресло-груша «Чижик»",
        "price": 210,
        "color": "#ebad2e"
      },
      {
        "id": "armchair",
        "name": "Уютное кресло",
        "price": 250,
        "color": "#9c7a5c"
      }
    ]
  },
  {
    "key": "tv",
    "label": "Телевизор",
    "items": [
      {
        "id": "none",
        "name": "Без телевизора",
        "price": 0,
        "color": "#ebeae4"
      },
      {
        "id": "tv_modern",
        "name": "Smart TV + тумба",
        "price": 320,
        "color": "#2d3530"
      },
      {
        "id": "tv_easel",
        "name": "Frame TV на мольберте",
        "price": 380,
        "color": "#9e7346"
      },
      {
        "id": "tv_retro",
        "name": "Консоль + винил",
        "price": 350,
        "color": "#5e3c24"
      }
    ]
  },
  {
    "key": "chandelier",
    "label": "Люстра",
    "items": [
      {
        "id": "bulb",
        "name": "Строительная лампа",
        "price": 0,
        "color": "#f7de94"
      },
      {
        "id": "rattan",
        "name": "Плетёный абажур",
        "price": 220,
        "color": "#c29157"
      },
      {
        "id": "sputnik",
        "name": "Люстра «Спутник»",
        "price": 260,
        "color": "#dbba58"
      },
      {
        "id": "ring_led",
        "name": "Двойное LED-кольцо",
        "price": 310,
        "color": "#242629"
      }
    ]
  },
  {
    "key": "lamp",
    "label": "Светильник",
    "items": [
      {
        "id": "none",
        "name": "Без торшера",
        "price": 0,
        "color": "#ebeae4"
      },
      {
        "id": "classic",
        "name": "Торшер из дуба",
        "price": 150,
        "studioPrice": 0,
        "color": "#ffebd0"
      },
      {
        "id": "tripod",
        "name": "Торшер-тренога",
        "price": 210,
        "color": "#8c5c38"
      },
      {
        "id": "arc",
        "name": "Изогнутый брасс-арк",
        "price": 230,
        "color": "#d6b15c"
      }
    ]
  },
  {
    "key": "curtains",
    "label": "Шторы",
    "items": [
      {
        "id": "none",
        "name": "Голое окно",
        "price": 0,
        "color": "#ebeae4"
      },
      {
        "id": "linen_cream",
        "name": "Льняные шторы",
        "price": 140,
        "studioPrice": 0,
        "color": "#ebe0cf"
      },
      {
        "id": "velvet_green",
        "name": "Изумрудные портьеры",
        "price": 190,
        "color": "#3d6b47"
      },
      {
        "id": "terracotta",
        "name": "Терракотовые шторы",
        "price": 210,
        "color": "#b86b52"
      },
      {
        "id": "blinds",
        "name": "Деревянные жалюзи",
        "price": 240,
        "color": "#b67e49"
      }
    ]
  },
  {
    "key": "shelf",
    "label": "Шкаф",
    "items": [
      {
        "id": "none",
        "name": "Без шкафа",
        "price": 0,
        "color": "#ebeae4"
      },
      {
        "id": "bookshelf",
        "name": "Книжный стеллаж",
        "price": 240,
        "studioPrice": 0,
        "color": "#a56f42"
      },
      {
        "id": "wardrobe_rack",
        "name": "Открытый гардероб",
        "price": 260,
        "color": "#8c6544"
      },
      {
        "id": "dresser",
        "name": "Комод с зеркалом",
        "price": 280,
        "color": "#c49668"
      }
    ]
  },
  {
    "key": "table",
    "label": "Столик",
    "items": [
      {
        "id": "none",
        "name": "Без столика",
        "price": 0,
        "color": "#ebeae4"
      },
      {
        "id": "tea_pie",
        "name": "Чай и шарлотка",
        "price": 160,
        "color": "#c58f56"
      },
      {
        "id": "fruit_basket",
        "name": "Корзина яблок X5",
        "price": 190,
        "color": "#6aad42"
      },
      {
        "id": "books_candle",
        "name": "Книги и свечи",
        "price": 210,
        "color": "#d6a468"
      }
    ]
  },
  {
    "key": "rug",
    "label": "Ковёр",
    "items": [
      {
        "id": "none",
        "name": "Без ковра",
        "price": 0,
        "color": "#ebeae4"
      },
      {
        "id": "jute_round",
        "name": "Круглый джутовый",
        "price": 130,
        "color": "#d7bc93"
      },
      {
        "id": "cream_plush",
        "name": "Пушистый кремовый",
        "price": 160,
        "color": "#f3ece1"
      },
      {
        "id": "terra_plaid",
        "name": "Терракота в клетку",
        "price": 180,
        "color": "#c97458"
      },
      {
        "id": "green_soft",
        "name": "Мягкий X5-зелёный",
        "price": 190,
        "color": "#79a861"
      }
    ]
  },
  {
    "key": "decor",
    "label": "Декор",
    "items": [
      {
        "id": "none",
        "name": "Без декора",
        "price": 0,
        "color": "#ebeae4"
      },
      {
        "id": "gallery_monstera",
        "name": "Картины + монстера",
        "price": 170,
        "color": "#4d8a3f"
      },
      {
        "id": "clock_ficus",
        "name": "Часы + фикус",
        "price": 190,
        "color": "#8c6138"
      },
      {
        "id": "shelf_basket",
        "name": "Полка + пледы",
        "price": 210,
        "color": "#c88d5d"
      }
    ]
  },
  {
    "key": "lighting",
    "label": "Время суток",
    "items": [
      {
        "id": "auto",
        "name": "Живое время (авто)",
        "price": 0,
        "color": "linear-gradient(135deg,#8fd3ff,#f5b867,#2c3e70)"
      },
      {
        "id": "day",
        "name": "Солнечный день",
        "price": 0,
        "color": "#9fd6ff"
      },
      {
        "id": "evening",
        "name": "Тёплый закат",
        "price": 0,
        "color": "#f5b867"
      },
      {
        "id": "night",
        "name": "Уютная ночь",
        "price": 0,
        "color": "#2c3e70"
      }
    ]
  }
];

export const CHARITY_EVENTS: CharityEventDef[] = [
  {
    "id": "family",
    "emoji": "🧺",
    "title": "Корзина доброты семьям",
    "shortDesc": "Округли покупки на 500 ₽ — седан X5 доставит продуктовые наборы семье",
    "thresholdRub": 500,
    "rewardPoints": 120,
    "rewardRating": 80,
    "propNode": "Prop_KindnessBasket",
    "badge": "500 ₽ · Семьи"
  },
  {
    "id": "chef",
    "emoji": "👨‍🍳",
    "title": "Помощь поварам с продуктами",
    "shortDesc": "Привези свежие овощи к полевой кухне волонтёров и надень колпак повара",
    "thresholdRub": 1000,
    "rewardPoints": 140,
    "rewardRating": 95,
    "propNode": "Prop_ChefCrate",
    "badge": "1 000 ₽ · Повара"
  },
  {
    "id": "orphanage",
    "emoji": "🎁",
    "title": "Подарки в детдом",
    "shortDesc": "1 500 ₽ в благополучие — торжественная выгрузка подарков из багажника X5",
    "thresholdRub": 1500,
    "rewardPoints": 160,
    "rewardRating": 120,
    "propNode": "Prop_GiftStack",
    "badge": "1 500 ₽ · Детям"
  },
  {
    "id": "festive",
    "emoji": "🎄",
    "title": "Праздник на стол · 5 000 ₽",
    "shortDesc": "Семейный праздничный набор с продуктами и сертификатом на 5 000 ₽",
    "thresholdRub": 3000,
    "rewardPoints": 220,
    "rewardRating": 160,
    "propNode": "Prop_FestiveCertificate",
    "badge": "3 000 ₽ · Флагман"
  }
];

export const CITY_COMMUNITIES: CityCommunityDef[] = [
  {
    "id": "c_msk",
    "name": "Москва",
    "league": "megapolis",
    "leagueLabel": "Мегаполисы",
    "membersCount": 150,
    "activeBuyersPerHour": 420000,
    "fairnessCoef": 0.001,
    "baseGroupPoints": 1842000,
    "proposedProject": "Социальные столовые и центр адаптации семей в ЮВАО",
    "sampleRoster": [
      "Марина К.",
      "Илья В.",
      "Артём С.",
      "Ольга Д.",
      "Дмитрий П."
    ],
    "projects": [
      {
        "id": "p_msk_1",
        "title": "Социальная столовая и продуктовый банк в ЮВАО",
        "category": "Помощь семьям",
        "source": "x5",
        "author": "X5 · Центр добрых дел",
        "budgetRub": 2400000,
        "beneficiaries": "1 800 семей в месяц",
        "summary": "Ежедневные горячие обеды и наборы базовых продуктов для многодетных семей и пожилых.",
        "baseVotes": 412
      },
      {
        "id": "p_msk_2",
        "title": "Сенсорная комната реабилитации для детей с ОВЗ",
        "category": "Детям и инклюзия",
        "source": "x5",
        "author": "БФ «Выручаем»",
        "budgetRub": 1850000,
        "beneficiaries": "320 детей в год",
        "summary": "Оснащение бесплатного коррекционного кабинета рядом со школой и поликлиникой.",
        "baseVotes": 368
      },
      {
        "id": "p_msk_3",
        "title": "Освещение и тёплая остановка у школы №1420",
        "category": "Городская среда",
        "source": "community",
        "author": "Инициатива жителей Кузьминок",
        "budgetRub": 1100000,
        "beneficiaries": "2 400 учеников и родителей",
        "summary": "Монтаж LED-фонарей, антискользящего покрытия и павильона с обогревом на школьном маршруте.",
        "baseVotes": 394
      }
    ]
  },
  {
    "id": "c_spb",
    "name": "Санкт-Петербург",
    "league": "megapolis",
    "leagueLabel": "Мегаполисы",
    "membersCount": 150,
    "activeBuyersPerHour": 185000,
    "fairnessCoef": 0.0023,
    "baseGroupPoints": 1120000,
    "proposedProject": "Центр «Серебряная помощь» и горячее питание одиноких пенсионеров",
    "sampleRoster": [
      "Брат Артём",
      "Ксения Л.",
      "Егор М.",
      "Наталья Б.",
      "Павел Т."
    ],
    "projects": [
      {
        "id": "p_spb_1",
        "title": "Центр «Серебряная помощь» и доставка обедов одиноким пенсионерам",
        "category": "Забота о старших",
        "source": "x5",
        "author": "X5 · Центры местного сообщества",
        "budgetRub": 1950000,
        "beneficiaries": "950 пенсионеров",
        "summary": "Волонтёрская кулинария + адресная доставка горячих ужинов и медкарт маломобильным жителям.",
        "baseVotes": 345
      },
      {
        "id": "p_spb_2",
        "title": "Пандусы и поручни у 12 подъездов в Невском районе",
        "category": "Доступная среда",
        "source": "community",
        "author": "Совет ветеранов района",
        "budgetRub": 1320000,
        "beneficiaries": "640 маломобильных жителей",
        "summary": "Установка пологих всесезонных пандусов и тёплых перил по обращениям жителей.",
        "baseVotes": 318
      },
      {
        "id": "p_spb_3",
        "title": "Бесплатная мастерская ремонта и проката детских колясок",
        "category": "Поддержка семей",
        "source": "x5",
        "author": "X5 Клуб × Волонтёры СПб",
        "budgetRub": 980000,
        "beneficiaries": "500 молодых семей",
        "summary": "Обменный фонд и сервис колясок, ходунков и детского инвентаря для молодых родителей.",
        "baseVotes": 276
      }
    ]
  },
  {
    "id": "c_kzn",
    "name": "Казань",
    "league": "megapolis",
    "leagueLabel": "Мегаполисы",
    "membersCount": 150,
    "activeBuyersPerHour": 52000,
    "fairnessCoef": 0.0081,
    "baseGroupPoints": 348000,
    "proposedProject": "Кулинарная студия и продуктовая поддержка приёмных семей",
    "sampleRoster": [
      "Мама Елена",
      "Тимур Г.",
      "Алина З.",
      "Руслан Х.",
      "Сабина Н."
    ],
    "projects": [
      {
        "id": "p_kzn_1",
        "title": "Общественная кухня и школа питания для выпускников детдомов",
        "category": "Детям и молодёжи",
        "source": "x5",
        "author": "БФ «Выручаем» · Татарстан",
        "budgetRub": 1650000,
        "beneficiaries": "420 подростков и семей",
        "summary": "Практические курсы готовки, выбора свежих продуктов без обмана и продуктовые сертификаты.",
        "baseVotes": 429
      },
      {
        "id": "p_kzn_2",
        "title": "Дворовая спортплощадка с мягким покрытием в Авиастроительном",
        "category": "Дворы и спорт",
        "source": "community",
        "author": "Мама Елена и соседи дома 18",
        "budgetRub": 1400000,
        "beneficiaries": "1 100 жителей",
        "summary": "Безопасное резиновое покрытие, баскетбольные кольца и скамейки для прогулок с детьми.",
        "baseVotes": 387
      },
      {
        "id": "p_kzn_3",
        "title": "Холодильники «Полка добра» в 8 магазинах Пятёрочка",
        "category": "Продуктовая помощь",
        "source": "x5",
        "author": "X5 Retail Group",
        "budgetRub": 920000,
        "beneficiaries": "1 400 нуждающихся ежемесячно",
        "summary": "Свежие овощи, молочка и хлеб в свободном доступе для пенсионеров и малоимущих.",
        "baseVotes": 356
      }
    ]
  },
  {
    "id": "c_ekb",
    "name": "Екатеринбург",
    "league": "megapolis",
    "leagueLabel": "Мегаполисы",
    "membersCount": 150,
    "activeBuyersPerHour": 62000,
    "fairnessCoef": 0.0068,
    "baseGroupPoints": 392400,
    "proposedProject": "Пункт тёплых вещей и 80 продуктовых сертификатов ветеранам Уралмаша",
    "sampleRoster": [
      "Виктор У.",
      "Анна Ш.",
      "Максим Ч.",
      "Юлия О.",
      "Глеб Р."
    ],
    "projects": [
      {
        "id": "p_ekb_1",
        "title": "Социальный пункт обогрева, одежды и горячего питания на Уралмаше",
        "category": "Помощь в трудной ситуации",
        "source": "x5",
        "author": "X5 · Островок безопасности",
        "budgetRub": 1720000,
        "beneficiaries": "760 человек за зиму",
        "summary": "Тёплый приём, консультации соцработников, горячие супы и комплекты зимней одежды.",
        "baseVotes": 332
      },
      {
        "id": "p_ekb_2",
        "title": "Безопасный переход и светофор у детской поликлиники №13",
        "category": "Безопасность",
        "source": "community",
        "author": "Родительский комитет района",
        "budgetRub": 1180000,
        "beneficiaries": "1 900 семей",
        "summary": "Проекционная зебра, лежачие полицейские и освещение пешеходного перехода.",
        "baseVotes": 311
      },
      {
        "id": "p_ekb_3",
        "title": "80 ежемесячных продуктовых сертификатов по 5 000 ₽ пожилым",
        "category": "Забота о старших",
        "source": "x5",
        "author": "Чижик & Пятёрочка",
        "budgetRub": 1200000,
        "beneficiaries": "80 одиноких пенсионеров",
        "summary": "Адресная оплата базовой продуктовой корзины в ближайших магазинах у дома.",
        "baseVotes": 298
      }
    ]
  },
  {
    "id": "c_sochi",
    "name": "Сочи",
    "league": "medium",
    "leagueLabel": "Средние города",
    "membersCount": 120,
    "activeBuyersPerHour": 26000,
    "fairnessCoef": 0.0162,
    "baseGroupPoints": 184300,
    "proposedProject": "Инклюзивная игровая и реабилитационная зона для детей в Адлере",
    "sampleRoster": [
      "Милана А.",
      "Денис К.",
      "София В."
    ],
    "projects": [
      {
        "id": "p_sochi_1",
        "title": "Инклюзивная детская площадка и логопедический кабинет в Адлере",
        "category": "Детям и инклюзия",
        "source": "x5",
        "author": "БФ «Выручаем»",
        "budgetRub": 1480000,
        "beneficiaries": "450 детей",
        "summary": "Качели для колясочников, развивающие бизиборды и бесплатные занятия с дефектологом.",
        "baseVotes": 264
      },
      {
        "id": "p_sochi_2",
        "title": "Уличные питьевые фонтаны и теневые навесы на остановках",
        "category": "Городская среда",
        "source": "community",
        "author": "Инициативная группа Хосты",
        "budgetRub": 890000,
        "beneficiaries": "3 200 жителей в день",
        "summary": "Защита от летней жары для пожилых и родителей с колясками по дороге в поликлинику.",
        "baseVotes": 241
      },
      {
        "id": "p_sochi_3",
        "title": "Поддержка горных сёл: автолавка со свежими продуктами по себестоимости",
        "category": "Продуктовая помощь",
        "source": "x5",
        "author": "Пятёрочка Юг",
        "budgetRub": 1250000,
        "beneficiaries": "680 семей отдалённых сёл",
        "summary": "Еженедельная доставка свежих овощей, молочки и хлеба без горной наценки.",
        "baseVotes": 228
      }
    ]
  },
  {
    "id": "c_perm",
    "name": "Пермь",
    "league": "medium",
    "leagueLabel": "Средние города",
    "membersCount": 120,
    "activeBuyersPerHour": 34000,
    "fairnessCoef": 0.0124,
    "baseGroupPoints": 226800,
    "proposedProject": "«Островок безопасности» + бесплатные социальные обеды в Закамске",
    "sampleRoster": [
      "Папа Сергей",
      "Вера И.",
      "Никита Ф."
    ],
    "projects": [
      {
        "id": "p_perm_1",
        "title": "Пункт помощи потерявшимся пожилым «Островок безопасности» и горячие обеды",
        "category": "Забота о старших",
        "source": "x5",
        "author": "X5 × ЛизаАлерт",
        "budgetRub": 1360000,
        "beneficiaries": "540 пожилых жителей",
        "summary": "Специально обученные сотрудники, браслеты помощи и 2 000 бесплатных обедов в Закамске.",
        "baseVotes": 279
      },
      {
        "id": "p_perm_2",
        "title": "Тёплая раздевалка и каток во дворе школы в Мотовилихе",
        "category": "Спорт и дети",
        "source": "community",
        "author": "Папа Сергей и тренеры двора",
        "budgetRub": 1050000,
        "beneficiaries": "800 школьников",
        "summary": "Бесплатный прокат коньков для детей из многодетных семей и отапливаемый модуль.",
        "baseVotes": 252
      },
      {
        "id": "p_perm_3",
        "title": "Ремонт крыши и актового зала в центре помощи детям",
        "category": "Детям",
        "source": "x5",
        "author": "БФ «Выручаем»",
        "budgetRub": 1550000,
        "beneficiaries": "160 воспитанников",
        "summary": "Замена кровли, тёплые окна и новая мебель для кружков творчества.",
        "baseVotes": 234
      }
    ]
  },
  {
    "id": "c_yar",
    "name": "Ярославль",
    "league": "medium",
    "leagueLabel": "Средние города",
    "membersCount": 110,
    "activeBuyersPerHour": 22000,
    "fairnessCoef": 0.0191,
    "baseGroupPoints": 156900,
    "proposedProject": "Социальный центр и бесплатные продуктовые наборы семьям Заволжья",
    "sampleRoster": [
      "Иван К.",
      "Дарья М.",
      "Олег П."
    ],
    "projects": [
      {
        "id": "p_yar_1",
        "title": "Семейный клуб и профориентация для подростков в Заволжье",
        "category": "Поддержка семей",
        "source": "x5",
        "author": "X5 · Местное сообщество",
        "budgetRub": 1150000,
        "beneficiaries": "390 подростков",
        "summary": "Компьютерный класс, курсы первой помощи и помощь психологов в трудных ситуациях.",
        "baseVotes": 215
      },
      {
        "id": "p_yar_2",
        "title": "Восстановление безопасных тротуаров к поликлинике №3",
        "category": "Городская среда",
        "source": "community",
        "author": "ТОС Брагино",
        "budgetRub": 960000,
        "beneficiaries": "2 100 жителей",
        "summary": "Ровная плитка, пониженные бордюры для колясок и поручни на подъёме.",
        "baseVotes": 248
      },
      {
        "id": "p_yar_3",
        "title": "60 наборов питания на неделю для одиноких мам",
        "category": "Продуктовая помощь",
        "source": "x5",
        "author": "Перекрёсток Добра",
        "budgetRub": 780000,
        "beneficiaries": "60 семей ежемесячно",
        "summary": "Молочные продукты, крупы, фрукты и детское питание с доставкой на дом.",
        "baseVotes": 199
      }
    ]
  },
  {
    "id": "c_ykt",
    "name": "Якутск",
    "league": "medium",
    "leagueLabel": "Средние города",
    "membersCount": 95,
    "activeBuyersPerHour": 14000,
    "fairnessCoef": 0.03,
    "baseGroupPoints": 118200,
    "proposedProject": "Тёплая остановка и субсидия свежих овощей многодетным семьям зимой",
    "sampleRoster": [
      "Айаал С.",
      "Сардана Н.",
      "Елена Т."
    ],
    "projects": [
      {
        "id": "p_ykt_1",
        "title": "Отапливаемый остановочный павильон с тревожной кнопкой у детской больницы",
        "category": "Городская среда",
        "source": "community",
        "author": "Совет семей Якутска",
        "budgetRub": 1620000,
        "beneficiaries": "1 500 человек в день в −45°C",
        "summary": "Застеклённый павильон с инфракрасным обогревом, табло автобусов и розетками.",
        "baseVotes": 312
      },
      {
        "id": "p_ykt_2",
        "title": "Зимняя программа «Свежие витамины» — снижение цены овощей и фруктов",
        "category": "Продуктовая помощь",
        "source": "x5",
        "author": "БФ «Выручаем»",
        "budgetRub": 1850000,
        "beneficiaries": "620 многодетных семей",
        "summary": "Компенсация авиа- и автологистики на яблоки, томаты, молочку и детское питание.",
        "baseVotes": 289
      },
      {
        "id": "p_ykt_3",
        "title": "Комплекты термобелья и тёплой обуви воспитанникам интерната",
        "category": "Детям",
        "source": "x5",
        "author": "Чижик · Север",
        "budgetRub": 940000,
        "beneficiaries": "145 детей",
        "summary": "Сертифицированные зимние комплекты до −50°C для прогулок и дороги в школу.",
        "baseVotes": 265
      }
    ]
  },
  {
    "id": "c_kungur",
    "name": "Кунгур (Пермский край)",
    "league": "small",
    "leagueLabel": "Малые города и сёла",
    "membersCount": 68,
    "activeBuyersPerHour": 2100,
    "fairnessCoef": 0.2,
    "baseGroupPoints": 18400,
    "proposedProject": "Оснащение школьной столовой и помощь одиноким пенсионерам",
    "sampleRoster": [
      "Татьяна Р.",
      "Борис М.",
      "Светлана К."
    ],
    "projects": [
      {
        "id": "p_kun_1",
        "title": "Новые пароконвектоматы и горячие завтраки в сельской школе №2",
        "category": "Детям и образование",
        "source": "x5",
        "author": "БФ «Выручаем»",
        "budgetRub": 980000,
        "beneficiaries": "420 учеников",
        "summary": "Замена устаревшего оборудования столовой и бесплатные полдники для младших классов.",
        "baseVotes": 188
      },
      {
        "id": "p_kun_2",
        "title": "Доставка дров, лекарств и продуктовых корзин пожилым в частном секторе",
        "category": "Забота о старших",
        "source": "community",
        "author": "Волонтёры Кунгура",
        "budgetRub": 640000,
        "beneficiaries": "130 ветеранов",
        "summary": "Зимняя волонтёрская служба помощи одиноким жителям за Сылвой.",
        "baseVotes": 204
      },
      {
        "id": "p_kun_3",
        "title": "Компьютерный класс и курсы финансовой безопасности для старшего поколения",
        "category": "Сообщество",
        "source": "x5",
        "author": "X5 Клуб · Центр добра",
        "budgetRub": 520000,
        "beneficiaries": "240 пенсионеров",
        "summary": "Защита от мошенников, обучение онлайн-сервисам и уютная зона чаепития.",
        "baseVotes": 162
      }
    ]
  },
  {
    "id": "c_dinskaya",
    "name": "ст. Динская (Краснодарский край)",
    "league": "small",
    "leagueLabel": "Малые города и сёла",
    "membersCount": 62,
    "activeBuyersPerHour": 1650,
    "fairnessCoef": 0.2545,
    "baseGroupPoints": 15900,
    "proposedProject": "Детский реабилитационный кабинет и поддержка малообеспеченных семей",
    "sampleRoster": [
      "Оксана Б.",
      "Юрий Ж.",
      "Мария Л."
    ],
    "projects": [
      {
        "id": "p_din_1",
        "title": "Бесплатный кабинет ЛФК и массажа для детей станицы",
        "category": "Детям и здоровье",
        "source": "x5",
        "author": "БФ «Выручаем»",
        "budgetRub": 1080000,
        "beneficiaries": "280 детей",
        "summary": "Оборудование для восстановления осанки и моторики без необходимости ездить в Краснодар.",
        "baseVotes": 196
      },
      {
        "id": "p_din_2",
        "title": "Сквер с теневыми лавочками и питьевой водой у ФАПа",
        "category": "Городская среда",
        "source": "community",
        "author": "Станичный совет",
        "budgetRub": 720000,
        "beneficiaries": "1 400 жителей",
        "summary": "Комфортное ожидание приёма врача для пожилых и мам с младенцами.",
        "baseVotes": 174
      },
      {
        "id": "p_din_3",
        "title": "Полка бесплатных продуктов «Выручаем» и наборы школьникам",
        "category": "Помощь семьям",
        "source": "x5",
        "author": "Пятёрочка Кубань",
        "budgetRub": 590000,
        "beneficiaries": "210 семей",
        "summary": "Еженедельное пополнение социальной полки местными фермерскими продуктами.",
        "baseVotes": 169
      }
    ]
  },
  {
    "id": "c_bolgar",
    "name": "Болгар (Татарстан)",
    "league": "small",
    "leagueLabel": "Малые города и сёла",
    "membersCount": 54,
    "activeBuyersPerHour": 820,
    "fairnessCoef": 0.5122,
    "baseGroupPoints": 8900,
    "proposedProject": "Школьный автобусный павильон и мобильная социальная помощь сёлам",
    "sampleRoster": [
      "Лилия Ф.",
      "Камиль Р.",
      "Ирина С."
    ],
    "projects": [
      {
        "id": "p_bol_1",
        "title": "Выездные наборы продуктов и тонометры в 11 малых сёл района",
        "category": "Помощь сёлам",
        "source": "x5",
        "author": "БФ «Выручаем»",
        "budgetRub": 840000,
        "beneficiaries": "310 пожилых сельчан",
        "summary": "Еженедельный маршрут соцработников с бесплатными продуктовыми наборами и измерением давления.",
        "baseVotes": 221
      },
      {
        "id": "p_bol_2",
        "title": "Закрытая тёплая остановка школьного автобуса на трассе у с. Три Озера",
        "category": "Безопасность детей",
        "source": "community",
        "author": "Ирина С. и родители села",
        "budgetRub": 680000,
        "beneficiaries": "95 школьников",
        "summary": "Освещённый ветрозащитный павильон, чтобы дети не мёрзли в ожидании утреннего рейса.",
        "baseVotes": 245
      },
      {
        "id": "p_bol_3",
        "title": "Оборудование для детского кружка робототехники и библиотеки",
        "category": "Образование",
        "source": "x5",
        "author": "X5 Клуб",
        "budgetRub": 610000,
        "beneficiaries": "180 детей",
        "summary": "Ноутбуки, наборы электроники и обновление фонда детской литературы.",
        "baseVotes": 178
      }
    ]
  },
  {
    "id": "c_myshkin",
    "name": "Мышкин (Ярославская обл.)",
    "league": "small",
    "leagueLabel": "Малые города и сёла",
    "membersCount": 48,
    "activeBuyersPerHour": 420,
    "fairnessCoef": 1,
    "baseGroupPoints": 4900,
    "proposedProject": "Отопление дома ветеранов + паромная переправа с социальной доставкой",
    "sampleRoster": [
      "Бабушка Галина",
      "Фёдор К.",
      "Нина В."
    ],
    "projects": [
      {
        "id": "p_mysh_1",
        "title": "Замена котлов отопления и тёплые окна одиноким старикам Мышкина",
        "category": "Забота о старших",
        "source": "community",
        "author": "Бабушка Галина и волонтёры",
        "budgetRub": 920000,
        "beneficiaries": "42 частных дома ветеранов",
        "summary": "Утепление домов к зиме, установка экономичных газовых котлов и дымовых датчиков.",
        "baseVotes": 294
      },
      {
        "id": "p_mysh_2",
        "title": "Бесплатная социальная доставка продуктов на левый берег Волги",
        "category": "Продуктовая помощь",
        "source": "x5",
        "author": "БФ «Выручаем»",
        "budgetRub": 740000,
        "beneficiaries": "260 жителей заречья",
        "summary": "Волонтёрская переправа и развоз свежих продуктов маломобильным жителям в распутицу.",
        "baseVotes": 271
      },
      {
        "id": "p_mysh_3",
        "title": "Спортивная площадка и хоккейная коробка для детского дома и школы",
        "category": "Детям",
        "source": "x5",
        "author": "X5 Retail Group",
        "budgetRub": 860000,
        "beneficiaries": "340 детей",
        "summary": "Заливка льда зимой, мини-футбол летом и комплекты формы для ребят.",
        "baseVotes": 238
      }
    ]
  }
];

export const BRAND_CHALLENGES: BrandChallengeDef[] = [
  {
    id: "stanciya_molochnaya",
    brand: "Станция Молочная",
    chain: "5ka",
    emoji: "🥛",
    tagline: "Собственная молочная марка «Пятёрочки» · без наценки",
    thresholdRub: 1500,
    thresholdCount: 3,
    charityPct: 5,
    bonusPoints: 180,
    charityMatchRub: 120,
    coFundNote: "5% с покупок и +120 ₽ при выполнении нормы за месяц идут в БФ «Выручаем» на детские молочные наборы",
  },
  {
    id: "krasnaya_cena",
    brand: "Красная цена / Глобал Вилладж",
    chain: "5ka",
    emoji: "🍅",
    tagline: "Базовые продукты и свежие овощи к семейному столу",
    thresholdRub: 2000,
    thresholdCount: 4,
    charityPct: 6,
    bonusPoints: 220,
    charityMatchRub: 150,
    coFundNote: "6% с каждой покупки перечисляется на наборы «Корзины доброты» пожилым людям",
  },
  {
    id: "prostokvashino",
    brand: "Простоквашино",
    chain: "perekrestok",
    emoji: "🥣",
    tagline: "Молочный партнёр сети «Перекрёсток»",
    thresholdRub: 1800,
    thresholdCount: 3,
    charityPct: 5,
    bonusPoints: 200,
    charityMatchRub: 140,
    coFundNote: "Каждые 3 покупки за месяц открывают софинансирование фонда +140 ₽",
  },
  {
    id: "chizhik_edlp",
    brand: "Чижик · Светаево / Щедрый год",
    chain: "chizhik",
    emoji: "🐤",
    tagline: "Модель EDLP — честная низкая цена и максимум порций на рубль",
    thresholdRub: 1200,
    thresholdCount: 3,
    charityPct: 7,
    bonusPoints: 250,
    charityMatchRub: 180,
    coFundNote: "7% с чеков EDLP и бонус 180 ₽ направляются на наборы «Праздник на стол»",
  },
];

export const ACHIEVEMENTS_CATALOG: AchievementDef[] = [
  {
    id: "visit_room",
    title: "Первый уют дома",
    desc: "Зайти в 3D-комнату и настроить пространство для Пятёрика или Пятюши",
    emoji: "🛋️",
    svgKey: "room",
    tier: 1,
    maxTarget: 1,
    category: "section",
    section: "room",
    bonusPoints: 60,
    charityMatchRub: 0,
  },
  {
    id: "visit_bathroom",
    title: "Чистюля X5",
    desc: "Открыть 3D-ванную и помыть питомца перед зеркалом или в душе",
    emoji: "🫧",
    svgKey: "bathroom",
    tier: 1,
    maxTarget: 1,
    category: "section",
    section: "bathroom",
    bonusPoints: 70,
    charityMatchRub: 25,
  },
  {
    id: "visit_games",
    title: "Игровой квартал",
    desc: "Посетить мини-игры, соревнование лиг или гранты на добрые дела",
    emoji: "🎮",
    svgKey: "games",
    tier: 1,
    maxTarget: 1,
    category: "section",
    section: "games",
    bonusPoints: 80,
    charityMatchRub: 0,
  },
  {
    id: "visit_deeds",
    title: "Волонтёр X5 на выезде",
    desc: "Открыть 3D-карту выездов добра (детдом, кухня, корзина доброты)",
    emoji: "🚗",
    svgKey: "deeds",
    tier: 2,
    maxTarget: 1,
    category: "section",
    section: "deeds",
    bonusPoints: 90,
    charityMatchRub: 50,
  },
  {
    id: "visit_achievements",
    title: "Хранитель Полки Добра",
    desc: "Открыть хаб «Праздник на стол · Челленджи»",
    emoji: "🏅",
    svgKey: "shelf",
    tier: 1,
    maxTarget: 1,
    category: "section",
    section: "achievements",
    bonusPoints: 100,
    charityMatchRub: 50,
  },
  {
    id: "cook_master",
    title: "Шеф-повар без просрочки",
    desc: "Проверить продукты, проконтролировать жар и подать 1 блюдо на кухне",
    emoji: "🍳",
    svgKey: "kitchen",
    tier: 2,
    maxTarget: 1,
    category: "action",
    bonusPoints: 120,
    charityMatchRub: 40,
  },
  {
    id: "charity_300",
    title: "Праздник на стол",
    desc: "Направить от 2 500 ₽ пожертвований в БФ «Выручаем»",
    emoji: "🎁",
    svgKey: "holiday",
    tier: 3,
    maxTarget: 2500,
    category: "charity",
    bonusPoints: 150,
    charityMatchRub: 60,
  },
  {
    id: "all_sections_tour",
    title: "Большой тур по экосистеме X5",
    desc: "Посетить все 5 разделов игры: Комнату, Праздник на стол, Игры, Выезды и Санузел",
    emoji: "🌟",
    svgKey: "ecosystem",
    tier: 3,
    maxTarget: 5,
    category: "tour",
    bonusPoints: 250,
    charityMatchRub: 100,
  },
];

export const CHALLENGE_DECKS: ChallengeDeckDef[] = [
  {
    id: "deck_prazdnik_main",
    title: "Праздник на стол · Главный челлендж",
    cadenceLabel: "Выполни все задания новогодней акции БФ «Выручаем» и накрой весь праздничный 3D-стол",
    cadenceType: "seasonal",
    countdownLabel: "4д, 14ч",
    emblemKey: "holiday_basket",
    deckBonusPoints: 150,
    deckBonusCharityRub: 50,
    tasks: [
      {
        id: "ch_quiz_holiday",
        title: "Секрет карты X5 Добро",
        desc: "Сколько процентов составляет благотворительная скидка для семей в акции «Праздник на стол»? Введи число (например, 5) и получи баллы.",
        rewardType: "points",
        rewardValue: 120,
        rewardLabel: "+120 ★",
        actionType: "quiz",
        actionLabel: "Попробовать",
        quizQuestion: "Размер скидки по карте X5 Добро на праздникнастол.рф (%)",
        quizAnswer: "5",
        quizHint: "Откройте вкладку «Конструктор» — тумблер скидки «−5% карты X5 Добро»!",
        targetCount: 1,
      },
      {
        id: "ch_build_basket",
        title: "Собери праздничный стол по Росстату",
        desc: "Подбери регион, проверь аллергены и отправь праздничную корзину в БФ «Выручаем».",
        rewardType: "charity",
        rewardValue: 60,
        rewardLabel: "+60 ₽",
        actionType: "link",
        actionLabel: "Перейти",
        actionHref: "#tab-constructor",
        targetCount: 1,
      },
      {
        id: "ch_round_receipt",
        title: "Округли чек добра",
        desc: "Округли чек на 1, 10, 50 или 100 ₽ — запись попадёт в открытый реестр X5D-* без ПДн.",
        rewardType: "points",
        rewardValue: 80,
        rewardLabel: "+80 ★",
        actionType: "link",
        actionLabel: "Перейти",
        actionHref: "#tab-ledger",
        targetCount: 3,
      },
      {
        id: "ch_route_remainder",
        title: "Направь остаток сертификата в акцию",
        desc: "Распредели свободный остаток от номинала сертификата в одну из 4 программ фонда.",
        rewardType: "charity",
        rewardValue: 50,
        rewardLabel: "+50 ₽",
        actionType: "link",
        actionLabel: "Перейти",
        actionHref: "#c-remainder-box",
        targetCount: 1,
      },
    ],
  },
  {
    id: "deck_care_routine",
    title: "Забота о Пятёрике и уют",
    cadenceLabel: "Каждый день этот челлендж начинается заново — успей завершить уход за питомцем до конца дня!",
    cadenceType: "daily",
    countdownLabel: "13ч, 29м",
    emblemKey: "care_heart",
    deckBonusPoints: 90,
    deckBonusCharityRub: 25,
    tasks: [
      {
        id: "ch_wash_bath",
        title: "Сделай процедуру ухода в 3D-ванной",
        desc: "Почисти зубы, умойся у раковины или прими тропический душ.",
        rewardType: "points",
        rewardValue: 60,
        rewardLabel: "+60 ★",
        actionType: "link",
        actionLabel: "Перейти",
        actionHref: "./bathroom.html",
        targetCount: 1,
      },
      {
        id: "ch_cook_kitchen",
        title: "Приготовь блюдо на мини-кухне без просрочки",
        desc: "Проверь срок годности продуктов и поймай идеальный жар для Пятёрика или Пятюши.",
        rewardType: "points",
        rewardValue: 80,
        rewardLabel: "+80 ★",
        actionType: "link",
        actionLabel: "Перейти",
        actionHref: "./index.html?open=kitchen",
        targetCount: 1,
      },
      {
        id: "ch_clean_home",
        title: "Поддержи чистоту комнаты на уровне 95%+",
        desc: "Чистый дом радует маскота и даёт доступ к бонусам в лиге города.",
        rewardType: "points",
        rewardValue: 40,
        rewardLabel: "+40 ★",
        actionType: "auto",
        actionLabel: "Выполнить",
        targetCount: 95,
      },
    ],
  },
  {
    id: "deck_minigames",
    title: "Мини-игры и Лиги городов",
    cadenceLabel: "Каждый день обновляется прогресс игр доброты и голосования за проекты родных городов!",
    cadenceType: "daily",
    countdownLabel: "13ч, 29м",
    emblemKey: "games_wheel",
    deckBonusPoints: 120,
    deckBonusCharityRub: 35,
    tasks: [
      {
        id: "ch_games_played",
        title: "Сыграй в любые мини-игры 3 раза и получи награду",
        desc: "Выбирай любую из 5 мини-игр — баллы идут в командный зачёт города.",
        rewardType: "points",
        rewardValue: 70,
        rewardLabel: "+70 ★",
        actionType: "link",
        actionLabel: "Перейти",
        actionHref: "./games.html",
        targetCount: 3,
      },
      {
        id: "ch_spin_roulette",
        title: "Определи грант добра X5 для города",
        desc: "Открой вкладку «Гранты и проекты добра» и выбери победителя грантового фонда.",
        rewardType: "points",
        rewardValue: 60,
        rewardLabel: "+60 ★",
        actionType: "link",
        actionLabel: "Перейти",
        actionHref: "./games.html?tab=city",
        targetCount: 1,
      },
      {
        id: "ch_vote_project",
        title: "Проголосуй за локальный проект жителей",
        desc: "Поддержи социальный проект в городе-победителе или родном городе.",
        rewardType: "points",
        rewardValue: 50,
        rewardLabel: "+50 ★",
        actionType: "link",
        actionLabel: "Перейти",
        actionHref: "./games.html?tab=city",
        targetCount: 1,
      },
    ],
  },
  {
    id: "deck_home_deeds",
    title: "Комната, гардероб и 3D-выезды",
    cadenceLabel: "Обустраивай 3D-студию и отправляй седан X5 на добрые дела во двор и социальную кухню.",
    cadenceType: "daily",
    countdownLabel: "13ч, 29м",
    emblemKey: "deeds_car",
    deckBonusPoints: 110,
    deckBonusCharityRub: 40,
    tasks: [
      {
        id: "ch_wardrobe_item",
        title: "Примерь или купи наряд в 3D-гардеробе",
        desc: "Открой гардероб и обнови образ Пятёрика или Пятюши (кепка X5, очки, жилет волонтёра).",
        rewardType: "points",
        rewardValue: 50,
        rewardLabel: "+50 ★",
        actionType: "link",
        actionLabel: "Перейти",
        actionHref: "./index.html?drawer=wardrobe",
        targetCount: 7,
      },
      {
        id: "ch_decor_upgrade",
        title: "Обустрой минимум 7 категорий интерьера",
        desc: "Подбери диван, шкаф, торшер и освещение в разделе «Интерьер».",
        rewardType: "points",
        rewardValue: 60,
        rewardLabel: "+60 ★",
        actionType: "link",
        actionLabel: "Перейти",
        actionHref: "./index.html?drawer=decor",
        targetCount: 7,
      },
      {
        id: "ch_volunteer_ride",
        title: "Выполни хотя бы 1 3D-выезд добровольца",
        desc: "Отвези продукты пожилым соседям, на социальную кухню или в детский дом.",
        rewardType: "charity",
        rewardValue: 80,
        rewardLabel: "+80 ₽",
        actionType: "link",
        actionLabel: "Перейти",
        actionHref: "./deeds.html",
        targetCount: 1,
      },
    ],
  },
  {
    id: "deck_stm_partners",
    title: "Партнёры СТМ и Полка Добра",
    cadenceLabel: "Покупай марки X5 и подвешивай наборы на Полку Добра — до 7% перечисляется в БФ «Выручаем».",
    cadenceType: "seasonal",
    countdownLabel: "4д, 14ч",
    emblemKey: "stm_shelf",
    deckBonusPoints: 200,
    deckBonusCharityRub: 100,
    tasks: [
      {
        id: "ch_quiz_chizhik",
        title: "Секрет модели «Чижик EDLP»",
        desc: "В «Чижике» нет промо-купонов, поэтому чеки дают повышенный множитель в лиге. Какой? (введи 1.1)",
        rewardType: "points",
        rewardValue: 90,
        rewardLabel: "+90 ★",
        actionType: "quiz",
        actionLabel: "Попробовать",
        quizQuestion: "Множитель бонусов чека сети «Чижик» (например: 1.1)",
        quizAnswer: "1.1",
        quizHint: "Подсказка: множитель указан прямо на кнопке «Чижик ×1.1»!",
        targetCount: 1,
      },
      {
        id: "ch_brand_stanciya",
        title: "Станция Молочная · софинансирование 5%",
        desc: "Отметь покупку на сумму 1 500 ₽/мес — партнёр добавит 5% в фонд «Выручаем».",
        rewardType: "charity",
        rewardValue: 90,
        rewardLabel: "+90 ₽",
        actionType: "brand",
        actionLabel: "Выполнить",
        brandId: "stanciya_molochnaya",
        targetCount: 1500,
      },
      {
        id: "ch_brand_chizhik",
        title: "Продукты Чижик EDLP · 7% в фонд",
        desc: "Собери 1 200 ₽ чеками «Чижик EDLP» — 7% и бонус +180 ₽ уйдут в наборы «Праздник на стол».",
        rewardType: "charity",
        rewardValue: 180,
        rewardLabel: "+180 ₽",
        actionType: "brand",
        actionLabel: "Выполнить",
        brandId: "chizhik_edlp",
        targetCount: 1200,
      },
      {
        id: "ch_shelf_item",
        title: "Подвесь продуктовый набор на Полку Добра",
        desc: "Оплати подвешенный овощной набор или обменяй 100 ★ X5 Клуба на 25 ₽ в корзину.",
        rewardType: "charity",
        rewardValue: 150,
        rewardLabel: "Полка +",
        actionType: "suspend",
        actionLabel: "Подвесить · 150 ₽",
        targetCount: 4,
      },
    ],
  },
  {
    id: "deck_xp_ladder",
    title: "Больше баллов Х5 Клуба",
    cadenceLabel: "Каждый понедельник эта гонка обновляется — забирай поэтапные бонусы за баллы доброты!",
    cadenceType: "weekly",
    countdownLabel: "5д, 3ч",
    emblemKey: "xp_stars",
    deckBonusPoints: 250,
    deckBonusCharityRub: 150,
    tasks: [
      {
        id: "ch_xp_1500",
        title: "Набери 1 500 ★ Х5 Клуба",
        desc: "Просматривать и тратить баллы можно на главном экране комнаты и в гардеробе.",
        rewardType: "points",
        rewardValue: 100,
        rewardLabel: "+100 ★",
        actionType: "auto",
        actionLabel: "Забрать",
        targetCount: 1500,
      },
      {
        id: "ch_xp_3000",
        title: "Набери 3 000 ★ Х5 Клуба",
        desc: "Проходи мини-игры, готовь блюда и поддерживай проекты добра городов.",
        rewardType: "points",
        rewardValue: 150,
        rewardLabel: "+150 ★",
        actionType: "auto",
        actionLabel: "Забрать",
        targetCount: 3000,
      },
      {
        id: "ch_xp_5000",
        title: "Набери 5 000 ★ Х5 Клуба",
        desc: "Максимальная ступень недели — дополнительное удвоение вклада в фонд!",
        rewardType: "charity",
        rewardValue: 150,
        rewardLabel: "+150 ₽",
        actionType: "auto",
        actionLabel: "Забрать",
        targetCount: 5000,
      },
    ],
  },
];

export function findDecorItem(slot: string, itemId: string): DecorItem | null {
  const cat = DECOR_CATALOG.find((x) => x.key === slot);
  return cat?.items.find((i) => i.id === itemId) ?? null;
}

export function getDecorPrice(aptId: string, slot: string, itemId: string): number {
  const item = findDecorItem(slot, itemId);
  if (!item) return 0;
  if (aptId === "studio" && typeof item.studioPrice === "number") return item.studioPrice;
  return item.price ?? 0;
}

export function computeApartmentCompletion(aptState?: ApartmentState | null): ApartmentCompletion {
  if (!aptState?.cfg) {
    return { doneCount: 0, total: STUDIO_REQUIRED_SLOTS.length, pct: 0, complete: false };
  }
  const doneCount = STUDIO_REQUIRED_SLOTS.filter((slot) => {
    const val = aptState.cfg[slot];
    return Boolean(val && val !== "none");
  }).length;
  const total = STUDIO_REQUIRED_SLOTS.length;
  return {
    doneCount,
    total,
    pct: Math.round((doneCount / total) * 100),
    complete: doneCount >= total,
  };
}

export function getCityById(cityId?: string | null): CityCommunityDef {
  return CITY_COMMUNITIES.find((c) => c.id === cityId) ?? CITY_COMMUNITIES[0];
}

export function defaultStudioApartment(): ApartmentState {
  return {
    id: "studio",
    title: APARTMENT_META.studio.title,
    unlocked: true,
    price: 0,
    ownedDecor: [
      "floor:oak",
      "wall:cream",
      "sofa:cream_plaid",
      "lamp:classic",
      "curtains:linen_cream",
      "shelf:bookshelf",
      "chandelier:bulb",
    ],
    cfg: {
      floor: "oak",
      wall: "cream",
      sofa: "cream_plaid",
      pouf: "none",
      tv: "none",
      chandelier: "bulb",
      lamp: "classic",
      curtains: "linen_cream",
      shelf: "bookshelf",
      table: "none",
      rug: "none",
      decor: "none",
      lighting: "auto",
    },
  };
}

export function defaultWhiteboxApartment(): ApartmentState {
  return {
    id: "whitebox_jk",
    title: APARTMENT_META.whitebox_jk.title,
    unlocked: false,
    price: APARTMENT_META.whitebox_jk.unlockPrice,
    ownedDecor: [
      "floor:concrete_whitebox",
      "wall:whitebox_plaster",
      "chandelier:bulb",
    ],
    cfg: {
      floor: "concrete_whitebox",
      wall: "whitebox_plaster",
      sofa: "none",
      pouf: "none",
      tv: "none",
      chandelier: "bulb",
      lamp: "none",
      curtains: "none",
      shelf: "none",
      table: "none",
      rug: "none",
      decor: "none",
      lighting: "day",
    },
  };
}
