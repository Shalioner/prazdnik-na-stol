# BULLSEYE · Праздник на стол × Пятёрик Добра · Вайбкодинг добрых дел (X5 Tech × БФ «Выручаем»)

## Contract

Official source: https://habr.com/ru/companies/X5Tech/articles/1111190/ ; https://docs.google.com/document/d/15HuX0miTRo09SsOo9fbrXKsA6kyGHaQLSiQqAHhtHhM/edit?tab=t.0#heading=h.3j9j3ccun3ep
Judges: Представители Х5 Клуб, Х5 Tech и Благотворительного фонда «Выручаем» (нечётный состав; персональный состав публично не раскрывается, п. 5.1 Правил)
Weights: not published

| Criterion | Weight |
|---|---|
| Практическая польза проекта для Фонда и его благополучателей | 0 |
| Возможность реализации и дальнейшего использования проекта | 0 |
| Качество и работоспособность представленного решения | 0 |
| Оригинальность предложенного подхода | 0 |

## Judge rounds

| Round | Type | Date | Weighted score | Lowest criterion | Top finding | Fixed? |
|---|---|---|---|---|---|---|
| R1 | blind + adversarial | 2026-12-05 | 7.04 (7.70 / 6.38) | Возможность реализации и дальнейшего использования проекта 6.5 | Публичный URL живого демо возвращает HTTP 404 (high) | pending |

## Log

### ▶ STATUS · Judge round 1 (adversarial) · 2026-12-05 13:07 +03:00
- Changed: recorded judging/round-1/scorecard-adversarial.json (judge: hackathon-judge subagent (fresh session))
- Verified: weighted 6.38 recomputed with the Contract weights (judge stated 6.4); findings 4 high · 4 medium · 1 low; 7 non-issues listed by the judge
- Numbers: Практическая польза проекта для Фонда и его благополучателей 7 · Возможность реализации и дальнейшего использования проекта 6 · Качество и работоспособность представленного решения 6 · Оригинальность предложенного подхода 6.5 → 6.38
- Next: fact-check every finding in judging/round-1/triage.md before fixing anything. Biggest gap: Сочетание формально-репутационных блокеров (live URL 404, следы очистки Gold Apple/РЭУ в публичном репозитории под риск п. 4.3 и нестандартный устаревший чек «гречки» под п. 4.1б) с реальными уязвимостями безопасности (stored XSS, обход 0-PII/CSV-экспорта) и падающим E2E-скриптом.

### ▶ STATUS · Judge round 1 (blind) · 2026-12-05 13:07 +03:00
- Changed: recorded judging/round-1/scorecard-blind.json (judge: hackathon-judge subagent (fresh blind session))
- Verified: weighted 7.70 recomputed with the Contract weights (judge stated 7.7); findings 2 high · 5 medium · 1 low; 5 non-issues listed by the judge
- Numbers: Практическая польза проекта для Фонда и его благополучателей 7.5 · Возможность реализации и дальнейшего использования проекта 7 · Качество и работоспособность представленного решения 7.8 · Оригинальность предложенного подхода 8.5 → 7.70
- Next: fact-check every finding in judging/round-1/triage.md before fixing anything. Biggest gap: Публичное демо по ссылке https://shalioner.github.io/x5/ не развёрнуто (HTTP 404), а подаваемые документы (README, HABR_SUBMISSION, x5-grechka-submission) устарели на 3 дня относительно фактического кода.
