# КТ-Р05/Д01 S1 — изолированный транзакционный DataStore

Основание: issue #29, решения CPU 7344045546 / 7344059950. База main `e45f768daf6f7db319339fed4138f4c7aa95fc8f`; production `174f320daa181d063d61224f90079bf39814371c`; совместимость проверяется с замороженным PR28 `0e27feb9cf752e05bd837dd1f145b68d7b99dd85`. Это инженерный стенд S1, не перевод приложения на новый backend.

## Границы

`index.html` и `storage.js` не меняются. Новый `idb-store.js` не подключён к обычному запуску, не читает и не пишет localStorage. Разрешены только явно именованные БД `prorabka-s1-*`, явное тестовое поколение и явно переданный синтетический initialRaw. `prorabka-db` отвергается. Само имя не является защитой от злонамеренного same-origin JS; это ограничение безопасного использования стенда.

Открытие существующей БД не перезаписывает seed и не меняет generation/minWriterVersion. При отсутствии canonical и initialRaw — отказ. Удаление БД и выдача нового поколения не являются поддерживаемым rollback. В S2 выдача generation и version gate должны быть увязаны с отдельно проверенным cut-over, а не с автоматической повторной инициализацией. Реальных данных здесь нет.

## API и состояния

```js
const opened = await ProrabkaIdbS1.open({
  databaseName: 'prorabka-s1-example', storageGeneration: 'synthetic-generation',
  writerVersion: 1, minWriterVersion: 1, initialRaw: syntheticJsonV3
});
if (!opened.ok) { /* blocked/failed, никакого fallback */ }
const store = opened.store;
const current = await store.readSnapshot();
const result = await store.commit(current.expectedRevision, candidate, recordChanges, {
  operationId: stableOperationId, type: 'save'
});
```

- `readSnapshot/readRaw/prepareJsonExport` — async результат с `status`, `ok`, `value`, точным `raw`, `expectedRevision={storageGeneration,revision}`. Export — сохранённый проверенный raw, не сериализация живой формы. Generation/minWriterVersion остаются вне экспортируемой предметной схемы JSON v3.
- `confirmed()` — синхронная изолированная копия последнего подтверждённого этим handle состояния; она не обновляется уведомлением или конфликтным кандидатом. Refresh — отдельный явный `readSnapshot`.
- `commit` — `ok`, `conflict`, `blocked` или `failed`. Только `ok && committed` означает новую запись. `ok && alreadyApplied` — доказанный повтор существующей операции, без записи/роста ревизии. Возвращается актуальное canonical state, а не прежний результат операции, чтобы replay не откатил локальный confirmed.
- На ошибке возвращается прежний confirmed handle; кандидат и форма остаются у вызывающего кода. Модуль не очищает формы. Lab-UI показывает «сохранено» только после завершения Promise.
- `operationId` обязателен, стабилен между повторами и принадлежит одному полному запросу, включая исходную ревизию. Повтор с другим содержимым — conflict. Разные operationId не объединяются по содержимому.
- `requestPersistence()` — явный best-effort запрос; denied/false/исключение возвращает granted:false, guaranteed:false. Даже granted не является гарантией физической долговечности.
- Слишком старый writer может читать/экспортировать, но commit блокируется. MinWriterVersion проверяется внутри транзакции каждый раз, даже если изменился после открытия handle. Это протокольный compatibility gate, не ACL против произвольного JS того же origin.
- `intent.type=import/restore` заблокирован в S1. Нет checkpoint recovery API, cut-over, merge двух баз или автоматического переноса старого primary. Эти работы относятся к S2/S3; #24 не объявляется исправленной.

## Хранение и атомарность

Одна IDB БД версии 1: object stores `canonical`, `operations`, `checkpoints`. Единственный canonical record: schema, storageGeneration, minWriterVersion, целочисленная монотонная revision и raw. `synthetic-seed` — неизменяемый тестовый исходный checkpoint, записывается вместе с первой canonical записью. Это не внешняя резервная копия, не реализация S3 и не физическая гарантия power-loss.

Кандидат сериализуется/проверяется до транзакции. В одной readwrite-транзакции читается canonical, внутри неё проверяются generation, writerVersion, operationId и ожидаемая revision. Относительные проверки истории, ссылок, закрытых периодов и зарплаты выполняются синхронным policy-движком над текущим raw. Затем ставятся canonical.put и operations.add; успех возвращается только из transaction.complete. Ошибка/abort до complete откатывает обе записи. Ревизия растёт на 1, предельное safe integer блокируется. Внутри active transaction нет await, сетевых запросов, таймеров или внешних Promise.

Отказ после завершённой транзакции не может отменить commit. Тест потери страницы после complete проверяет перечитывание и повтор operationId без второго события. Это отличается от abort до complete; нельзя утверждать «ничего не сохранилось» после потери подтверждения клиентом.

Изменение legacy localStorage никак не заменяет IDB-canonical. В S1 это свойство изоляции, не реализованный cut-over: рабочее приложение продолжает писать старый primary. Операции разных устройств не синхронизируются.

## Policy без дублирования всей предметной модели

prepareTransition использует существующие parseJsonSafely/validate/createDataStore в памяти, с адаптером, который имеет только один in-memory primary и не может писать legacy backup. Так сохраняются проверки ID, ссылок, закрытых периодов, зарплаты, attendanceEditHistory и построение financeHistory с повторяющимися событиями. Дополнительная чистая objectNameKey/assert проверяет глобальные имена в лабораторном адаптере (NFC, Unicode-пробелы, ru-case, ё/е) без изменения названий. Рабочий main validator не переписывается.

Поддерживаются JSON v3, все текущие поддерживаемые данные main и opaque свойства. Проверены точный seed/export, вложения/ссылки, works.volume/futureFactId, повторные financeHistory и расчётные запреты. Непредставимые/небезопасные JSON числа и не-JSON значения отклоняются, не заменяются нулём/null.

Default main policy не умеет строго проверять новые коллекции PR28. Поэтому presence quantityWorks/quantityFacts/quantityHistory без соответствующей policy блокируется, а не принимается как разрешение записи. Тестовый harness загружает из git триплет API/домена замороженного PR28, передаёт `policy` явно и проверяет полноценные количественные работы, факт, историю, дополнительный финансовый commit и отказ потери связей/истории. Код PR28 не копируется в runtime S1 и ветка PR28 не меняется. Будущий merge/новый HEAD потребует повторения этой совместимости.

## Доказательства в реальном браузере

Стенд `tests/idb-lab.html` обслуживается только тестовым HTTP server. Edge/Playwright создаёт отдельные контексты с синтетическими данными. Две/три страницы — реальные разные browser targets одного origin; target ID, время, результаты и финальные raw/история/ревизии сохранены в s1-idb-results.json, снимки — s1-2-tabs-*.png/s1-3-tabs-*.png.

| Исходная гонка/отказ | Проверка | Ожидаемый результат |
|---|---|---|
| Legacy check-then-write | Настоящие localStorage get/set двух вкладок; синхронный XHR-барьер только в read-hook старого тестового адаптера удерживает две реальные прочитанные версии | 2 success, итог содержит только одну операцию — независимое воспроизведение потери |
| IDB, 2/3 writer одной revision | BroadcastChannel только одновременно отпускает старт, не согласовывает записи; CAS в IDB | 1 committed, остальные conflict; форма/confirmed проигравшего не подменены |
| Явный refresh и повтор проигравших | Новая ревизия, сохранённый ввод | Все впоследствии подтверждённые операции и события сохранены, без потери победителя |
| Request success | Снимки флагов в реальном put.success и tx.complete | Promise ещё pending на request.success; success только после complete |
| beforeTransaction/afterRead/beforePut/afterPut | Synchronous fault injection; после put имитируется QuotaExceededError | Canonical, operations и seed checkpoint прежние; повтор работает |
| Abort инициализации | Ошибка после seed put в той же транзакции | Нет ни canonical, ни checkpoint; повторная инициализация согласована |
| Stale/sleep/ABA | Переключение business state B→A, старая revision; max safe integer | Конфликт/блокировка, ревизия не переиспользуется |
| Writer gate/generation | Старая версия, другой generation, изменение gate после open | Запись запрещена внутри транзакции, экспорт читаемого source допустим |
| Повтор/потеря страницы | Страница закрыта после commit; новый handle повторяет operationId | alreadyApplied, без новой ревизии/истории; иной payload — conflict |
| IDB недоступна/connection closed/persist denied | Настоящие API или явный injected отказ | Нет fallback и ложной долговечности |
| JSON/ссылки/история/закрытые периоды/зарплата | Реальный IDB commit плюс модульная policy регрессия | Отказ, без частичной записи |
| Несовместимый import/restore | Явный неподдерживаемый intent | Blocked до записи; S3 не реализуется скрытно |

Quota здесь — инъекция ошибки/abort в реальную транзакцию, не доказательство физического исчерпания диска. Физический Safari/iPhone, power-loss и browser eviction не проверены. Уведомления storage не имитируют новую атомарность; новый протокол вообще от них не зависит. Тайм-аут старого XHR-барьера нужен только чтобы провалить зависший тест, не является lock нового writer.

## Исчерпывающий список писателей для S2

Машинная инвентаризация всех вызовов save/commit и обёрток: [s1-write-sites.json](s1-write-sites.json). Содержит SHA исходников, SHA-256 текста, точные строки/колонки и полный текст каждого вызова. Ничего из этого не переведено на async в S1.

| Источник | Каждая строка вызова | Область перевода S2 |
|---|---|---|
| main index.html | 774 | Статус/закрытие/переоткрытие подотчётного отчёта |
| main index.html | 792 | Расходы и вложения |
| main index.html | 824 | Основной persistence.commit внутри save |
| main index.html | 863, 866, 871 | saveNewRecords/saveNewRecord/saveRecord |
| main index.html | 880 | Общий delete |
| main index.html | 1298, 1313, 1340 | Общие формы, works+фото, график/стадии |
| main index.html | 1353, 1367, 1386, 1400 | Подотчёт, выплаты, исторические ставки, массовые выплаты |
| main index.html | 1966 | JSON import; блокируется/перепроектируется до S3 |
| main index.html | 2018, 2027, 2034 | Отмена движения, складские позиции и движения |
| main index.html | 2069 | Импорт сотрудников |
| main index.html | 2229 | Прямой commit исправления managerId |
| main index.html | 2352, 2369 | Commit исторического табеля и UI-подтверждение |
| main index.html | 2737 | Прямой commit массового табеля с attendanceBatch |
| PR28 quantity-ui.js | 125 | Запись количественного журнала; проверка подтверждения/снятие буфера только после async complete |

Итого 24 вызова (23 в main, 1 в замороженном quantity-ui). Кроме них S2 должен заменить синхронную загрузку и экспорт/проверку raw, убрать tentative mutation глобального db до commit и изменить все if(save...)/очистки форм/рендеры. Адаптер localStorage создаётся index.html:806; его нельзя оставить вторым canonical writer. Временный sessionStorage не становится предметной базой; отпечатки/ревизии буферов надо увязать с generation IDB. Синхронный callback нельзя просто заменить Promise: Promise truthy ошибочно очистит формы.

## Передача

S1 → независимый АУДИТ → решение CPU о S2. Ни готовность S1, ни зелёный CI не разрешают cut-over, реальные миграции, merge, production, публикацию или ежедневные внешние копии. #24/S3, old-client/offline gate #30 и внешние архивы S4 остаются отдельными этапами.
