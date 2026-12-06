-- Статистика открытий мини-приложения.
--
-- Кто заходил — видно поимённо: владелец попросил именно так. Истории
-- просмотров всё равно нет — только «этот человек заходил тогда-то с такой
-- группой». Кто НЕ заходил, отсюда не узнать: про человека, ни разу не
-- открывшего приложение, здесь нет вообще ничего.

-- Сколько раз открывали расписание в этот день, по группам.
CREATE TABLE IF NOT EXISTS opens (
  day    TEXT NOT NULL,          -- 2026-09-07
  grp    TEXT NOT NULL,
  course INTEGER,
  level  TEXT,
  count  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, grp)
);

-- Кто заходил: и чтобы отличить 200 открытий одним человеком от 200 людей,
-- и чтобы видеть поимённо.
-- Журнал заходов: когда человек открывал расписание. Нужен владельцу, чтобы
-- видеть, пользуется ли конкретный человек сервисом (/visits). Хранится
-- 30 дней, старше — стирается при следующем заходе. Описан в политике.
CREATE TABLE IF NOT EXISTS visits (
  tg_id INTEGER NOT NULL,
  at    TEXT NOT NULL,
  grp   TEXT
);
CREATE INDEX IF NOT EXISTS visits_person ON visits (tg_id, at);

CREATE TABLE IF NOT EXISTS people (
  uid      TEXT PRIMARY KEY,     -- хэш id, ключ остался прежним
  first    TEXT NOT NULL,
  last     TEXT NOT NULL,
  grp      TEXT,
  tg_id    INTEGER,
  name     TEXT,
  username TEXT
);

-- Кому можно написать. Telegram список пользователей бота не отдаёт, так
-- что кроме этой записи взять его неоткуда. Раньше лежало в KV, но там
-- всего 1000 записей в сутки — в день массовой раздачи ссылки лишние
-- молча не попали бы в список.
CREATE TABLE IF NOT EXISTS users (
  id       INTEGER PRIMARY KEY,   -- chat_id
  name     TEXT,
  username TEXT,
  first    TEXT,
  last     TEXT
);

-- Рассылка. Отправляем не сразу: воркеру нельзя делать больше полусотни
-- обращений наружу за один запрос, а получателей сотни. Поэтому письма
-- складываются в очередь, а разбирает её задача по расписанию.
CREATE TABLE IF NOT EXISTS broadcasts (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  text    TEXT NOT NULL,
  created TEXT NOT NULL,
  status  TEXT NOT NULL DEFAULT 'draft',  -- draft | sending | done | cancelled
  sent    INTEGER NOT NULL DEFAULT 0,
  failed  INTEGER NOT NULL DEFAULT 0,
  -- 1 — под сообщением кнопка «Открыть расписание». В уже созданную базу
  -- столбец добавляет migrations/0002_broadcast_button.sql.
  button  INTEGER NOT NULL DEFAULT 0,
  -- Кому: пусто — всем, иначе id факультета (msu-fgp). В готовую базу
  -- столбец добавляет server/index.mjs.
  audience TEXT NOT NULL DEFAULT '',
  -- Вложение: video | animation | photo | document и file_id из Telegram.
  -- Пусто — рассылка одним текстом.
  media_kind TEXT NOT NULL DEFAULT '',
  media_id   TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS outbox (
  broadcast INTEGER NOT NULL,
  chat_id   INTEGER NOT NULL,
  state     TEXT NOT NULL DEFAULT 'pending',  -- pending | sent | failed
  PRIMARY KEY (broadcast, chat_id)
);

-- Объявления об изменениях: владелец пишет /notice, приложение показывает
-- плашку у группы. grp = '*' — для всех. Сами исчезают после expires.
CREATE TABLE IF NOT EXISTS notices (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  grp     TEXT NOT NULL,  -- группа, «курс:…», «*» или «user:<id>» — одному человеку
  text    TEXT NOT NULL,
  created TEXT NOT NULL,
  expires TEXT NOT NULL,
  -- yellow | red | green | blue | gray. В созданную базу —
  -- migrations/0005_notice_color.sql.
  color   TEXT NOT NULL DEFAULT 'yellow'
);

CREATE INDEX IF NOT EXISTS notices_grp ON notices (grp, expires);

-- Язык Telegram при открытии: только сумма за день, без людей. Нужна,
-- чтобы понять, стоит ли переводить приложение (иностранцы, китайцы).
CREATE TABLE IF NOT EXISTS langs (
  day   TEXT NOT NULL,
  lang  TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, lang)
);

-- Старосты: назначает владелец командой /starosta. Только они вносят
-- домашку своей группы. У группы может быть несколько старост.
CREATE TABLE IF NOT EXISTS starostas (
  grp      TEXT NOT NULL,
  tg_id    INTEGER NOT NULL,
  name     TEXT,
  username TEXT,
  created  TEXT NOT NULL,
  PRIMARY KEY (grp, tg_id)
);

CREATE INDEX IF NOT EXISTS starostas_user ON starostas (tg_id);

-- Домашка: одна запись на предмет, подгруппу и дату пары. subgroup 0 —
-- всей группе. Пустой текст из приложения удаляет запись.
CREATE TABLE IF NOT EXISTS homework (
  grp      TEXT NOT NULL,
  subject  TEXT NOT NULL,
  subgroup INTEGER NOT NULL DEFAULT 0,
  day      TEXT NOT NULL,
  text     TEXT NOT NULL,
  author   INTEGER NOT NULL,
  updated  TEXT NOT NULL,
  PRIMARY KEY (grp, subject, subgroup, day)
);

CREATE INDEX IF NOT EXISTS homework_grp ON homework (grp, day);

-- Комментарии к паре в конкретный день. Пишет и читает своя группа, с
-- именем из Telegram. hidden: 0 — виден, 1 — скрыт жалобами до решения
-- владельца, 2 — удалён.
CREATE TABLE IF NOT EXISTS comments (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  grp     TEXT NOT NULL,
  day     TEXT NOT NULL,
  subject TEXT NOT NULL,
  tg_id   INTEGER NOT NULL,
  name    TEXT NOT NULL,
  -- @username автора — для /comments. В уже созданную таблицу добавляет
  -- migrations/0004_comment_username.sql.
  username TEXT,
  text    TEXT NOT NULL,
  created TEXT NOT NULL,
  hidden  INTEGER NOT NULL DEFAULT 0,
  reports INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS comments_lesson ON comments (grp, day, subject, hidden);
CREATE INDEX IF NOT EXISTS comments_author ON comments (tg_id, created);
CREATE INDEX IF NOT EXISTS comments_group_day ON comments (grp, created);

-- Счётчики «💬 N» под парами: отдельной таблицей, чтобы открытие
-- расписания не пересчитывало комментарии, а читало по строке на пару.
CREATE TABLE IF NOT EXISTS comment_counts (
  grp     TEXT NOT NULL,
  day     TEXT NOT NULL,
  subject TEXT NOT NULL,
  count   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (grp, day, subject)
);

-- Запрет писать комментарии (/ban). until пустой — навсегда. Читать
-- забаненный может, писать и жаловаться — нет.
CREATE TABLE IF NOT EXISTS comment_bans (
  tg_id    INTEGER PRIMARY KEY,
  name     TEXT,
  username TEXT,
  reason   TEXT NOT NULL DEFAULT '',
  created  TEXT NOT NULL,
  until    TEXT
);

-- Запрет открывать расписание (/block). until пустой — навсегда.
CREATE TABLE IF NOT EXISTS app_bans (
  tg_id    INTEGER PRIMARY KEY,
  name     TEXT,
  username TEXT,
  reason   TEXT NOT NULL DEFAULT '',
  created  TEXT NOT NULL,
  until    TEXT
);

-- Запрет открывать расписание для группы, курса или всех (/block 311гэу).
CREATE TABLE IF NOT EXISTS app_group_bans (
  grp     TEXT PRIMARY KEY,
  reason  TEXT NOT NULL DEFAULT '',
  created TEXT NOT NULL,
  until   TEXT
);

-- Чаты, за которыми следит бот: там куратор выкладывает PDF расписания.
-- Бот в эти чаты ничего не пишет, только забирает файл.
CREATE TABLE IF NOT EXISTS watched_chats (
  chat_id INTEGER PRIMARY KEY,
  title   TEXT NOT NULL DEFAULT '',
  added   TEXT NOT NULL
);

-- Присланные файлы ждут подтверждения владельца: file_id длиннее, чем
-- влезает в кнопку, поэтому в кнопке только номер этой записи.
CREATE TABLE IF NOT EXISTS pending_pdfs (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id TEXT NOT NULL,
  name    TEXT NOT NULL DEFAULT '',
  sender  TEXT NOT NULL DEFAULT '',
  created TEXT NOT NULL
);

-- Очереди: доклады, сдачи, отработки — всё, где важен порядок. Заводит
-- староста группы или владелец, записываются сами студенты.
CREATE TABLE IF NOT EXISTS queues (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  grp     TEXT NOT NULL,
  title   TEXT NOT NULL,
  -- Пара, к которой очередь: в созданную базу — migrations/0011_queue_subject.sql.
  subject TEXT NOT NULL DEFAULT '',
  day     TEXT NOT NULL DEFAULT '',   -- ISO-дата или пусто
  slots   INTEGER NOT NULL DEFAULT 0, -- 0 — без ограничения
  author  INTEGER NOT NULL,
  created TEXT NOT NULL,
  closed  INTEGER NOT NULL DEFAULT 0,
  -- Номер семинара по счёту и мягкое удаление: migrations/0013_queue_number.sql.
  number  INTEGER NOT NULL DEFAULT 0,
  deleted INTEGER NOT NULL DEFAULT 0,
  -- Убрана с глаз владельца: migrations/0014_queue_hidden.sql.
  hidden  INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS queues_grp ON queues (grp, closed);

-- Место в очереди. Номер не храним: он считается по времени записи, иначе
-- после выхода одного человека пришлось бы перенумеровывать всех.
CREATE TABLE IF NOT EXISTS queue_spots (
  queue    INTEGER NOT NULL,
  tg_id    INTEGER NOT NULL,
  name     TEXT NOT NULL DEFAULT '',
  username TEXT,
  note     TEXT NOT NULL DEFAULT '',
  -- Занятый номер: 0 — «любой свободный». В созданную базу —
  -- migrations/0012_queue_position.sql.
  position INTEGER NOT NULL DEFAULT 0,
  created  TEXT NOT NULL,
  PRIMARY KEY (queue, tg_id)
);

CREATE INDEX IF NOT EXISTS queue_spots_queue ON queue_spots (queue, created);

-- Особые темы оформления: выдаёт владелец командой /theme.
-- target — «user:<id>», группа, «курс:…» или «*».
CREATE TABLE IF NOT EXISTS themes (
  target  TEXT PRIMARY KEY,
  theme   TEXT NOT NULL,
  created TEXT NOT NULL,
  until   TEXT NOT NULL DEFAULT ''   -- пусто — бессрочно
);

-- Важные пары: владелец помечает преподавателя (по фамилии) или предмет,
-- и их пары у всех студентов выделяются красным.
CREATE TABLE IF NOT EXISTS important (
  value   TEXT PRIMARY KEY COLLATE NOCASE,
  kind    TEXT NOT NULL DEFAULT 'teacher',  -- teacher | subject
  created TEXT NOT NULL
);

-- Кто на что пожаловался: один голос на человека.
CREATE TABLE IF NOT EXISTS comment_reports (
  comment INTEGER NOT NULL,
  tg_id   INTEGER NOT NULL,
  PRIMARY KEY (comment, tg_id)
);

-- Отменённые пары: /cancel. grp — как в notices. day — ISO-дата,
-- slots — номера пар через запятую, пусто — весь день.
CREATE TABLE IF NOT EXISTS cancels (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  grp     TEXT NOT NULL,
  day     TEXT NOT NULL,
  slots   TEXT NOT NULL DEFAULT '',
  reason  TEXT NOT NULL DEFAULT '',
  created TEXT NOT NULL,
  removed INTEGER NOT NULL DEFAULT 0,
  -- Точная отмена по преподавателю: один предмет и подгруппа (0 — все).
  -- В уже созданную базу — migrations/0003_cancel_precise.sql.
  subject  TEXT NOT NULL DEFAULT '',
  subgroup INTEGER NOT NULL DEFAULT 0,
  teacher  TEXT NOT NULL DEFAULT ''
);

-- Замены на дату (/change): другой преподаватель, время или аудитория.
CREATE TABLE IF NOT EXISTS changes (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  grp          TEXT NOT NULL,
  day          TEXT NOT NULL,
  slots        TEXT NOT NULL,
  from_teacher TEXT NOT NULL DEFAULT '',
  teacher      TEXT NOT NULL DEFAULT '',
  room         TEXT NOT NULL DEFAULT '',
  start        TEXT NOT NULL DEFAULT '',
  reason       TEXT NOT NULL DEFAULT '',
  created      TEXT NOT NULL,
  removed      INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS changes_grp ON changes (grp, day);

CREATE INDEX IF NOT EXISTS cancels_grp ON cancels (grp, day);
CREATE INDEX IF NOT EXISTS outbox_pending ON outbox (broadcast, state);
CREATE INDEX IF NOT EXISTS people_last ON people (last);
CREATE INDEX IF NOT EXISTS opens_day ON opens (day);

-- Кликер посвящения: кто сколько раз нажал на праздничную плашку.
-- Имя и группа — для таблицы лидеров. username — только владельцу, чтобы
-- выдать приз. active — сколько секунд человек кликал: по нему видно
-- автокликер (живой палец не жмёт по 20 раз в секунду часами).
CREATE TABLE IF NOT EXISTS clicker (
  event    TEXT NOT NULL,
  user_id  INTEGER NOT NULL,
  name     TEXT NOT NULL DEFAULT '',
  username TEXT NOT NULL DEFAULT '',
  grp      TEXT NOT NULL DEFAULT '',
  taps     INTEGER NOT NULL DEFAULT 0,
  active   INTEGER NOT NULL DEFAULT 0,
  updated  INTEGER NOT NULL DEFAULT 0,
  banned   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (event, user_id)
);

-- Приветствие на заставке приложения: владелец задаёт свою надпись
-- человеку, группе, курсу или всем командой /hello.
-- target — «user:<id>», группа, «курс:…» или «*».
CREATE TABLE IF NOT EXISTS greetings (
  target  TEXT PRIMARY KEY,
  text    TEXT NOT NULL,
  created TEXT NOT NULL,
  until   TEXT NOT NULL DEFAULT ''   -- пусто — бессрочно
);

-- Слово недели: одно слово на весь факультет, первый угадавший забирает
-- корону себе и своей группе. Сами слова лежат только здесь, в базе:
-- репозиторий открытый, в коде их прочёл бы любой.
CREATE TABLE IF NOT EXISTS word_list (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  word TEXT NOT NULL,
  hint TEXT NOT NULL DEFAULT '',
  week TEXT                       -- понедельник недели, на которую слово выпало
);

CREATE TABLE IF NOT EXISTS word_guesses (
  week    TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  n       INTEGER NOT NULL,
  guess   TEXT NOT NULL,
  marks   TEXT NOT NULL,          -- по букве: g — на месте, y — есть в слове, x — нет
  day     TEXT NOT NULL,
  PRIMARY KEY (week, user_id, n)
);

CREATE TABLE IF NOT EXISTS word_wins (
  week    TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  name    TEXT NOT NULL DEFAULT '',
  grp     TEXT NOT NULL DEFAULT '',
  created TEXT NOT NULL
);

-- Напоминания: утреннее в 7:30 и за 15 минут до пары.
--
-- Личные настройки человека (языковая подгруппа, военная кафедра, МФК)
-- живут в приложении, поэтому оно само присылает свой план на две недели:
-- иначе бот напоминал бы о парах, на которые человек не ходит.
CREATE TABLE IF NOT EXISTS reminders (
  tg_id   INTEGER PRIMARY KEY,
  grp     TEXT NOT NULL DEFAULT '',
  morning INTEGER NOT NULL DEFAULT 1,  -- 1 — присылать утренний список
  before  INTEGER NOT NULL DEFAULT 15, -- за сколько минут до пары; 0 — не надо
  updated TEXT NOT NULL,
  shift   INTEGER NOT NULL DEFAULT 0,  -- на сколько часов вуз впереди Москвы
  wake    INTEGER NOT NULL DEFAULT 0   -- «будильник»: за сколько минут до первой пары; 0 — не надо
);

CREATE TABLE IF NOT EXISTS reminder_plan (
  tg_id   INTEGER NOT NULL,
  day     TEXT NOT NULL,   -- 2026-09-23
  start   TEXT NOT NULL,   -- 09:00
  end     TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL,
  room    TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tg_id, day, start, subject)
);

CREATE INDEX IF NOT EXISTS reminder_plan_day ON reminder_plan (day, start);

-- Что уже отправлено: cron просыпается каждую минуту, и без этой записи
-- одно и то же напоминание ушло бы несколько раз.
CREATE TABLE IF NOT EXISTS reminder_sent (
  tg_id INTEGER NOT NULL,
  key   TEXT NOT NULL,     -- 2026-09-23|morning или 2026-09-23|09:00
  PRIMARY KEY (tg_id, key)
);

-- Расписание, которым поделились: настройки под коротким кодом. Ссылка с
-- кодом открывает бота, тот — приложение, и настройки встают профилем.
CREATE TABLE IF NOT EXISTS shares (
  code    TEXT PRIMARY KEY,
  owner   INTEGER NOT NULL,
  name    TEXT NOT NULL DEFAULT '',
  prefs   TEXT NOT NULL,
  created TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS shares_owner ON shares (owner, created);

-- Откуда человек пришёл: метка из рекламной ссылки t.me/бот?start=ad_метка.
-- Запоминается только первая — по ней видно, какое размещение сработало.
CREATE TABLE IF NOT EXISTS sources (
  tg_id   INTEGER PRIMARY KEY,
  label   TEXT NOT NULL,
  created TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS sources_label ON sources (label);

-- Заявки в старосты: человек просит сам, владелец подтверждает кнопкой.
CREATE TABLE IF NOT EXISTS starosta_requests (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  tg_id    INTEGER NOT NULL,
  grp      TEXT NOT NULL,
  name     TEXT,
  username TEXT,
  status   TEXT NOT NULL DEFAULT 'new',  -- new | ok | no
  created  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS starosta_requests_user ON starosta_requests (tg_id, grp, status);

-- Уведомления об изменениях: очередь сообщений и отметки, до какого номера
-- отмены, замены и объявления уже разобраны. sent: 0 — ждёт, 1 — ушло, 2 — не дошло.
CREATE TABLE IF NOT EXISTS alerts (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id INTEGER NOT NULL,
  text    TEXT NOT NULL,
  created TEXT NOT NULL,
  sent    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS alerts_pending ON alerts (sent, id);

CREATE TABLE IF NOT EXISTS alert_marks (
  kind TEXT PRIMARY KEY,
  last INTEGER NOT NULL
);

-- Слепок пар группы на день — чтобы заметить, что расписание на сайте вуза
-- поменялось. В слепке только отпечаток, без самих пар.
CREATE TABLE IF NOT EXISTS plan_hash (
  grp  TEXT NOT NULL,
  day  TEXT NOT NULL,
  hash TEXT NOT NULL,
  PRIMARY KEY (grp, day)
);

-- Дедлайны группы: что и к какому сроку сдать. Вносят староста и владелец.
CREATE TABLE IF NOT EXISTS deadlines (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  grp     TEXT NOT NULL,
  title   TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  due     TEXT NOT NULL,            -- 2026-11-03 или 2026-11-03T18:00
  author  INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL,
  every   TEXT NOT NULL DEFAULT ''  -- 'week' — повторяется каждую неделю
);
CREATE INDEX IF NOT EXISTS deadlines_grp ON deadlines (grp, due);

-- Опросы старосты в группе и голоса.
CREATE TABLE IF NOT EXISTS polls (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  grp      TEXT NOT NULL,
  question TEXT NOT NULL,
  options  TEXT NOT NULL,           -- JSON-массив строк
  author   INTEGER NOT NULL DEFAULT 0,
  created  TEXT NOT NULL,
  closed   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS polls_grp ON polls (grp, closed);

CREATE TABLE IF NOT EXISTS poll_votes (
  poll_id INTEGER NOT NULL,
  tg_id   INTEGER NOT NULL,
  choice  INTEGER NOT NULL,
  voted   TEXT NOT NULL,
  PRIMARY KEY (poll_id, tg_id)
);

-- ===== Подслушка: общий форум студентов всех вузов =====
-- Автора всегда знаем (tg_id), даже если пост показан как анонимный: без
-- этого нельзя ни банить, ни отвечать на жалобы. Наружу tg_id не отдаём.
CREATE TABLE IF NOT EXISTS forum_posts (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  tg_id    INTEGER NOT NULL,
  name     TEXT NOT NULL,
  username TEXT,
  anon     INTEGER NOT NULL DEFAULT 1,
  text     TEXT NOT NULL,
  created  TEXT NOT NULL,
  -- 0 — виден, 1 — скрыт жалобами, 2 — удалён, 3 — ждёт проверки владельца
  hidden   INTEGER NOT NULL DEFAULT 0,
  reports  INTEGER NOT NULL DEFAULT 0,
  -- «Задание дня»: день задания (ответ на него) и лучший ответ дня.
  challenge TEXT,
  best     INTEGER NOT NULL DEFAULT 0,
  likes    INTEGER NOT NULL DEFAULT 0,
  replies  INTEGER NOT NULL DEFAULT 0,
  -- Почему отправлен на проверку: «новичок», «стоп-слово: …» и т. п.
  -- Закреплён владельцем: когда (мс), 0 — не закреплён.
  -- Когда автор последний раз правил текст.
  edited   TEXT,
  pinned   INTEGER NOT NULL DEFAULT 0,
  held_for  TEXT NOT NULL DEFAULT '',
  -- Необязательная подпись автора («МГУ · ФГП»); чисто для красоты.
  tag       TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS forum_posts_feed ON forum_posts (hidden, id);
CREATE INDEX IF NOT EXISTS forum_posts_author ON forum_posts (tg_id, created);

CREATE TABLE IF NOT EXISTS forum_replies (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  edited   TEXT,
  post     INTEGER NOT NULL,
  tg_id    INTEGER NOT NULL,
  name     TEXT NOT NULL,
  username TEXT,
  anon     INTEGER NOT NULL DEFAULT 1,
  text     TEXT NOT NULL,
  created  TEXT NOT NULL,
  hidden   INTEGER NOT NULL DEFAULT 0,
  reports  INTEGER NOT NULL DEFAULT 0,
  held_for TEXT NOT NULL DEFAULT '',
  -- Ответ на чей-то ответ (id ответа) или 0 — на сам пост.
  parent   INTEGER NOT NULL DEFAULT 0,
  likes    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS forum_replies_post ON forum_replies (post, hidden, id);
CREATE INDEX IF NOT EXISTS forum_replies_author ON forum_replies (tg_id, created);

CREATE TABLE IF NOT EXISTS forum_likes (
  post  INTEGER NOT NULL,
  tg_id INTEGER NOT NULL,
  v     INTEGER NOT NULL DEFAULT 1,  -- +1 «за», -1 «против»
  PRIMARY KEY (post, tg_id)
);

CREATE TABLE IF NOT EXISTS forum_reply_likes (
  reply INTEGER NOT NULL,
  tg_id INTEGER NOT NULL,
  v     INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (reply, tg_id)
);

-- Жалоба на пост (kind = 'p') или ответ (kind = 'r'); один человек — одна.
CREATE TABLE IF NOT EXISTS forum_reports (
  kind  TEXT NOT NULL,
  item  INTEGER NOT NULL,
  tg_id INTEGER NOT NULL,
  -- Причина, которую выбрал пожаловавшийся: spam, abuse, private, danger, other.
  reason TEXT NOT NULL DEFAULT '',
  -- Кто пожаловался: владелец должен это знать.
  name TEXT NOT NULL DEFAULT '',
  username TEXT,
  PRIMARY KEY (kind, item, tg_id)
);

-- Настройки форума: forum_on, forum_newbie_hold, forum_slow.
CREATE TABLE IF NOT EXISTS forum_settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Первый запуск зимней темы. Выключение владельцем сохраняется при повторном запуске схемы.
INSERT INTO forum_settings (key, value) VALUES ('winter:2026', '1') ON CONFLICT(key) DO NOTHING;

-- Кому уже одобрили хотя бы один пост: их следующие посты проверки не ждут.
CREATE TABLE IF NOT EXISTS forum_trusted (
  tg_id   INTEGER PRIMARY KEY,
  created TEXT NOT NULL
);

-- Присылать ли в бота «вам ответили»: по умолчанию да, выключается в форуме.
CREATE TABLE IF NOT EXISTS forum_prefs (
  tg_id  INTEGER PRIMARY KEY,
  notify INTEGER NOT NULL DEFAULT 1
);

-- Кто допущен к Подслушке, пока она закрыта для всех: тестировщики и модераторы.
CREATE TABLE IF NOT EXISTS forum_roles (
  tg_id    INTEGER PRIMARY KEY,
  name     TEXT,
  username TEXT,
  role     TEXT NOT NULL,      -- tester | moderator
  created  TEXT NOT NULL
);

-- «Сессия 2048»: партии (зерно и запись ходов — сервер сам считает счёт).
CREATE TABLE IF NOT EXISTS game_runs (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  event    TEXT NOT NULL,
  tg_id    INTEGER NOT NULL,
  seed     INTEGER NOT NULL,
  tenant   TEXT NOT NULL DEFAULT '',
  fac      TEXT NOT NULL DEFAULT '',
  started  TEXT NOT NULL,
  updated  TEXT,
  moves    TEXT NOT NULL DEFAULT '',
  score    INTEGER NOT NULL DEFAULT 0,
  max_tile INTEGER NOT NULL DEFAULT 2,
  over     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS game_runs_user ON game_runs (event, tg_id);

-- Лучший результат игрока за турнир (по нему таблицы игроков и факультетов).
CREATE TABLE IF NOT EXISTS game_best (
  event    TEXT NOT NULL,
  tg_id    INTEGER NOT NULL,
  name     TEXT NOT NULL,
  tenant   TEXT NOT NULL DEFAULT '',
  fac      TEXT NOT NULL DEFAULT '',
  best     INTEGER NOT NULL DEFAULT 0,
  max_tile INTEGER NOT NULL DEFAULT 2,
  games    INTEGER NOT NULL DEFAULT 0,
  updated  TEXT,
  PRIMARY KEY (event, tg_id)
);
CREATE INDEX IF NOT EXISTS game_best_rank ON game_best (event, best DESC);
CREATE TABLE IF NOT EXISTS ref_codes (
  tg_id    INTEGER PRIMARY KEY,
  code     TEXT NOT NULL UNIQUE,
  name     TEXT,
  username TEXT,
  created  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ref_hits (
  invitee   INTEGER PRIMARY KEY,
  referrer  INTEGER NOT NULL,
  at        TEXT NOT NULL,
  active    INTEGER NOT NULL DEFAULT 0,
  active_at TEXT
);
CREATE INDEX IF NOT EXISTS ref_hits_referrer ON ref_hits (referrer, active, active_at);

-- Условия пропусков на всю группу (задаёт староста).
CREATE TABLE IF NOT EXISTS abs_group (
  grp     TEXT NOT NULL,
  subject TEXT NOT NULL,
  data    TEXT NOT NULL,
  updated TEXT NOT NULL,
  PRIMARY KEY (grp, subject)
);

-- Настройки приложения (тема, группа, язык) — чтобы на телефоне и компьютере было одинаково.
-- Только оформление и выбор группы: пропуски и заметки сюда не попадают.
CREATE TABLE IF NOT EXISTS user_prefs (
  tg_id   INTEGER PRIMARY KEY,
  data    TEXT NOT NULL,
  updated INTEGER NOT NULL
);

-- Подслушка: карма, выданная владельцем вручную (/karma @ник 25).
CREATE TABLE IF NOT EXISTS forum_karma_bonus (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  tg_id  INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS forum_attendance (
  post INTEGER NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
  tg_id INTEGER NOT NULL,
  choice INTEGER NOT NULL CHECK (choice IN (-1, 1)),
  PRIMARY KEY (post, tg_id)
);
