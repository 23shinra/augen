import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { dbDeleteWorks, dbGetAllWorks, dbGetProject, dbPutProject, dbPutWork } from "./db";
import { makeThumb } from "./imageOps";
import { getPack, PACKS } from "./plans";
import { loadKey, storeKey } from "./pollinations";
import {
  UNTITLED,
  uid,
  type Frame,
  type Kind,
  type Lang,
  type PackId,
  type Payment,
  type Project,
  type Ratio,
  type Settings,
  type Theme,
  type Version,
  type Work,
} from "./types";

const KEY = "augen-settings";

function initialTheme(): Theme {
  const value = document.documentElement.dataset.theme;
  if (value === "dark" || value === "light") return value;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function loadSettings(): Settings {
  const theme = initialTheme();
  const lang: Lang = document.documentElement.lang === "en" ? "en" : "ru";
  const base: Settings = {
    theme,
    lang,
    name: "",
    email: "",
    credits: 0,
    payments: [],
  };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw) as Partial<Settings> & { payments?: unknown };
    return {
      theme: saved.theme === "dark" || saved.theme === "light" ? saved.theme : theme,
      lang: saved.lang === "en" || saved.lang === "ru" ? saved.lang : lang,
      name: typeof saved.name === "string" ? saved.name : "",
      email: typeof saved.email === "string" ? saved.email : "",
      credits: typeof saved.credits === "number" && saved.credits >= 0 ? saved.credits : base.credits,
      payments: loadPayments(saved.payments),
    };
  } catch {
    return base;
  }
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

function loadPayments(value: unknown): Payment[] {
  if (!Array.isArray(value)) return [];
  const rows: Payment[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Partial<Payment>;
    if (typeof row.packId !== "string" || typeof row.amount !== "number" || typeof row.tokens !== "number" || typeof row.at !== "number") continue;
    const pack = PACKS.find((item) => item.id === row.packId);
    if (!pack) continue;
    rows.push({
      id: typeof row.id === "string" ? row.id : uid(),
      at: row.at,
      packId: pack.id,
      tokens: row.tokens,
      amount: row.amount,
    });
  }
  return rows;
}

type Store = {
  ready: boolean;
  settings: Settings;
  /** Ключ Pollinations, пустая строка — не подключено. */
  apiKey: string;
  project: Project;
  works: Work[];
  setTheme: (theme: Theme) => void;
  setLang: (lang: Lang) => void;
  saveProfile: (name: string, email: string) => void;
  setApiKey: (apiKey: string) => void;
  buyPack: (id: PackId) => void;
  spend: (amount: number) => boolean;
  setTitle: (title: string) => void;
  setRatio: (ratio: Ratio) => void;
  selectVersion: (index: number) => void;
  addVersion: (frame: Frame, meta: CommitMeta) => Promise<void>;
  openWork: (work: Work) => void;
  removeWorks: (ids: string[]) => void;
};

const Ctx = createContext<Store | null>(null);

export function Provider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [apiKey, setApiKey] = useState(loadKey);
  const [project, setProject] = useState<Project>(() => emptyProject(loadSettings().lang));
  const [works, setWorks] = useState<Work[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(settings));
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.lang = settings.lang;
  }, [settings]);

  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const [storedWorks, storedProject] = await Promise.all([dbGetAllWorks(), dbGetProject()]);
        if (cancel) return;
        setWorks((current) => {
          const map = new Map<string, Work>();
          storedWorks.forEach((work) => map.set(work.id, work));
          current.forEach((work) => map.set(work.id, work));
          return [...map.values()].sort((a, b) => b.at - a.at);
        });
        if (storedProject) {
          setProject((current) => (current.versions.length > 0 ? current : storedProject));
        }
      } catch {
        /* keep the session in memory */
      } finally {
        if (!cancel) setReady(true);
      }
    })();
    return () => {
      cancel = true;
    };
  }, []);

  const api = useMemo<Store>(() => {
    const persistProject = (next: Project) => {
      setProject(next);
      void dbPutProject(next).catch(() => undefined);
    };

    return {
      ready,
      settings,
      apiKey,
      project,
      works,
      setTheme: (theme) => setSettings((current) => ({ ...current, theme })),
      setLang: (lang) => setSettings((current) => ({ ...current, lang })),
      saveProfile: (name, email) => setSettings((current) => ({ ...current, name, email })),
      setApiKey: (key) => {
        storeKey(key);
        setApiKey(key);
      },
      buyPack: (id) => {
        const pack = getPack(id);
        setSettings((current) => ({
          ...current,
          credits: current.credits + pack.tokens,
          payments: [
            { id: uid(), at: Date.now(), packId: pack.id, tokens: pack.tokens, amount: pack.price },
            ...current.payments,
          ],
        }));
      },
      spend: (amount) => {
        if (settings.credits < amount) return false;
        setSettings((current) => ({ ...current, credits: Math.max(0, current.credits - amount) }));
        return true;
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
        const versions = [...project.versions.slice(0, project.index + 1), version];
        const title =
          UNTITLED.has(project.title) && meta.prompt ? meta.prompt.slice(0, 48) : project.title;
        persistProject({ ...project, title, versions, index: versions.length - 1 });
        setWorks((current) => [version, ...current.filter((work) => work.id !== version.id)]);
        void dbPutWork(version).catch(() => undefined);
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
        void dbDeleteWorks(ids).catch(() => undefined);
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
  }, [apiKey, project, ready, settings, works]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useApp() {
  const store = useContext(Ctx);
  if (!store) throw new Error("store");
  return store;
}
