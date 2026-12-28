import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ApiError, call } from "../api";
import { ThemeButton } from "../components/Chrome";
import { copy } from "../i18n";
import "../styles/admin.css";

const HOME = "/superadmin";

type Person = {
  id: string; email: string; name: string; credits: number; created: number; seen: number; ip: string; agent: string;
  works: number; generated: number; paid: number;
};
type Shot = {
  id: string; user: string; prompt: string; kind: string; op: string; width: number; height: number; size: number; at: number; name: string; email: string;
};
type Entry = {
  id: number; at: number; user: string | null; type: string; detail: Record<string, string | number | boolean>; ip: string; agent: string;
  name: string | null; email: string | null;
};
type Day = { at: number; works: number; users: number };
type Summary = Record<"users" | "online" | "active" | "works" | "generated" | "failed" | "bytes" | "paid" | "sold" | "spent", number> & { days: Day[] };
type Dossier = {
  user: Person;
  sessions: { created: number; seen: number; ip: string; agent: string }[];
  payments: { id: string; pack: string; tokens: number; amount: number; at: number }[];
};
type Page<T> = { rows: T[]; more: boolean };

const number = new Intl.NumberFormat("ru-RU");
const moment = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const exact = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeStyle: "medium" });
const day = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" });
const money = (value: number) => `${number.format(value)} ₸`;
const weight = (bytes: number) =>
  bytes > 1e9 ? `${number.format(Math.round(bytes / 1e8) / 10)} ГБ` : bytes > 1e6 ? `${number.format(Math.round(bytes / 1e5) / 10)} МБ` : `${number.format(Math.ceil(bytes / 1000))} КБ`;
const online = (seen: number) => Date.now() - seen < 5 * 60_000;

function plural(count: number, one: string, few: string, many: string) {
  const tail = count % 100;
  const last = count % 10;
  const word = last === 1 && tail !== 11 ? one : last > 1 && last < 5 && (tail < 12 || tail > 14) ? few : many;
  return `${number.format(count)} ${word}`;
}

function ago(at: number) {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  if (minutes < 5) return "сейчас на сайте";
  if (minutes < 60) return `${minutes} мин назад`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} ч назад`;
  return moment.format(at);
}

function device(agent: string) {
  if (!agent) return "Неизвестно";
  const system = /iPhone/.test(agent) ? "iPhone" : /iPad/.test(agent) ? "iPad" : /Android/.test(agent) ? "Android" : /Windows/.test(agent) ? "Windows" : /Macintosh/.test(agent) ? "Mac" : /Linux/.test(agent) ? "Linux" : "";
  const browser = /YaBrowser/.test(agent) ? "Яндекс" : /Edg\//.test(agent) ? "Edge" : /OPR\//.test(agent) ? "Opera" : /Firefox|FxiOS/.test(agent) ? "Firefox" : /Chrome|CriOS/.test(agent) ? "Chrome" : /Safari|AppleWebKit/.test(agent) ? "Safari" : "";
  return [system, browser].filter(Boolean).join(", ") || agent.slice(0, 40);
}

const tools: Record<string, string> = { ...copy.ru.tools, generate: "Создание", upload: "Загрузка снимка" };
const PAGES: Record<string, string> = { "/": "главная", "/studio": "редактор", "/library": "библиотека", "/account": "аккаунт", "/login": "вход" };
const REASONS: Record<string, string> = {
  nokey: "не подключён Pollinations", key: "ключ не принят", balance: "нет средств в Pollinations", busy: "сервис перегружен",
  network: "нет связи", failed: "сервис отказал", cancelled: "отменено",
  credits: "не хватило токенов", session: "не выполнен вход", offline: "машина генерации не отвечает",
};
const TYPES: [string, string][] = [
  ["generate", "Запросы на генерацию"], ["work", "Кадры"], ["spend", "Списания"], ["purchase", "Покупки"], ["register", "Регистрации"],
  ["login", "Входы и ошибки входа"], ["logout", "Выходы"], ["view", "Просмотры страниц"], ["download", "Скачивания"], ["profile", "Правки профиля"],
  ["password", "Смена пароля"], ["error", "Ошибки"], ["admin", "Входы в админку"],
];

function describe({ type, detail: d }: Entry): { title: string; text?: string; bad?: boolean } {
  const text = (key: string) => String(d[key] ?? "");
  switch (type) {
    case "generate":
      return d.ok
        ? { title: `Создано: ${plural(Number(d.made), "кадр", "кадра", "кадров")} за ${Math.round(Number(d.ms) / 1000)} с`, text: text("prompt") }
        : { title: `Кадр не создан: ${REASONS[text("reason")] ?? text("reason")}`, text: text("prompt"), bad: d.reason !== "cancelled" };
    case "work.add": return { title: `Кадр сохранён: ${tools[text("op")] ?? text("op")}`, text: text("prompt") };
    case "work.delete": return { title: `Удалено: ${plural(Number(d.count), "кадр", "кадра", "кадров")}` };
    case "spend": return { title: `Списано ${plural(Number(d.amount), "токен", "токена", "токенов")}: ${tools[text("op")] ?? text("op")}` };
    case "purchase": return { title: `Куплено ${plural(Number(d.tokens), "токен", "токена", "токенов")} на ${money(Number(d.amount))}` };
    case "register": return { title: "Регистрация", text: text("email") };
    case "login": return { title: "Вход" };
    case "login.fail": return { title: "Неверная почта или пароль", text: text("email"), bad: true };
    case "logout": return { title: "Выход" };
    case "view": return { title: `Страница: ${PAGES[text("path")] ?? text("path")}` };
    case "download": return { title: `Скачивание, ${weight(Number(d.size))}`, text: text("file") };
    case "profile": return { title: "Профиль изменён", text: `${text("name")}, ${text("email")}` };
    case "password": return { title: "Пароль изменён" };
    case "error": return { title: `Ошибка на странице ${text("path")}`, text: text("message"), bad: true };
    case "admin.login": return { title: "Вход в админку", text: text("login") };
    case "admin.fail": return { title: "Неудачный вход в админку", bad: true };
    default: return { title: type, text: JSON.stringify(d) };
  }
}

/** Закрытый раздел: всё о пользователях, их кадрах и действиях. */
export function Admin() {
  const { pathname } = useLocation();
  const [entered, setEntered] = useState<boolean | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    document.title = "Админка — Augen";
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.append(robots);
    call("admin/summary").then(
      () => setEntered(true),
      (error) => {
        setOffline(!(error instanceof ApiError && error.status === 401));
        setEntered(false);
      },
    );
    return () => robots.remove();
  }, []);

  useEffect(() => window.scrollTo(0, 0), [pathname]);

  const lock = useCallback(() => setEntered(false), []);
  if (entered === null) return null;
  if (!entered) return <Gate offline={offline} onEnter={() => setEntered(true)} />;

  const [section = "", id = ""] = pathname.slice(HOME.length + 1).split("/");
  return (
    <div className="admin">
      <header>
        <Link to={HOME} className="word">
          Augen
        </Link>
        <nav>
          <NavLink to={HOME} end>Обзор</NavLink>
          <NavLink to={`${HOME}/users`}>Пользователи</NavLink>
          <NavLink to={`${HOME}/frames`}>Кадры</NavLink>
          <NavLink to={`${HOME}/log`}>Журнал</NavLink>
        </nav>
        <div>
          <ThemeButton />
          <button type="button" className="textbtn" onClick={() => void call("admin/logout", {}).then(lock, lock)}>
            Выйти
          </button>
        </div>
      </header>
      <main>
        {section === "users" && id ? (
          <Profile key={id} id={id} lock={lock} />
        ) : section === "users" ? (
          <Users lock={lock} />
        ) : section === "frames" ? (
          <>
            <h1>Кадры</h1>
            <Frames lock={lock} />
          </>
        ) : section === "log" ? (
          <>
            <h1>Журнал</h1>
            <Journal lock={lock} />
          </>
        ) : (
          <Overview lock={lock} />
        )}
      </main>
    </div>
  );
}

function Gate({ offline, onEnter }: { offline: boolean; onEnter: () => void }) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(offline ? "Нет связи с сервером." : "");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await call("admin/login", { login, password });
      onEnter();
    } catch (reason) {
      const code = reason instanceof ApiError ? reason.code : "";
      setError(code === "wrong" ? "Логин или пароль не подошли." : code === "many" ? "Слишком много попыток. Подождите 15 минут." : "Нет связи с сервером.");
      setBusy(false);
    }
  }
  return (
    <main className="gate">
      <form onSubmit={(event) => void submit(event)}>
        <div className="word">Augen</div>
        <h1>Админка</h1>
        <label className="stack">
          Логин
          <input type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} value={login} onChange={(event) => setLogin(event.target.value)} />
        </label>
        <label className="stack">
          Пароль
          <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        <p className="bad" role="alert">{error}</p>
        <button type="submit" className="btn primary large" disabled={busy || !login || !password}>
          Войти
        </button>
      </form>
    </main>
  );
}

/** Одиночный запрос с автообновлением. */
function useLive<T>(path: string, lock: () => void, every = 15_000) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState("");
  useEffect(() => {
    let off = false;
    const load = () => {
      if (document.hidden) return;
      call<T>(path).then(
        (value) => {
          if (off) return;
          setData(value);
          setFailed("");
        },
        (error) => {
          if (off) return;
          if (error instanceof ApiError && error.status === 401) lock();
          else setFailed(error instanceof ApiError && error.status === 404 ? "Такого пользователя нет." : "Нет связи с сервером.");
        },
      );
    };
    load();
    const timer = window.setInterval(load, every);
    return () => {
      off = true;
      window.clearInterval(timer);
    };
  }, [every, lock, path]);
  return { data, failed };
}

/** Список с догрузкой. Пока открыта только первая порция, сам показывает новое. */
function useList<T extends { id: string | number }>(name: string, filter: Record<string, string>, lock: () => void, cursor: (rows: T[]) => string) {
  const [state, setState] = useState<{ rows: T[]; more: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = useRef(0);
  const deep = useRef(false);
  const query = new URLSearchParams(Object.entries(filter).filter(([, value]) => value)).toString();

  const load = useCallback(
    async (tail: string) => {
      const id = ++run.current;
      try {
        const page = await call<Page<T>>(`admin/${name}?${query}${tail && `&${tail}`}`);
        if (id !== run.current) return;
        setFailed(false);
        setState((old) => {
          if (!tail || !old) return page;
          const known = new Set(old.rows.map((row) => row.id));
          return { rows: [...old.rows, ...page.rows.filter((row) => !known.has(row.id))], more: page.more };
        });
      } catch (error) {
        if (id !== run.current) return;
        if (error instanceof ApiError && error.status === 401) lock();
        else setFailed(true);
      }
    },
    [lock, name, query],
  );

  useEffect(() => {
    deep.current = false;
    // Небольшая пауза: поиск не дёргает сервер на каждую букву
    const first = window.setTimeout(() => void load(""), 180);
    const timer = window.setInterval(() => {
      if (!deep.current && !document.hidden) void load("");
    }, 10_000);
    return () => {
      run.current += 1;
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [load]);

  const more = async () => {
    if (!state || busy) return;
    deep.current = true;
    setBusy(true);
    await load(cursor(state.rows));
    setBusy(false);
  };
  return { rows: state?.rows ?? null, more: state?.more ?? false, failed, busy, load: more };
}

function ListEnd({ list, empty }: { list: { rows: unknown[] | null; more: boolean; failed: boolean; busy: boolean; load: () => Promise<void> }; empty: string }) {
  if (list.failed) return <p className="bad" role="alert">Нет связи с сервером.</p>;
  if (list.rows?.length === 0) return <p className="meta">{empty}</p>;
  if (!list.more) return null;
  return (
    <button type="button" className="btn" disabled={list.busy} onClick={() => void list.load()}>
      Показать ещё
    </button>
  );
}

const byCount = (rows: unknown[]) => `offset=${rows.length}`;
const byId = (rows: { id: number }[]) => `before=${rows[rows.length - 1].id}`;

function Overview({ lock }: { lock: () => void }) {
  const { data, failed } = useLive<Summary>("admin/summary", lock);
  if (!data) return <p className="bad">{failed}</p>;
  return (
    <>
      <h1>Обзор</h1>
      <Generator lock={lock} />
      <dl className="figures">
        <Figure label="Пользователи" value={number.format(data.users)} note={`${number.format(data.active)} были за неделю`} />
        <Figure label="Сейчас на сайте" value={number.format(data.online)} note="активность за 5 минут" />
        <Figure label="Кадры" value={number.format(data.works)} note={`${number.format(data.generated)} создано, остальное правки и загрузки`} />
        <Figure label="Токены" value={number.format(data.spent)} note={`потрачено из ${number.format(data.sold)} выданных`} />
      </dl>
      <div className="charts">
        <Bars title="Кадры по дням" days={data.days} pick={(item) => item.works} unit={["кадр", "кадра", "кадров"]} />
        <Bars title="Регистрации по дням" days={data.days} pick={(item) => item.users} unit={["регистрация", "регистрации", "регистраций"]} />
      </div>
      <p className="meta">
        Пакетов выбрано на {money(data.paid)}, но деньги в этой версии не списываются. Неудачных генераций: {number.format(data.failed)}. Кадры занимают {weight(data.bytes)}.
      </p>
      <h2>Последние действия</h2>
      <Journal lock={lock} brief />
    </>
  );
}

type Machine = { state: "off" | "ok" | "key" | "down"; host?: string; model?: string; queue?: number };

function Generator({ lock }: { lock: () => void }) {
  const { data } = useLive<Machine>("admin/generator", lock);
  if (!data) return <p className="machine meta">Проверяю машину генерации</p>;
  if (data.state === "off") return <p className="machine meta">Своя машина генерации не подключена, кадры создаёт Pollinations.</p>;
  if (data.state === "key") return <p className="machine bad">Машина генерации {data.host} не приняла ключ. Проверьте GENERATOR_KEY на обеих машинах.</p>;
  if (data.state === "down") return <p className="machine bad">Машина генерации {data.host} не отвечает.</p>;
  return (
    <p className="machine live">
      Машина генерации {data.host} работает. {data.model === "stub" ? "Вместо модели стоит заглушка" : `Модель: ${data.model}`}. В очереди: {number.format(data.queue ?? 0)}.
    </p>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
      <dd className="meta">{note}</dd>
    </div>
  );
}

function Bars({ title, days, pick, unit }: { title: string; days: Day[]; pick: (day: Day) => number; unit: [string, string, string] }) {
  const [active, setActive] = useState<number | null>(null);
  const top = Math.max(1, ...days.map(pick));
  const total = days.reduce((sum, item) => sum + pick(item), 0);
  const shown = active === null ? null : days[active];
  return (
    <section className="bars">
      <h2>{title}</h2>
      <p className="meta">
        {shown ? `${day.format(shown.at)}: ${plural(pick(shown), ...unit)}` : `${plural(total, ...unit)} за 14 дней`}
      </p>
      <div className="plot" onPointerLeave={() => setActive(null)}>
        {days.map((item, index) => (
          <button
            type="button"
            key={item.at}
            aria-label={`${day.format(item.at)}: ${plural(pick(item), ...unit)}`}
            className={active === index ? "on" : undefined}
            onPointerEnter={() => setActive(index)}
            onFocus={() => setActive(index)}
            onBlur={() => setActive(null)}
          >
            <span style={{ height: `${(pick(item) / top) * 100}%` }} />
          </button>
        ))}
      </div>
      <div className="axis meta" aria-hidden>
        <span>{day.format(days[0].at)}</span>
        <span>{day.format(days[days.length - 1].at)}</span>
      </div>
    </section>
  );
}

function Search({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return <input type="search" value={value} placeholder={label} aria-label={label} onChange={(event) => onChange(event.target.value)} />;
}

function Users({ lock }: { lock: () => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("seen");
  const list = useList<Person>("users", { q, sort }, lock, byCount);
  return (
    <>
      <h1>Пользователи</h1>
      <div className="filters">
        <Search value={q} onChange={setQ} label="Имя, почта или IP" />
        <select value={sort} aria-label="Порядок" onChange={(event) => setSort(event.target.value)}>
          <option value="seen">Сначала активные</option>
          <option value="created">Сначала новые</option>
          <option value="works">Больше кадров</option>
          <option value="paid">Больше покупок</option>
        </select>
      </div>
      {list.rows?.length ? (
        <table className="people">
          <thead>
            <tr>
              <th>Пользователь</th>
              <th>Активность</th>
              <th>Регистрация</th>
              <th className="num">Кадры</th>
              <th className="num">Токены</th>
              <th className="num">Покупки</th>
              <th>Устройство</th>
            </tr>
          </thead>
          <tbody>
            {list.rows.map((user) => (
              <tr key={user.id} onClick={() => navigate(`${HOME}/users/${user.id}`)}>
                <td>
                  <Link to={`${HOME}/users/${user.id}`} onClick={(event) => event.stopPropagation()}>{user.name}</Link>
                  <span className="meta">{user.email}</span>
                </td>
                <td data-label="Активность" className={online(user.seen) ? "live" : undefined}>{ago(user.seen)}</td>
                <td data-label="Регистрация">{moment.format(user.created)}</td>
                <td data-label="Кадры" className="num">{number.format(user.works)}</td>
                <td data-label="Токены" className="num">{number.format(user.credits)}</td>
                <td data-label="Покупки" className="num">{money(user.paid)}</td>
                <td data-label="Устройство">
                  {device(user.agent)}
                  <span className="meta">{user.ip}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <ListEnd list={list} empty={q ? "Никого не нашлось." : "Пользователей пока нет."} />
    </>
  );
}

function Profile({ id, lock }: { id: string; lock: () => void }) {
  const { data, failed } = useLive<Dossier>(`admin/users/${id}`, lock);
  const [tab, setTab] = useState<"frames" | "log">("frames");
  if (!data) return <p className="bad">{failed}</p>;
  const { user, sessions, payments } = data;
  const facts: [string, ReactNode][] = [
    ["Почта", user.email],
    ["Активность", <span key="s" className={online(user.seen) ? "live" : undefined}>{ago(user.seen)}</span>],
    ["Регистрация", exact.format(user.created)],
    ["Остаток", plural(user.credits, "токен", "токена", "токенов")],
    ["Кадры", `${number.format(user.works)}, из них создано ${number.format(user.generated)}`],
    ["IP", user.ip],
    ["Номер", user.id],
  ];
  return (
    <>
      <Link to={`${HOME}/users`} className="textbtn back">← Все пользователи</Link>
      <h1>{user.name}</h1>
      <div className="dossier">
        <section>
          <h2>О пользователе</h2>
          <dl>
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h2>Где выполнен вход</h2>
          {sessions.length === 0 ? <p className="meta">Сейчас нигде.</p> : null}
          <ul>
            {sessions.map((item) => (
              <li key={`${item.created}${item.ip}`} title={item.agent}>
                <span>{device(item.agent)}</span>
                <span className="meta">{item.ip}</span>
                <span className="meta">{ago(item.seen)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2>Покупки</h2>
          {payments.length === 0 ? <p className="meta">Покупок нет.</p> : null}
          <ul>
            {payments.map((item) => (
              <li key={item.id}>
                <span>{plural(item.tokens, "токен", "токена", "токенов")}</span>
                <span className="meta">{money(item.amount)}</span>
                <span className="meta">{moment.format(item.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="seg">
        <button type="button" aria-pressed={tab === "frames"} onClick={() => setTab("frames")}>Кадры</button>
        <button type="button" aria-pressed={tab === "log"} onClick={() => setTab("log")}>Действия</button>
      </div>
      {tab === "frames" ? <Frames user={id} lock={lock} /> : <Journal user={id} lock={lock} />}
    </>
  );
}

function Frames({ user = "", lock }: { user?: string; lock: () => void }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [open, setOpen] = useState<Shot | null>(null);
  const list = useList<Shot>("works", { q, kind, user }, lock, byCount);
  return (
    <>
      <div className="filters">
        <Search value={q} onChange={setQ} label="Слова из запроса" />
        <select value={kind} aria-label="Вид кадра" onChange={(event) => setKind(event.target.value)}>
          <option value="">Все кадры</option>
          <option value="generated">Созданные</option>
          <option value="edited">Правки и загрузки</option>
        </select>
      </div>
      <div className="shots">
        {list.rows?.map((shot) => (
          <article key={shot.id}>
            <button type="button" onClick={() => setOpen(shot)} aria-label={`Открыть кадр: ${shot.prompt}`}>
              <img src={`/api/admin/frames/${shot.id}/thumb`} alt="" loading="lazy" decoding="async" />
            </button>
            <p>{shot.prompt || "Без текста"}</p>
            <p className="meta">
              {user ? null : <Link to={`${HOME}/users/${shot.user}`}>{shot.name}</Link>}
              <span>{tools[shot.op] ?? shot.op}</span>
              <time>{moment.format(shot.at)}</time>
            </p>
          </article>
        ))}
      </div>
      <ListEnd list={list} empty={q || kind ? "Таких кадров нет." : "Кадров пока нет."} />
      {open ? <Shown shot={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function Shown({ shot, onClose }: { shot: Shot; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (before instanceof HTMLElement) before.focus();
    };
  }, [onClose]);
  return (
    <div className="viewer shown" role="dialog" aria-modal="true" aria-label="Кадр" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <button ref={closeRef} type="button" className="textbtn viewer-close" onClick={onClose}>
        Закрыть
      </button>
      <img src={`/api/admin/frames/${shot.id}`} style={{ backgroundImage: `url("/api/admin/frames/${shot.id}/thumb")`, backgroundSize: "cover" }} width={shot.width || undefined} height={shot.height || undefined} alt={shot.prompt} />
      <div>
        <p>{shot.prompt || "Без текста"}</p>
        <p className="meta">
          <Link to={`${HOME}/users/${shot.user}`} onClick={onClose}>{shot.name}, {shot.email}</Link>
          <br />
          {tools[shot.op] ?? shot.op}, {exact.format(shot.at)}, {shot.width} × {shot.height}, {weight(shot.size)}
        </p>
      </div>
    </div>
  );
}

function Journal({ user = "", brief = false, lock }: { user?: string; brief?: boolean; lock: () => void }) {
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const list = useList<Entry>("events", { q, type, user }, lock, byId);
  const rows = brief ? list.rows?.slice(0, 12) : list.rows;
  return (
    <>
      {brief ? null : (
        <div className="filters">
          <Search value={q} onChange={setQ} label="Запрос, почта, имя или IP" />
          <select value={type} aria-label="Вид действия" onChange={(event) => setType(event.target.value)}>
            <option value="">Все действия</option>
            {TYPES.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
      )}
      <ol className={user ? "journal solo" : "journal"}>
        {rows?.map((entry) => {
          const { title, text, bad } = describe(entry);
          return (
            <li key={entry.id}>
              <time title={exact.format(entry.at)}>{moment.format(entry.at)}</time>
              {user ? null : (
                <span className="who">
                  {entry.user && entry.name ? <Link to={`${HOME}/users/${entry.user}`}>{entry.name}</Link> : <span className="meta">{entry.type.startsWith("admin") ? "Админ" : "Гость"}</span>}
                </span>
              )}
              <span className="what">
                <span className={bad ? "bad" : undefined}>{title}</span>
                {text ? <q>{text}</q> : null}
              </span>
              <span className="meta" title={entry.agent}>{device(entry.agent)}, {entry.ip}</span>
            </li>
          );
        })}
      </ol>
      {brief ? <Link to={`${HOME}/log`} className="btn">Весь журнал</Link> : <ListEnd list={list} empty={q || type ? "Таких записей нет." : "Записей пока нет."} />}
    </>
  );
}
