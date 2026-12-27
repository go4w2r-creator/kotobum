# STATE.md — «КотоБум!»

## Дерево файлов
```text
kotobum/
├── SKILLS.md
├── STATE.md
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── public/
└── src/
    ├── main.ts
    ├── style.css
    ├── vite-env.d.ts
    ├── game/
    │   ├── Terrain.ts
    │   ├── Weapons.ts
    │   ├── Fighter.ts
    │   ├── Projectile.ts
    │   ├── BotAI.ts
    │   ├── SoundFX.ts
    │   ├── Fullscreen.ts
    │   ├── YandexSDK.ts
    │   └── PlayerProfile.ts
    └── scenes/
        ├── MenuScene.ts
        ├── BattleScene.ts
        └── HangarScene.ts
```

## API классов

### Terrain (`src/game/Terrain.ts`)
- `MapId = 'asteroid' | 'twin_peaks' | 'bridge' | 'floating_rocks'`; экспорт `MAP_PRESETS`, `MAP_IDS`, `CRYSTAL_PALETTES`.
- Пресеты карт (`MAP_PRESETS[id]`: `name`, `seed`, `spawns`, `theme`, `crystals`):
  - `asteroid` «Астероид Кристаллов» — широкий остров с холмом в центре (фиолетовый камень, спавн x 340/940).
  - `twin_peaks` «Две Скалы» — два высоких острова с пропастью посередине (синий лёд, x 340/940).
  - `bridge` «Космо-Мост» — два острова + тонкий разрушаемый мост 18 px (песчаник, x 300/980).
  - `floating_rocks` «Пояс Осколков» — 4 платформы на разной высоте (изумруд, x 230/1080).
- `constructor(scene, width, height, mapId = 'asteroid')` — `CanvasTexture 'terrain'`, рисует выбранную карту (порода, почва, кристаллы); детерминированный ГПСЧ по seed карты.
- `getSpawns(): { player, bot }` — безопасные точки спавна (x по пресету, y по поверхности).
- `getCrystalGlows(): { x, y, height, color }[]` — кристаллы для мерцания в сцене.
- `getDebrisColors(): number[]` — цвета породы/почвы карты для каменных осколков взрывов.
- `isSolid(x, y): boolean` — твёрдость по альфе пикселя (кэш `ImageData`).
- `getSurfaceY(x): number | null` — первый твёрдый пиксель сверху вниз.
- `destroyCircle(x, y, radius): void` — вырезание кратера (`destination-out`), сброс кэша, `refresh()`.
- `destroy(): void` — удаление изображения и текстуры.

### Weapons (`src/game/Weapons.ts`)
- `WeaponId = 'fish_rocket' | 'plasma_drill' | 'cluster_yarn' | 'hyper_fish'`; экспорт `WEAPONS`, `WEAPON_IDS`, `WeaponDef`.
- Поля `WeaponDef`: `name`, `icon`, `damage`, `craterRadius`, `blastRadius`, `gravityScale`, `knockback`, `cooldown` (ходов), `color`, `description`, опц. `drillDistance`, `clusterCount`, `childDamage`, `childCrater`, `childBlast`.
- Пресеты:
  - `fish_rocket` «Рыбо-ракета» — урон 30, кратер 42, blast 70, гравитация ×1, отбрасывание ×1.
  - `plasma_drill` «Плазма-бур» — урон 26, кратер 50, blast 74, гравитация ×1.1, `drillDistance: 30`.
  - `cluster_yarn` «Кластер-клубок» — урон 18, кратер 32, blast 56, 3 мини-клубка (урон 14, кратер 26, blast 46).
  - `hyper_fish` «Гипер-рыба» — урон 45, кратер 72, blast 112, гравитация ×1.35, отбрасывание ×1.85, `cooldown: 2`.

### Fighter (`src/game/Fighter.ts`, extends Container)
- Поля: `fighterName`, `isPlayer`, `maxHp`, `hp`, `isAlive`, `facing`, `vy`, `vx`, `aimAngle`, `moveEnergy`, `hitRadius = 24`.
- Блок 4: `maxActionPoints = 100`, `actionPoints`, `damageBoost`, `shotMode: 'normal' | 'double' | 'triple' | 'jetpack'`; экспорт `SKILL_COSTS` (damage 40, double 60, triple 70, jetpack 50).
- Блок 9: `FighterOptions` (`maxActionPoints`, `damageMultiplier`, `skin`, `helmet`, `showHud`); поля `damageMultiplier`, `catSkin`, `helmet`; `setAppearance(skin, helmet)` — перерисовка; палитры пород (`ginger`, `tuxedo`, `calico`, `cyber`) и 4 шлема (`classic`, `visor`, `gold`, `viking`) в `drawBody`/`drawHelmet`; `showHud: false` — превью без имени, HP-бара, прицела и пушки.
- `updatePhysics(dt, terrain)` — гравитация 1800, импульс, приземление, гибель при `y > 760`.
- `move(dir, dt, terrain)` — 170 px/с, шаг вверх до 10 px, расход `moveEnergy` 0.25/px.
- `takeDamage(amount)`, `applyKnockback(vx, vy)`, `getHitCenter()`, `face(dir)`, `setAimAngle(deg)` (кламп −20..85), `setAimVisible(bool)`, `resetForTurn()`, `consumeSkills()`, `teleportTo(x, y)`.

### Projectile (`src/game/Projectile.ts`)
- `constructor(scene, x, y, vx, vy, wind, owner, options?)`; `options: { damageMultiplier, radiusMultiplier, scale, jetpack, weapon, isClusterChild, spawnChild }`.
- `update(dt, terrain, fighters)` — гравитация `420 * gravityScale`, ветер `wind * 18`, подшаги 3 px, столкновения.
- Взрыв: кратер/урон/радиус/отбрасывание из `WEAPONS[weapon]` (для мини-клубка — `child*`), × множители навыков; урон по площади с falloff, цифры урона.
- `plasma_drill`: при касании земли режет туннель вперёд на 30 px (радиус 9, шаг 4), бирюзовая вспышка на входе, затем взрыв 50 px внутри.
- `cluster_yarn`: первый взрыв вызывает `spawnChild` 3 раза (vx −190/0/+190, vy ≈ −280..−330); дети `isClusterChild` не делятся.
- `hyper_fish`: белая вспышка всего экрана, двойное ударное кольцо, тряска камеры 320 мс / 0.02, увеличенные частицы и взрыв.
- Мощные взрывы (кратер ≥ 48): ударное кольцо, больше искр/дыма, каменные осколки цветов карты (`terrain.getDebrisColors()`).
- Визуалы: `drawFishRocket(hyper)`, `drawDrill`, `drawYarnBall`, `drawFireball`; `jetpack` — перенос владельца в точку падения.
- `finished: boolean`, `destroy()`.

### BotAI (`src/game/BotAI.ts`)
- `chooseBotShot(bot, target, terrain, wind, actionPoints, hyperReady = true): BotDecision` — `{ angle, power, damage, double, jetpack, weapon }`.
- Симуляция баллистики (гравитация 420, ветер ×18, скорость 300+600*power, dt 1/120), сетка углов 15..80 и силы 0.25..0.95 + 2 уточняющих прохода, затем погрешность ±2.5° / ±0.03.
- Оружие: 22% `hyper_fish` (если готова), 20% `plasma_drill`, 20% `cluster_yarn`, иначе `fish_rocket`.
- Навыки: застревание в яме → джетпак; иначе по ОД иногда +50% урон / x2 залп / оба.

### SoundFX (`src/game/SoundFX.ts`)
- `sound` (синглтон), чистый Web Audio API без файлов; `AudioContext` создаётся лениво при первом звуке.
- `muted`, `toggleMute(): boolean`, `playShoot()`, `playExplosion(big)`, `playJetpack()`, `playClick()`, `playWin()`, `playLose()`.

### YandexSDK (`src/game/YandexSDK.ts`)
- Синглтон `yandexSDK`, безопасный fallback без `window.YaGames`.
- `init()`, `gameReady()`, `gameplayStart()` / `gameplayStop()`, `showInterstitial(onClose)` (при `playerProfile.isVip` сразу `onClose`), `showRewarded(onReward, onClose)`; mute на рекламе/сворачивании.
- Блок 13: `initPayments()` (`ysdk.getPayments({ signed: false })` + `getPurchases()` → восстановление VIP по `vip_pass`), `purchase(productId, onSuccess)` (локально без Яндекса — тестовая покупка с логом и сразу `onSuccess`), `getPurchases()`.
- `index.html`: `<script src="/sdk.js"></script>`, запрет `contextmenu`/`selectstart`; `vite.config.ts`: `base: './'`.

### PlayerProfile (`src/game/PlayerProfile.ts`, Блок 9)
- Синглтон `playerProfile`, автосохранение в `localStorage` под ключом `kotobum_profile_v1` (`load`/`save` с валидацией и fallback при недоступном хранилище).
- Поля: `gold` (старт 100), `wins`, `upgrades: { damage, hp, ap, luck }` (0..5; `luck` — «Удача», +6% крита за ур., по умолчанию 0, валидация `clampLevel`), `catSkin: 'ginger' | 'tuxedo' | 'calico' | 'cyber'`, `helmet: 'classic' | 'visor' | 'gold' | 'viking'`, `unlockedSkins`, `unlockedHelmets`.
- Методы: `addGold(n)`, `addWin()`, `getUpgradeCost(stat)` (60 + 40×ур., null на максе), `buyUpgrade(stat)`, `selectOrBuySkin(id)`, `selectOrBuyHelmet(id)` (возвращают `boolean`), `getPlayerStats()` → `{ maxHp: 100 + 15×hpLv, maxActionPoints: 100 + 10×apLv, damageMultiplier: 1 + 0.1×damageLv, critChance: 0.1 + 0.06×luckLv, catSkin, helmet }`; константы `CRIT_BASE_CHANCE = 0.1`, `CRIT_BONUS_PER_LV = 0.06`, `CRIT_MULTIPLIER = 1.5`.
- Экспорт: `SKIN_DEFS` (Рыжий 0, Чёрно-белый 120, Трёхцветный 220, Кибер-кот 350), `HELMET_DEFS` (Классика 0, Неон-визор 80, Золотой 180, Шлем-рога 280), `DRONE_DEFS` (Без дрона 0, Медик 150, Щит 220, Снайпер 280), `UPGRADE_DEFS`, `WIN_REWARD = 100`, `LOSE_REWARD = 30`, `MAX_UPGRADE_LEVEL = 5`, типы `CatSkinId`, `HelmetId`, `DroneId`, `UpgradeStat`, `PlayerStats`.
- Блок 12: поля `drone: DroneId` (`'none' | 'medic' | 'shield' | 'sniper'`, старт `'none'`), `unlockedDrones: DroneId[]`; метод `selectOrBuyDrone(id): boolean` (покупка/выбор, сохраняется в `kotobum_profile_v1`); в `getPlayerStats()` добавлено `drone`.
- Блок 13: `MAX_UPGRADE_LEVEL = 10`, цена `UPGRADE_BASE_COST * Math.round(1.45^lv)` (60, 60, 120, … ~1680 на 10 ур.); цены: скины 0/400/750/1200, шлемы 0/300/550/900, дроны 0/500/900/1500. Поля `bossLevel` (старт 1), `bossTickets` (0..3), `lastTicketTime`, `isVip`; методы `getBossTickets()` (авто +1 каждые 15 мин), `spendBossTicket()`, `addBossTicket()`, `grantVip()`, `advanceBossLevel()`. Константы `MAX_BOSS_TICKETS = 3`, `TICKET_REGEN_MS`, `VIP_GOLD_MULTIPLIER = 2`, `BOSS_BASE_HP = 240`, `BOSS_HP_PER_LEVEL = 55`, `BOSS_BASE_REWARD = 200`, `BOSS_REWARD_PER_LEVEL = 40`.

### MenuScene (`src/scenes/MenuScene.ts`, стартовая сцена)
- Космический фон: туманности, планета в кольцах, луна, мерцающие звёзды.
- Заголовок «КОТОБУМ!», подзаголовок «КОСМИЧЕСКИЙ БАБАХ».
- Блок 7: ряд из 4 карточек карт (`MAP_IDS`) над кнопкой «ИГРАТЬ», выбранная подсвечивается золотой рамкой; `scene.start('BattleScene', { mapId })`.
- Блок 9: яркая золотая кнопка «🪙 АНГАР» (250×88, x=955) рядом с «ИГРАТЬ» (280×92, x=350) → `scene.start('HangarScene')`.
- Блок 12: яркая кнопка «☠️ ПОХОД (БОСС)» (310×88, x=655) → `scene.start('BattleScene', { mapId, isBoss: true })`.
- Блок 13: на кнопке Босса показываются `Ур.N • 🎟 X/3` (у VIP `∞`); клик списывает билет (`spendBossTicket`), при 0 билетов — модалка «📺 +1 билет за рекламу» (`showRewarded` → `addBossTicket`).
- Кнопка «ИГРАТЬ», строка управления внизу, кнопка 🔊/🔇.

### BattleScene (`src/scenes/BattleScene.ts`)
- `init(data?: { mapId?: MapId; isBoss?: boolean })`; карта из `MAP_PRESETS`, спавн из `terrain.getSpawns()`; рестарт сохраняет `mapId` и `isBoss`.
- Состояния: `PLAYER_TURN → PROJECTILE_FLYING → BOT_TURN → PROJECTILE_FLYING → …`, `GAME_OVER`; ветер −5..+5, таймер 15 с, бот ждёт 1 с.
- Управление ПК: `A/D`, `←/→` — ход; `W/S`, `↑/↓` — угол (плавно при удержании); `Space` — набор силы (шкала 0→100 и отскок 100→0, отпускание — выстрел); `1..4` — навыки; `Q/E` — оружие по кругу; `R` — Ульта.
- Сенсор (Блок 11, стиль «Бумз!»/DDTank): свайп-прицел удалён. Нижняя панель во всю ширину (`PANEL_Y = 590`): слева компактная крестовина `← → ▲ ▼` (42 px) + круглый угломер-компас (радиус 42: крупный угол, зелёный сектор, деления −20°..85°, метка угла прошлого выстрела); по центру шкала силы 0–100 (x 280..940, y 626..660, деления каждые 10%, подписи 0/20/40/60/80/100, яркая риска силы прошлого выстрела `lastShotPower`); под шкалой полоска Энергии ходьбы (`moveEnergy`); справа круглая кнопка «ОГОНЬ» (центр 1120, 654, радиус 64; удержание — заряд, отпускание — выстрел). Панель «Бумз!» (навыки, `by = 536`) и панель «ОРУЖИЕ [Q/E]» — над нижней панелью; шкала Ярости и кнопка «🔥 УЛЬТА [R]» — слева под оружием (y 168..206).
- Оружие: `selectedWeapon`, `weaponCooldowns` по владельцам; после выстрела Гипер-рыбой ставится `cooldown + 1`, на старте хода владельца −1 (блокируются 2 хода); при кулдауне — откат на `fish_rocket`; `spawnChild` добавляет мини-клубки в `projectiles[]`.
- `projectiles[]` + `pendingShots[]`: веер (3 мини-снаряда −5°/0°/+5°, ×0.6), залп (второй через 0.25 с, разброс ±4°), +50% урон (×1.5 к урону и радиусу), джетпак; [1] комбинируется с любым режимом; [2]/[3]/[4] взаимоисключающие.
- Финал: `ПОБЕДА!` / `ПОРАЖЕНИЕ`, «Играть снова» (`scene.restart({ mapId })` + interstitial), «В меню».
- Блок 5: планеты на фоне, мерцание кристаллов (из `terrain.getCrystalGlows()`), 🔊/🔇, звуки, выразительные коты, «Рыбо-ракета» / «Огненный клубок», частицы и цифры урона.
- Блок 9: игрок создаётся с `getPlayerStats()` — `maxHp`, `maxActionPoints`, `damageMultiplier`, `skin`, `helmet`; урон выстрела = `(damageBoost ? 1.5 : 1) × owner.damageMultiplier` (радиус — только от навыка). В `enterGameOver`: `addGold(win ? 100 : 30)`, при победе `addWin()`, на плашке финала строка «Награда: +N 🪙 • Баланс: M 🪙» (y=336).
- Блок 12 (дроны): игроку передаётся `drone` из профиля; `shield` → `damageReduction = 0.2`; `medic` → в начале каждого 2-го хода игрока `heal(15)` + зелёная волна/подпись; `sniper` → после выстрела игрока `fireDroneLaser()` (луч в бота, 10 урона через 180 мс, подпись «🎯 ДРОН-СНАЙПЕР: ЛАЗЕР!»).
- Блок 12 (босс): при `isBoss` спавнится `АДМИРАЛ РЫБ` (260 HP, `boss: true`, масштаб ×1.45, золотая корона/броня); бот чаще берёт Гипер-рыбу/веер (`triple` в `BotAI` и `applyBotSkills`), Ульта доступна с 60 Ярости (+12 Ярости в начале его хода); за победу +250 🪙 сверху (`WIN_REWARD + 250`) и 2 бесплатные карты.
- Блок 12 (лут): при победе `createLootCards()` рисует 4 закрытые космо-карты (UI-слой, 140×170, y=322; награды 50/100/180/250, джекпот 🏆); бесплатно 1 карта (2 у босса), затем кнопка «📺 Открыть ещё карту» (`yandexSDK.showRewarded`), переворот с обновлением баланса и строки награды; кнопки финала при победе на y=556.
- Блок 13: HP Босса `240 + (bossLevel-1)*55`; награда за Босса `200 + (bossLevel-1)*40`, при победе `advanceBossLevel()`; обычная победа +100, поражение +30. VIP: награда и лут ×2 сразу, пометка «👑 VIP ×2», кнопка «📺 ×2 ЗОЛОТА» скрыта. Не-VIP: кнопка «📺 ×2 ЗОЛОТА» (1 раз за бой, `showRewarded`, добавляет ещё `baseReward`).

### Fighter (`src/game/Fighter.ts`, Блок 11)
- `critChance = 0.1`, `rage = 0` (0..100), `ultArmed = false`, `addRage(n)`; «дыхание» корпуса (`bodyGfx.scaleY` в `updatePhysics`), дымок джетпака при ходьбе (`spawnJetSmoke` в `move`), белая вспышка корпуса `flashGfx` в `takeDamage`, `playMuzzleFlash()`.
- Блок 12: опции `drone?: DroneId`, `boss?: boolean`; поля `droneId`, `damageReduction`, `isBoss`; процедурный дрон (`droneGfx` + пульсирующий `droneEyeGfx`, `drawDrone`, `animateDrone`, `setDrone`) парит рядом с котом; `heal(amount)`; `takeDamage` учитывает `damageReduction` (щит −20% + кольцо/подпись «🛡 −20%»); босс-облик `drawBossGear()` (корона + броня), `getHitCenter()` выше ×1.3.

### Projectile (`src/game/Projectile.ts`, Блок 11)
- Опции `ult`, `rageGain` (по умолч. 25); плотный огненный шлейф (белый→жёлтый→оранжевый→дым; `TRAIL_LIFE = 0.42`, 28 точек; палитры для ульты и плазмы); крит ×1.5 + золотая надпись «КРИТ -XX!»; ярость: +30 получившему урон, +25 попавшему по врагу; события `scene.events`: `crit-hit`, `heavy-impact`, `screen-flash`; золотое свечение ульта-снаряда; дочерние снаряды наследуют `ult`, `rageGain = 10`.

### Terrain (`src/game/Terrain.ts`, Блок 11)
- `destroyCircle()` перед вырезанием рисует подпалину (`source-atop`, радиальный градиент тёмно-коричневый → оранжевый → прозрачный на `radius + 5`) и 10 угольков по кромке.

### HangarScene (`src/scenes/HangarScene.ts`, Блок 9 + Блок 11)
- Космический фон со звёздами; топ-бар: «← В меню» (`scene.start('MenuScene')`), заголовок «АНГАР», пилюля баланса `🪙 N`.
- Слева панель превью: `Fighter(..., { skin, helmet, showHud: false })` в масштабе 4.1 с покачиванием (tween y), пульсирующим свечением, мерцающим пламенем джетпака (`flameGfx`) и подписью «Порода • Шлем»; `setAppearance()` + bounce-твин при смене.
- Справа блок «ПРОКАЧКА» (y 84, h 280, шаг строк 52): 4 строки (Урон, Броня (HP), Запас ОД, Удача) — уровень `N/5`, 5 пипсов, бонус (для Удачи — «Крит N%»), кнопка «Улучшить (цена 🪙)» / «МАКС» / при нехватке золота — тост «Не хватает золота 🪙».
- Блок «ВНЕШНОСТЬ» (y 372, h 320): 4 карточки пород и 4 карточки шлемов (177×78): «✓ Выбрано» (золотая рамка), «Куплено», цена `N 🪙` (тусклая, если не хватает); подпись о награде за бой (+100 / +30 🪙).
- Блок 12: блок «ДРОН-ПИТОМЕЦ» в левой панели (y 112): 3 компактные кнопки (124×68, y=168) «Медик» / «Щит» / «Снайпер» — «✓ Выбран», «Куплено» или цена; повторный клик снимает дрона; превью кота показывает выбранного дрона (`setDrone`, `animateDrone`).
- Блок 13: кнопка «💎 МАГАЗИН» в топ-баре (x=880) открывает модальное окно поверх Ангара: VIP-СТАТУС (`vip_pass`), 1 000 золота (`gold_1000`), 3 500 золота (`gold_3500`), «📺 +150 Золота БЕСПЛАТНО» (`showRewarded`); покупки через `yandexSDK.purchase()`, обновление баланса/VIP-статуса, тост о начислении. Прокачка показывает 10 пипсов (шаг 14 px).
- После покупки/выбора — `refreshAll()` (золото, прокачка, карточки, подпись), звук клика, вспышка «Новый кот в отряде!» / «Новый шлем получен!».

## Готово
- Блок 1: Vite + TS + Phaser 3, масштабирование, космический фон, разрушаемый остров.
- Блок 2: коты-космонавты, HP/имя, гравитация, ходьба по склонам, падение в космос, HUD.
- Блок 3: баллистика, ветер, урон по площади, взрывы, пошаговый цикл, таймер, ПК + мобильное управление, бот, экран финала.
- Блок 4: ОД 100/ход, панель «Бумз!» (4 навыка, клавиши 1–4, возврат ОД), залп/веер/джетпак/буст, `BotAI.ts` с симуляцией траекторий.
- Блок 5: `SoundFX.ts` + mute, визуал бойцов/снарядов/взрывов, планеты, мерцание кристаллов, `MenuScene.ts`.
- Блок 6: Yandex Games SDK (`YandexSDK.ts`), interstitial при «Играть снова», rewarded «📺 +50 ОД» (1 раз за бой, до 150 ОД, пауза таймера), mute на рекламе/сворачивании; `sdk.js`, `base: './'`; архив `kotobum-yandex.zip`.
- Блок 7: 4 карты-острова (`asteroid`, `twin_peaks`, `bridge`, `floating_rocks`) со своими темами, кристаллами и точками спавна; выбор карты в `MenuScene` (4 карточки) с передачей `mapId` в `BattleScene`; свайп-прицел с дугой прогноза, углом/силой и отменой < 20 px; увеличенные нижние кнопки.
- Блок 8: `Weapons.ts` (4 оружия: Рыбо-ракета, Плазма-бур, Кластер-клубок, Гипер-рыба с кулдауном 2 хода); интеграция в `Projectile`/`BattleScene` (панель оружия, Q/E, мини-клубки, бур-туннель); усиленные эффекты разрушений (ударные кольца, белая вспышка, каменные осколки цветов карты, больше частиц, мощная тряска); выбор оружия в `BotAI`.
- Блок 9: `PlayerProfile.ts` (золото, победы, прокачка 0..5, 4 породы и 4 шлема, автосохранение `kotobum_profile_v1`, `getPlayerStats`); `HangarScene.ts` (живое превью кота, блоки «ПРОКАЧКА» и «ВНЕШНОСТЬ», покупки за золото); кнопка «🪙 АНГАР» в `MenuScene`; в бою — скин/шлем/HP/ОД/множитель урона из профиля; награда в финале: победа +100 🪙, поражение +30 🪙, показ на плашке финала; `Fighter` — палитры пород, 4 шлема, `FighterOptions`, `setAppearance`.
- Блок 11 «Сочность и Драйв»: `BattleScene` — отдельная `uiCam` (HUD/финал/вспышки не трясутся, автоподписка через `ADDED_TO_SCENE`), камера мира следит за снарядом с зумом 1.08 и возвращается к активному бойцу, хитстоп 45 мс при крите/мощном взрыве, живой космос (слоистые туманности, планета с кольцами на (350, 290), 3 парящих камня, кометы); шкала Ярости + кнопка «🔥 УЛЬТА [R]» (клавиша `R`, затемнение 0.3 с, урон ×1.8, радиус ×1.35, бот активирует при 100%); криты игрока от «Удачи»; управление в стиле «Бумз!» (крестовина, угломер-компас, шкала силы с отскоком 0→100→0, риска и метка угла прошлого выстрела, полоска энергии ходьбы, кнопка ОГОНЬ; свайп удалён).
- Блок 12 «Наполнение как в Бумз!»: дроны-питомцы (Медик/Щит/Снайпер) с покупкой в ангаре, парящим процедурным дроном в бою и эффектами (+15 HP каждые 2 хода / −20% урона / лазер 10 урона после выстрела); режим «☠️ ПОХОД (БОСС)» с боссом «АДМИРАЛ РЫБ» (260 HP, ×1.45, корона/броня, веер/ульта чаще, +250 🪙 и 2 карты); 4 космо-карты лута после победы (50/100/180/250 🪙, 1 бесплатная / 2 у босса, далее rewarded «📺 Открыть ещё карту»).
- Блок 13 «Долгая прогрессия и монетизация»: прокачка до 10 ур. с ценой `60 * round(1.45^lv)`, поднятые цены скинов/шлемов/дронов; `bossLevel`, билеты на Босса (3, +1/15 мин), VIP-статус (без interstitial, ×2 золота, безлимит билетов); платежи Яндекс SDK (`getPayments`, `purchase`, `getPurchases` с восстановлением VIP, тестовый режим локально); магазин в Ангаре (VIP, 1000/3500 золота, +150 за рекламу); кнопка Босса с уровнем и билетами + предложение билета за рекламу; HP/награда Босса по уровню; кнопка «📺 ×2 ЗОЛОТА» на финале (1 раз за бой) и VIP ×2 с пометкой.
- Блок 14 «Адаптив под поворот и GitHub Pages»: `index.html` — viewport с `viewport-fit=cover`, оверлей `#rotate-overlay` (иконка + «Поверните телефон горизонтально…», «📱 На весь экран» с `requestFullscreen()` и `screen.orientation.lock('landscape')` в try/catch, «Играть вертикально» через `sessionStorage`); `style.css` — фиксированный контейнер без прокрутки, показ оверлея `@media (orientation: portrait) and (max-width: 900px)`; `main.ts` — `resize`/`orientationchange`/`visualViewport`/`fullscreenchange` → `game.scale.refresh()`; `.gitignore`, `.github/workflows/deploy.yml` (npm ci + build + deploy `dist/` на Pages при пуше в `main`).
- Блок 15 «Авто-разворот на весь экран и кнопка ⛶»: `src/game/Fullscreen.ts` — `isFullscreen()`, `enterFullscreen()`, `exitFullscreen()`, `toggleFullscreen()` (ручной выход запоминается, чтобы авто-режим не навязывал fullscreen), `initAutoFullscreenOnRotate()` (на `orientationchange`/`resize` при `innerWidth > innerHeight` входит в fullscreen; если браузер требует жест — одноразовый `pointerdown`/`touchend` с capture); `createFullscreenButton(scene, depth)` + `getFullscreenButtonPos`/`getSoundButtonPos` (правый верхний угол: safeMargin 24, кнопка 44×44, звук слева от неё). Кнопка «⛶» с подсветкой по `fullscreenchange` добавлена в `MenuScene`, `HangarScene` (там же добавлен звук, магазин и золото сдвинуты левее) и `BattleScene` (через `this.ui()`); `initAutoFullscreenOnRotate()` вызван в `main.ts`.
- Сборка `npm run build` проходит (exit 0); `dist/` ≈ 1.31 МБ JS (только предупреждение о размере чанка Phaser).
