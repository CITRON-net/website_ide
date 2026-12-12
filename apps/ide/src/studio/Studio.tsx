import { useEffect, useRef, useState, type ReactNode } from "react";
import type { RunStageName } from "@klisson/browser-runtime";
import logo from "./klisson-logo.png?inline";
import { Icon, Ridge } from "./Art";
import { Source } from "./Source";
import { Coach, Results, Tool, type Step, type Tab } from "./Panels";
import { defaultLanguage, languages, translator, type Language } from "./messages";
import {
  check,
  current,
  example,
  files,
  highlight,
  input,
  source,
  type FileName,
  type Report,
} from "./lesson";
import { compiler, execute } from "./run";

function FileIcon({ name }: { name: FileName }) {
  return name === "main.c" ? (
    <span className="cIcon" aria-hidden="true">
      C
    </span>
  ) : (
    <Icon name={name === "input.txt" ? "text" : "book"} size={16} />
  );
}
function Modal({
  label,
  close,
  children,
}: {
  label: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal">{children}</div>
    </dialog>
  );
}

export function Studio() {
  const [lang, setLang] = useState<Language>(() => defaultLanguage(navigator.languages));
  const t = translator(lang);
  const hasNotices = !!document.getElementById("notices");
  const [light, setLight] = useState(false);
  const [large, setLarge] = useState(false);
  const [glow, setGlow] = useState(true);
  const [file, setFile] = useState<FileName>("main.c");
  const [code, setCode] = useState(source);
  const [data, setData] = useState(input);
  const [pos, setPos] = useState({ line: 1, col: 1 });
  const [revision, setRevision] = useState(0);
  const [runId, setRunId] = useState(0);
  const [report, setReport] = useState<Report>(example);
  const [stage, setStage] = useState<RunStageName | null>(null);
  const [tab, setTab] = useState<Tab>("checks");
  const [step, setStep] = useState<Step>(0);
  const [tree, setTree] = useState(true);
  const [folder, setFolder] = useState(true);
  const [dock, setDock] = useState(true);
  const [coach, setCoach] = useState(true);
  const [focus, setFocus] = useState(false);
  const [modal, setModal] = useState<"settings" | "commands" | "reset" | null>(null);
  const [query, setQuery] = useState("");
  const [small, setSmall] = useState(() => matchMedia("(max-width: 62rem)").matches);
  const [drawer, setDrawer] = useState<"tree" | "coach" | null>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const runtime = useRef<ReturnType<typeof compiler> | null>(null);
  const request = useRef<AbortController | null>(null);
  const visibleTree = !focus && (small ? drawer === "tree" : tree);
  const visibleCoach = !focus && coach && (!small || drawer === "coach");
  const busy = stage !== null;
  const stale = !current(report, runId, revision);
  const sample = check(report);
  const range = coach && glow && !stale && !busy ? highlight(report, step) : null;
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = languages[lang].dir;
    document.title = languages[lang].messages.title;
  }, [lang]);
  useEffect(() => {
    const mq = matchMedia("(max-width: 62rem)");
    const resize = () => {
      setSmall(mq.matches);
      setDrawer(null);
    };
    mq.addEventListener("change", resize);
    return () => {
      mq.removeEventListener("change", resize);
      request.current?.abort();
      request.current = null;
      runtime.current?.dispose();
    };
  }, []);

  function choose(name: FileName) {
    setFile(name);
    setDrawer(null);
    setModal(null);
  }
  function jump(line: number) {
    choose("main.c");
    requestAnimationFrame(() => {
      const area = text.current;
      if (!area) return;
      const start = area.value
        .split("\n")
        .slice(0, line - 1)
        .reduce((n, s) => n + s.length + 1, 0);
      area.focus();
      area.setSelectionRange(start, start);
      area.scrollTop = Math.max(
        0,
        (line - 1) * parseFloat(getComputedStyle(area).lineHeight) - area.clientHeight / 2,
      );
    });
  }
  function edit() {
    setRevision((v) => v + 1);
    setStep(0);
  }
  function toggleCoach() {
    setFocus(false);
    if (small) {
      setDrawer(visibleCoach ? null : "coach");
      setCoach(true);
    } else if (visibleCoach) disableCoach();
    else setCoach(true);
  }
  function disableCoach() {
    setCoach(false);
    setStep(0);
    setDrawer(null);
  }
  function toggleTree() {
    setFocus(false);
    if (small) setDrawer(visibleTree ? null : "tree");
    else setTree(!visibleTree);
  }
  function toggleDock() {
    setDrawer(null);
    setDock(focus || !dock);
    setFocus(false);
  }
  function showCommands() {
    setQuery("");
    setModal("commands");
  }
  function showSettings() {
    setModal("settings");
  }
  function download() {
    downloadText("main.c", code);
  }
  function downloadText(name: string, content: string) {
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
  function reset() {
    if (request.current) return;
    setCode(source);
    setData(input);
    setRevision(0);
    setRunId(0);
    setReport(example);
    setTab("checks");
    setStep(0);
    setDock(true);
    setFocus(false);
    choose("main.c");
    jump(1);
  }
  function run() {
    if (request.current) return;
    const snapshot = { run: runId + 1, revision, source: code, input: data };
    const controller = new AbortController();
    request.current = controller;
    runtime.current ??= compiler();
    setStage("toolchain");
    setStep(0);
    setRunId(snapshot.run);
    setFocus(false);
    setDrawer(null);
    setDock(true);
    setModal(null);
    void execute(runtime.current, snapshot, controller, setStage).then((next) => {
      if (request.current !== controller) return;
      request.current = null;
      setReport(next);
      setStage(null);
      setTab(
        next.diagnostics && next.status !== "exited"
          ? "diagnostics"
          : check(next)
            ? "checks"
            : "terminal",
      );
    });
  }
  function stop() {
    request.current?.abort();
  }
  const actions = [
    ...files.map((name) => ({ id: name, label: name })),
    { id: "run", label: t(busy ? "stop" : "run") },
    { id: "download", label: t("download") },
    { id: "theme", label: t("theme") },
    { id: "coach", label: t(visibleCoach ? "hide" : "help") },
    { id: "settings", label: t("settings") },
    { id: "reset", label: t("reset") },
  ] as const;
  const found = actions.filter(
    (a) =>
      !(busy && a.id === "reset") &&
      a.label.toLocaleLowerCase(lang).includes(query.trim().toLocaleLowerCase(lang)),
  );
  function invoke({ id }: (typeof actions)[number]) {
    setModal(null);
    switch (id) {
      case "run":
        if (busy) stop();
        else run();
        break;
      case "download":
        download();
        break;
      case "theme":
        setLight(!light);
        break;
      case "coach":
        toggleCoach();
        break;
      case "settings":
        showSettings();
        break;
      case "reset":
        setModal("reset");
        break;
      default:
        choose(id);
    }
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (modal || e.isComposing || e.repeat) return;
      if (e.key === "Escape") {
        setDrawer(null);
        setFocus(false);
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.key === "Enter") {
        e.preventDefault();
        if (!busy) run();
      }
      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        showCommands();
      }
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        download();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener("keydown", shortcut);
    };
  });
  const stageText = stage ? t(stage) : "";
  const status =
    stageText ||
    (stale
      ? t("old")
      : report.status === "exited"
        ? t("exit", { code: report.code ?? 0 })
        : t(report.status));
  const visiblePanel = dock && !focus;
  const toggleGlow = () => {
    setGlow(!glow);
  };
  const resetButton = (
    <button
      className="reset"
      disabled={busy}
      onClick={() => {
        setModal("reset");
      }}
    >
      <Icon name="reset" size={16} />
      {t("reset")}
    </button>
  );
  return (
    <div className={light ? "studio light" : "studio"} data-large={large}>
      <header className="toolbar">
        <h1 className="brand">
          <img src={logo} alt="" />
          Klisson
        </h1>
        <div className="context">
          <Icon name="folder" size={17} />
          {t("project")}
        </div>
        <button className="commands" onClick={showCommands} title={t("commands")}>
          <Icon name="search" size={16} />
          <span>{t("search")}</span>
          <kbd>Ctrl K</kbd>
        </button>
        <div className="tools">
          <Tool
            icon={light ? "moon" : "sun"}
            label={t("theme")}
            action={() => {
              setLight(!light);
            }}
          />
          <button className="profile" onClick={showSettings} title={t("online")}>
            <Icon name="chip" size={16} />
            C17
            <Icon name="down" size={14} />
          </button>
          <button
            aria-label={t(busy ? "stop" : "run")}
            className={busy ? "run stop" : "run"}
            onClick={busy ? stop : run}
          >
            <Icon name={busy ? "stop" : "play"} size={16} />
            {t(busy ? "stop" : "run")}
            {!busy && <kbd dir="ltr">Ctrl ↵</kbd>}
          </button>
        </div>
      </header>
      <div className="bench">
        <nav className="rail" aria-label={t("commands")}>
          <Tool icon="files" label={t("toggleFiles")} on={visibleTree} action={toggleTree} />
          <Tool icon="search" label={t("commands")} action={showCommands} />
          <Tool
            icon="book"
            label={t("guide")}
            on={file === "brief.md"}
            action={() => {
              choose("brief.md");
            }}
          />
          <Tool
            icon="orbit"
            label={t(visibleCoach ? "hide" : "help")}
            on={visibleCoach}
            action={toggleCoach}
          />
          <span className="spacer" />
          <Tool
            icon="terminalPanel"
            label={t("togglePanel")}
            on={visiblePanel}
            action={toggleDock}
          />
          <Tool icon="settings" label={t("settings")} action={showSettings} />
        </nav>
        {visibleTree && (
          <aside className="tree panel" aria-label={t("explorer")}>
            <div className="panelHead">
              {t("explorer")}
              <span className="spacer" />
              <Tool icon="panel" label={t("toggleFiles")} action={toggleTree} />
            </div>
            <button
              className="folder"
              aria-expanded={folder}
              onClick={() => {
                setFolder(!folder);
              }}
            >
              <Icon name={folder ? "down" : "right"} size={15} />
              <Icon name="folder" size={16} />
              orbit-lab
            </button>
            {folder &&
              files.map((name) => (
                <button
                  className="file"
                  key={name}
                  onClick={() => {
                    choose(name);
                  }}
                  aria-pressed={file === name}
                >
                  <FileIcon name={name} />
                  <bdi dir="ltr">{name}</bdi>
                </button>
              ))}
            <div className="outline">
              <h2>{t("outline")}</h2>
              {code
                .split("\n")
                .slice(0, 2000)
                .map((line, i) => {
                  const symbol =
                    /^(?:static\s+)?(?:int|void|double|float|char|long)\s+(\w+)\s*\(/.exec(
                      line,
                    )?.[1];
                  const macro = /^#define\s+(\w+)/.exec(line)?.[1];
                  return symbol || macro ? (
                    <button
                      key={i}
                      onClick={() => {
                        jump(i + 1);
                      }}
                    >
                      <span aria-hidden="true">{symbol ? "ƒ" : "#"}</span>
                      <bdi dir="ltr">{symbol ? `${symbol}()` : macro}</bdi>
                    </button>
                  ) : null;
                })}
            </div>
            <span className="spacer" />
            <button
              className="card"
              onClick={() => {
                choose("brief.md");
              }}
            >
              <Ridge />
              <span className="cardText">
                <small>{t("chapter")}</small>
                <b>{t("lesson")}</b>
                <span>
                  {t("brief")} <Icon name="arrow" size={15} />
                </span>
              </span>
            </button>
          </aside>
        )}
        <main className="work" hidden={small && drawer !== null} aria-label={t("editor")}>
          <div className="tabs">
            {files.map((name) => (
              <button
                key={name}
                onClick={() => {
                  choose(name);
                }}
                aria-pressed={file === name}
              >
                <FileIcon name={name} />
                {name}
                {((name === "main.c" && code !== source) ||
                  (name === "input.txt" && data !== input)) && <i className="editDot" />}
              </button>
            ))}
            <span className="spacer" />
            <Tool icon="download" label={t("download")} action={download} />
            <Tool
              icon={focus ? "fold" : "unfold"}
              label={t(focus ? "restore" : "expand")}
              action={() => {
                setFocus(!focus);
              }}
            />
          </div>
          <div className="crumb">
            <span dir="ltr">orbit-lab</span>
            <Icon name="right" size={13} />
            <FileIcon name={file} />
            {file}
            {file === "main.c" && /^int main\(/m.test(code) && (
              <>
                <Icon name="right" size={13} />
                <button
                  onClick={() => {
                    jump(code.split("\n").findIndex((l) => l.startsWith("int main(")) + 1);
                  }}
                >
                  <Icon name="braces" size={14} />
                  main()
                </button>
              </>
            )}
            <span className="spacer" />
            <span className="memory" title={t("storage")}>
              {t("temporary")}
            </span>
          </div>
          <div className="editorArea" hidden={file !== "main.c"}>
            <Source
              inputRef={text}
              value={code}
              onEdit={(v) => {
                edit();
                setCode(v);
              }}
              onCursor={(line, col) => {
                setPos({ line, col });
              }}
              range={range}
              precise={step === 3}
            />
          </div>
          {file === "input.txt" && (
            <section className="page">
              <h2>{t("sample")}</h2>
              <p>{t("prepared")}</p>
              <textarea
                dir="ltr"
                spellCheck={false}
                aria-label="input.txt"
                rows={5}
                value={data}
                onChange={(e) => {
                  edit();
                  setData(e.currentTarget.value);
                }}
              />
              <button
                className="soft"
                onClick={() => {
                  jump(1);
                }}
              >
                {t("focus")}
                <Icon name="arrow" size={16} />
              </button>
            </section>
          )}
          {file === "brief.md" && (
            <section className="page">
              <small>{t("chapter")}</small>
              <h2>{t("lesson")}</h2>
              <p>{t("description")}</p>
              <p>{t("task")}</p>
              <button
                className="soft"
                onClick={() => {
                  jump(1);
                }}
              >
                {t("focus")}
                <Icon name="arrow" size={16} />
              </button>
              {resetButton}
            </section>
          )}
          {visiblePanel && (
            <Results
              t={t}
              tab={tab}
              setTab={setTab}
              report={report}
              stale={stale}
              stage={stageText}
              close={toggleDock}
              edit={() => {
                choose("input.txt");
              }}
            />
          )}
        </main>
        {visibleCoach && (
          <Coach
            key={`${String(runId)}-${String(revision)}`}
            report={report}
            stale={stale}
            busy={busy}
            t={t}
            step={step}
            setStep={(n) => {
              setStep(n);
              if (n >= 2 && !small && highlight(report, n)) setFile("main.c");
            }}
            jump={jump}
            glow={glow}
            toggleGlow={toggleGlow}
            settings={showSettings}
            setOpen={toggleCoach}
            disable={disableCoach}
          />
        )}
      </div>
      <footer>
        <button onClick={showSettings}>
          <Icon name="chip" size={14} />
          <span>{t("target")}</span> C17
        </button>
        <span role="status">
          <i className="dot" />
          {status}
          {!stale && !busy && sample && (
            <span className="sr">{t(sample.passed ? "success" : "mismatch")}</span>
          )}
        </span>
        <span className="spacer" />
        {file === "main.c" && <span className="cursor">{t("line", pos)}</span>}
        <span className="encoding">UTF-8</span>
        <button
          onClick={() => {
            setLang(lang === "fr" ? "en" : "fr");
          }}
          title={t("language")}
        >
          {lang.toUpperCase()}
        </button>
        <button onClick={toggleCoach}>
          <Icon name="orbit" size={15} />
          {coach ? t("local") : t("muted")}
        </button>
      </footer>
      {modal && (
        <Modal
          label={t(modal)}
          close={() => {
            setModal(null);
          }}
        >
          <header>
            <h2>{t(modal)}</h2>
            <Tool
              icon="close"
              label={t("close")}
              action={() => {
                setModal(null);
              }}
            />
          </header>
          {modal === "commands" && (
            <>
              <input
                type="search"
                autoFocus
                aria-label={t("search")}
                placeholder={t("search")}
                value={query}
                onChange={(e) => {
                  setQuery(e.currentTarget.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing && found[0]) invoke(found[0]);
                }}
              />
              {found.map((a) => (
                <button
                  className="command"
                  key={a.id}
                  onClick={() => {
                    invoke(a);
                  }}
                >
                  {a.label}
                  <Icon name="right" size={16} />
                </button>
              ))}
              {!found.length && <p>{t("empty")}</p>}
            </>
          )}
          {modal === "settings" && (
            <>
              <label>
                {t("language")}
                <select
                  value={lang}
                  onChange={(e) => {
                    setLang(e.currentTarget.value as Language);
                  }}
                >
                  {Object.entries(languages).map(([id, l]) => (
                    <option key={id} value={id} lang={id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("theme")}
                <input
                  type="checkbox"
                  checked={light}
                  onChange={() => {
                    setLight(!light);
                  }}
                />
              </label>
              <label>
                {t("contrast")}
                <input
                  type="checkbox"
                  checked={large}
                  onChange={() => {
                    setLarge(!large);
                  }}
                />
              </label>
              <label>
                {t("hints")}
                <input
                  type="checkbox"
                  checked={coach}
                  onChange={() => {
                    if (coach) disableCoach();
                    else toggleCoach();
                  }}
                />
              </label>
              <label>
                {t("glow")}
                <input type="checkbox" checked={glow} disabled={!coach} onChange={toggleGlow} />
              </label>
              <p>{t("onDevice")}</p>
              <h3>{t("about")}</h3>
              <p>{t("compiler")}</p>
              <p>{t("storage")}</p>
              {hasNotices && (
                <button
                  className="link"
                  onClick={() => {
                    const data = document.getElementById("notices")?.textContent;
                    if (!data) return;
                    const notices: unknown = JSON.parse(data);
                    if (typeof notices === "string") downloadText("Klisson-notices.txt", notices);
                  }}
                >
                  <Icon name="download" size={16} />
                  {t("notices")}
                </button>
              )}
              <div className="actions">
                {resetButton}
                <button className="soft" onClick={download}>
                  {t("download")}
                </button>
              </div>
            </>
          )}
          {modal === "reset" && (
            <>
              <p>{t("confirm")}</p>
              <div className="actions">
                <button
                  onClick={() => {
                    setModal(null);
                  }}
                >
                  {t("back")}
                </button>
                <button className="soft" onClick={reset}>
                  {t("reset")}
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
