import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, call } from "./api";
import { dbDeleteWorks, dbGetAllWorks, dbGetProject, dbPutProject, dbPutWork, OLD_DB, userDb } from "./db";
import { makeThumb } from "./imageOps";
import { loadKey, storeKey } from "./pollinations";
import {
  UNTITLED,
  uid,
  type Frame,
  type Kind,
  type Lang,
  type PackId,
  type Project,
  type Ratio,
  type Settings,
  type Theme,
  type User,
  type Version,
  type Work,
} from "./types";

const KEY = "augen-settings";
const USER_KEY = "augen-user";
const IMPORTED = "augen-imported";
const REMOTE = "augen-remote";

type Look = Pick<Settings, "theme" | "lang">;

function initialTheme(): Theme {
  const value = document.documentElement.dataset.theme;
  if (value === "dark" || value === "light") return value;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function loadLook(): Look {
  const base: Look = { theme: initialTheme(), lang: document.documentElement.lang === "en" ? "en" : "ru" };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Look>;
    return {
      theme: saved.theme === "dark" || saved.theme === "light" ? saved.theme : base.theme,
      lang: saved.lang === "en" || saved.lang === "ru" ? saved.lang : base.lang,
    };
  } catch {
    return base;
  }
}

/** Последний вошедший: страница открывается сразу, а сервер подтверждает вход следом. */
function loadUser(): User | null {
  try {
    const user = JSON.parse(localStorage.getItem(USER_KEY) ?? "null") as User | null;
    return user && typeof user.id === "string" && Array.isArray(user.payments) ? user : null;
  } catch {
    return null;
  }
}

function storeUser(user: User | null) {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch {
    /* вход останется в памяти */
  }
}

/** Кадры, сделанные до появления аккаунтов, один раз переходят первому вошедшему в этом браузере. */
async function importOld(db: string) {
  if (localStorage.getItem(IMPORTED)) return;
  const [works, project] = await Promise.all([dbGetAllWorks(OLD_DB), dbGetProject(OLD_DB)]);
  for (const work of works) if (work.url.startsWith("data:")) await dbPutWork(db, work);
  if (project && !(await dbGetProject(db))) await dbPutProject(db, project);
  localStorage.setItem(IMPORTED, "1");
}

function emptyProject(lang: Lang): Project {
  return {
    id: uid(),
    title: lang === "ru" ? "Без названия" : "Untitled",
    ratio: "3:2",
    versions: [],
    index: 0,
  };
}

type CommitMeta = {
  prompt: string;
  kind: Kind;
  op: string;
};

type Store = {
  ready: boolean;
  /** null — гость. */
  user: User | null;
  settings: Settings;
  /** Подключена своя машина генерации: Pollinations не нужен. */
  remote: boolean;
  setCredits: (credits: number) => void;
  /** Ключ Pollinations, пустая строка — не подключено. */
  apiKey: string;
  project: Project;
  works: Work[];
  setTheme: (theme: Theme) => void;
  setLang: (lang: Lang) => void;
  signIn: (user: User) => void;
  signOut: () => Promise<void>;
  saveProfile: (name: string, email: string) => Promise<void>;
  setApiKey: (apiKey: string) => void;
  buyPack: (id: PackId) => Promise<void>;
  /** false — не хватает токенов. */
  spend: (amount: number, op: string) => Promise<boolean>;
  setTitle: (title: string) => void;
  setRatio: (ratio: Ratio) => void;
  selectVersion: (index: number) => void;
  addVersion: (frame: Frame, meta: CommitMeta) => Promise<void>;
  openWork: (work: Work) => void;
  removeWorks: (ids: string[]) => void;
};

const Ctx = createContext<Store | null>(null);

export function Provider({ children }: { children: ReactNode }) {
  const [look, setLook] = useState<Look>(loadLook);
  const [user, setUser] = useState<User | null>(loadUser);
  const [apiKey, setApiKey] = useState(loadKey);
  const [remote, setRemote] = useState(() => localStorage.getItem(REMOTE) === "1");
  const [project, setProject] = useState<Project>(() => emptyProject(loadLook().lang));
  const [works, setWorks] = useState<Work[]>([]);
  const [ready, setReady] = useState(false);
  const owner = user?.id ?? "";
  const ownerRef = useRef(owner);
  ownerRef.current = owner;
  /** Отправка и удаление идут по очереди: иначе удалённый кадр мог бы вернуться. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const settings = useMemo<Settings>(
    () => ({ ...look, name: user?.name ?? "", email: user?.email ?? "", credits: user?.credits ?? 0, payments: user?.payments ?? [] }),
    [look, user],
  );

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(look));
    document.documentElement.dataset.theme = look.theme;
    document.documentElement.lang = look.lang;
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = look.theme === "dark" ? "#0d0e0f" : "#f3f4f4";
  }, [look]);

  useEffect(() => {
    storeUser(user);
  }, [user]);

  const calls = useMemo(() => {
    const leave = () => {
      storeKey("");
      setApiKey("");
      setUser(null);
    };
    /** Запрос от имени вошедшего. Если сервер вход не признал, страница тоже выходит. */
    const ask = async <T,>(path: string, body?: object, timeout?: number) => {
      const from = ownerRef.current;
      try {
        return await call<T>(path, body, timeout);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401 && from && from === ownerRef.current) leave();
        throw error;
      }
    };
    /** Отправляет кадры, которых ещё нет на сервере. Без связи они ждут в браузере. */
    const upload = (id: string) => {
      const next = queue.current.then(async () => {
        const db = userDb(id);
        for (const work of await dbGetAllWorks(db)) {
          if (ownerRef.current !== id) return;
          try {
            await ask("works", work, 120_000);
            await dbDeleteWorks(db, [work.id]);
          } catch (error) {
            // Нет связи или сервер лежит — дальше пробовать нечего, повторим позже
            if (!(error instanceof ApiError) || error.status === 0 || error.status === 401 || error.status >= 500) return;
          }
        }
      });
      queue.current = next.catch(() => undefined);
    };
    return { ask, leave, upload };
  }, []);

  // Подтверждение входа: при открытии и при возвращении на вкладку
  useEffect(() => {
    let checked = 0;
    const check = async () => {
      if (Date.now() - checked < 60_000) return;
      checked = Date.now();
      const before = ownerRef.current;
      try {
        const { user: fresh, generator } = await call<{ user: User | null; generator: boolean }>("me");
        setRemote(generator);
        localStorage.setItem(REMOTE, generator ? "1" : "");
        if (ownerRef.current !== before) return;
        if (fresh) setUser(fresh);
        else if (before) calls.leave();
      } catch {
        /* без связи остаёмся как были */
      }
    };
    void check();
    const onShow = () => {
      if (document.visibilityState === "visible") void check();
    };
    // Вошли или вышли в другой вкладке
    const onStorage = (event: StorageEvent) => {
      if (event.key === USER_KEY && (loadUser()?.id ?? "") !== ownerRef.current) window.location.reload();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("storage", onStorage);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("storage", onStorage);
    };
  }, [calls]);

  // Кадры и проект того, кто вошёл
  useEffect(() => {
    setWorks([]);
    setProject(emptyProject(loadLook().lang));
    setReady(false);
    if (!owner) return;
    let cancel = false;
    const db = userDb(owner);
    const show = (list: Work[]) => {
      if (cancel) return;
      setWorks((current) => {
        const map = new Map([...list, ...current].map((work) => [work.id, work]));
        return [...map.values()].sort((a, b) => b.at - a.at);
      });
    };
    void (async () => {
      const remote = calls.ask<{ works: Work[] }>("works").then((answer) => show(answer.works)).catch(() => undefined);
      try {
        await importOld(db).catch(() => undefined);
        const [waiting, stored] = await Promise.all([dbGetAllWorks(db), dbGetProject(db)]);
        show(waiting);
        if (stored && !cancel) setProject((current) => (current.versions.length > 0 ? current : stored));
      } catch {
        /* браузер не дал базу: проект живёт в памяти */
      }
      await remote;
      if (cancel) return;
      setReady(true);
      calls.upload(owner);
    })();
    const online = () => calls.upload(owner);
    window.addEventListener("online", online);
    return () => {
      cancel = true;
      window.removeEventListener("online", online);
    };
  }, [calls, owner]);

  const api = useMemo<Store>(() => {
    const db = userDb(owner);
    const persistProject = (next: Project) => {
      setProject(next);
      if (owner) void dbPutProject(db, next).catch(() => undefined);
    };

    return {
      ready,
      user,
      settings,
      apiKey,
      remote,
      project,
      works,
      setTheme: (theme) => setLook((current) => ({ ...current, theme })),
      setLang: (lang) => setLook((current) => ({ ...current, lang })),
      signIn: (next) => {
        storeKey("");
        setApiKey("");
        setUser(next);
      },
      signOut: async () => {
        await call("logout", {});
        storeKey("");
        storeUser(null);
        // Полная перезагрузка: в памяти не остаётся ничего от прежнего пользователя
        window.location.assign("/");
      },
      saveProfile: async (name, email) => setUser((await calls.ask<{ user: User }>("profile", { name, email })).user),
      setApiKey: (key) => {
        storeKey(key);
        setApiKey(key);
      },
      buyPack: async (id) => setUser((await calls.ask<{ user: User }>("buy", { pack: id })).user),
      setCredits: (credits) => setUser((current) => (current && current.id === owner ? { ...current, credits } : current)),
      spend: async (amount, op) => {
        try {
          const { credits } = await calls.ask<{ credits: number }>("spend", { amount, op });
          setUser((current) => (current && current.id === owner ? { ...current, credits } : current));
          return true;
        } catch (error) {
          if (error instanceof ApiError && error.code === "credits") return false;
          throw error;
        }
      },
      setTitle: (title) => persistProject({ ...project, title }),
      setRatio: (ratio) => persistProject({ ...project, ratio }),
      selectVersion: (index) => persistProject({ ...project, index }),
      addVersion: async (frame, meta) => {
        const thumb = await makeThumb(frame.url);
        const version: Version = {
          id: uid(),
          ...frame,
          thumb,
          prompt: meta.prompt,
          kind: meta.kind,
          op: meta.op,
          at: Date.now(),
        };
        if (ownerRef.current !== owner) return;
        const versions = [...project.versions.slice(0, project.index + 1), version];
        const title =
          UNTITLED.has(project.title) && meta.prompt ? meta.prompt.slice(0, 48) : project.title;
        persistProject({ ...project, title, versions, index: versions.length - 1 });
        setWorks((current) => [version, ...current.filter((work) => work.id !== version.id)]);
        void dbPutWork(db, version)
          .then(() => calls.upload(owner))
          // Браузер не дал базу: отправляем сразу
          .catch(() => calls.ask("works", version, 120_000))
          .catch(() => undefined);
      },
      openWork: (work) => {
        const title = work.prompt.slice(0, 48) || (settings.lang === "ru" ? "Без названия" : "Untitled");
        persistProject({
          id: uid(),
          title,
          ratio: project.ratio,
          versions: [work],
          index: 0,
        });
      },
      removeWorks: (ids) => {
        const drop = new Set(ids);
        setWorks((current) => current.filter((work) => !drop.has(work.id)));
        queue.current = queue.current
          .then(() => dbDeleteWorks(db, ids))
          .catch(() => undefined)
          .then(() => calls.ask("works/delete", { ids }))
          .catch(() => undefined);
        const versions = project.versions.filter((version) => !drop.has(version.id));
        if (versions.length !== project.versions.length) {
          persistProject({
            ...project,
            versions,
            index: Math.max(0, Math.min(project.index, versions.length - 1)),
          });
        }
      },
    };
  }, [apiKey, calls, owner, project, ready, remote, settings, user, works]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useApp() {
  const store = useContext(Ctx);
  if (!store) throw new Error("store");
  return store;
}
