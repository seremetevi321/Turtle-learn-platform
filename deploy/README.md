# Запуск TurtleLearn на сервере

Один сервер, пять контейнеров:

| Контейнер  | Что делает |
|------------|------------|
| `postgres` | база данных, наружу не открыта |
| `backend`  | API, чат и доска; при каждом запуске сам применяет новые миграции |
| `frontend` | сайт |
| `caddy`    | HTTPS: сам получает и продлевает сертификаты |
| `backup`   | раз в сутки — дамп базы (хранится 14 дней) и копия новых файлов |

## 1. Что понадобится

- **Сервер** с Ubuntu 22.04 или 24.04: от 2 ГБ памяти, 2 ядер и 40 ГБ диска
  (видео-разборы занимают место — берите с запасом). Данные учеников — граждан
  России по 152-ФЗ нужно хранить на серверах в России: подойдут Timeweb Cloud,
  Selectel, Yandex Cloud, REG.RU.
- **Домен.** Нужны два адреса: сайт (`turtlelearn.ru`) и API
  (`api.turtlelearn.ru`). В настройках DNS у регистратора создайте для обоих
  **A-запись** на IP сервера. Сертификат выпустится, только когда записи
  заработают (обычно от 10 минут до пары часов).

## 2. Подготовить сервер

```bash
ssh root@IP_СЕРВЕРА
curl -fsSL https://get.docker.com | sh          # Docker и docker compose
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
```

## 3. Загрузить проект

С вашего компьютера (из папки, где лежит архив):

```bash
scp tutor-platform.zip root@IP_СЕРВЕРА:~
```

На сервере:

```bash
apt-get install -y unzip
unzip tutor-platform.zip -d turtle && cd turtle/deploy
```

## 4. Настройки

```bash
cp .env.example .env
nano .env
```

- `SITE_DOMAIN`, `API_DOMAIN` — ваши домены, без `https://`.
- `ACME_EMAIL` — ваша почта для уведомлений о сертификатах.
- `POSTGRES_PASSWORD`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` — три разные
  случайные строки. Каждую получите командой `openssl rand -hex 32`.
  С заготовками из примера API не запустится.
- `SMTP_*` и `MAIL_FROM` — почта для писем (подтверждение адреса, восстановление
  пароля). Можно оставить пустыми и заполнить позже.

Файл `.env` — это ключи от всех данных. Не пересылайте его и не кладите в архивы.

## 5. Запуск

```bash
docker compose up -d --build
```

Первая сборка идёт 5–10 минут. Проверить:

```bash
docker compose ps                  # все контейнеры running / healthy
docker compose logs -f backend     # миграции и «API: http://localhost:4000»
```

Откройте `https://ваш-домен` — должна открыться главная.

## 6. Назначить руководителя

Зарегистрируйтесь на сайте как преподаватель, затем на сервере:

```bash
docker compose exec backend npm run make-admin:prod -- ваша@почта.ру
```

После этого выйдите и войдите снова — появится кабинет руководителя и раздел
«Витрина» для анкет преподавателей на главной.

Если кто-то не может войти — временный пароль:

```bash
docker compose exec backend npm run reset-password:prod -- почта@ученика.ру
```

## Обновление

Загрузите новый архив на сервер так же, как в шаге 3, и распакуйте поверх.
Файла `deploy/.env` в архиве нет, поэтому ваши настройки не перезапишутся.

```bash
unzip -o ~/tutor-platform.zip -d ~/turtle
cd ~/turtle/deploy
docker compose up -d --build
```

Новые миграции базы применятся сами при запуске API.

## Резервные копии

Лежат в `deploy/backups/`: `db/` — дампы базы за 14 дней, `uploads/` — копии
загруженных файлов. Копия на том же сервере не спасёт, если сервер пропадёт,
поэтому периодически забирайте её к себе:

```bash
rsync -a root@IP_СЕРВЕРА:~/turtle/deploy/backups/ ~/turtle-backups/
```

Сделать копию прямо сейчас — перезапустить контейнер копий:
`docker compose restart backup`.

**Восстановить базу из дампа** (текущие данные будут заменены):

```bash
docker compose stop backend frontend
docker compose exec postgres dropdb -U turtle turtle
docker compose exec postgres createdb -U turtle turtle
gunzip -c backups/db/turtle-ДАТА.sql.gz | docker compose exec -T postgres psql -U turtle -d turtle
docker compose start backend frontend
```

## Перенести данные с компьютера

Если на компьютере уже есть ученики и занятия, которые нужно забрать на сервер.

На компьютере:

```bash
docker exec tutor-platform-postgres-1 pg_dump -U postgres --no-owner tutor_platform > turtle.sql
cd ~/Documents/turtle/backend && zip -r ~/uploads.zip uploads
scp ~/turtle.sql ~/uploads.zip root@IP_СЕРВЕРА:~
```

На сервере, **до первого запуска** (или на пустой базе — см. восстановление выше):

```bash
cd ~/turtle/deploy
docker compose up -d postgres
docker compose exec -T postgres psql -U turtle -d turtle < ~/turtle.sql
docker compose up -d --build
unzip ~/uploads.zip -d ~/old && docker compose cp ~/old/uploads/. backend:/app/uploads/
```

## Если что-то не работает

- **Сайт не открывается по HTTPS** — `docker compose logs caddy`. Чаще всего
  DNS ещё не указывает на сервер или закрыт порт 80/443.
- **API не стартует** — `docker compose logs backend`. Сообщение «Слабые
  секреты» значит, что в `.env` остались заготовки вместо `openssl rand -hex 32`.
- **Не приходят письма** — проверьте `SMTP_*`; у Яндекса и Mail.ru нужен
  отдельный «пароль приложения», обычный пароль от почты не подойдёт.
- После правки `.env` — `docker compose up -d` (для `API_DOMAIN` нужна
  пересборка сайта: `docker compose up -d --build frontend`).
