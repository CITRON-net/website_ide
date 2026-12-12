import { useState } from "react";
import { Icon, Probe, type SymbolName } from "./Art";
import { check, highlight, readings, topicFor, type Report } from "./lesson";
import type { Translate } from "./messages";

export function Tool({
  icon,
  label,
  action,
  on = false,
}: {
  icon: SymbolName;
  label: string;
  action: () => void;
  on?: boolean;
}) {
  return (
    <button aria-label={label} title={label} className={on ? "tool on" : "tool"} onClick={action}>
      <Icon name={icon} />
    </button>
  );
}

function Trace({ values, t, close }: { values: number[]; t: Translate; close: () => void }) {
  const [votes, setVotes] = useState<boolean[]>([]);
  const n = votes.length;
  return (
    <div className="trace">
      <button className="link" onClick={close}>
        <Icon name="left" size={15} />
        {t("back")}
      </button>
      <div className="values" dir="ltr">
        {values.map((v, i) => (
          <span className={i === n ? "chosen" : ""} key={i}>
            {v}
          </span>
        ))}
      </div>
      <div aria-live="polite">
        {n < values.length ? (
          <>
            <small>{t("reading", { i: n + 1 })}</small>
            <h2>{t("tracePrompt")}</h2>
            <div className="actions">
              {[true, false].map((flag) => (
                <button
                  className="soft"
                  key={String(flag)}
                  onClick={() => {
                    setVotes([...votes, flag]);
                  }}
                >
                  {t(flag ? "yes" : "no")}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <p>{t("counted", { n: votes.filter(Boolean).length })}</p>
            <button
              className="link"
              onClick={() => {
                setVotes([]);
              }}
            >
              <Icon name="reset" size={15} />
              {t("again")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export type Step = 0 | 1 | 2 | 3;
type CoachProps = {
  t: Translate;
  report: Report;
  stale: boolean;
  busy: boolean;
  step: Step;
  setStep: (s: Step) => void;
  jump: (line: number) => void;
  setOpen: () => void;
  disable: () => void;
  settings: () => void;
  glow: boolean;
  toggleGlow: () => void;
};
export function Coach({
  t,
  report,
  stale,
  busy,
  step,
  setStep,
  jump,
  setOpen,
  disable,
  settings,
  glow,
  toggleGlow,
}: CoachProps) {
  const [tracing, setTracing] = useState(false);
  const active = !busy && !stale;
  const topic = active ? topicFor(report) : null;
  const sample = active ? check(report) : null;
  const passed = sample?.passed === true;
  const range = topic ? highlight(report, step) : null;
  const message = busy
    ? t("waiting")
    : stale
      ? t("oldHelp")
      : passed
        ? t("doneHelp")
        : !topic
          ? t("review")
          : step === 0
            ? t("invitation")
            : t(`${topic}${step === 1 ? "1" : step === 2 ? "2" : "3"}`);
  const title = busy
    ? t("running")
    : stale
      ? t("pending")
      : passed
        ? t("done")
        : !topic
          ? t("noHint")
          : t("invite");
  return (
    <aside className="coach panel" aria-label={t("companion")}>
      <header className="panelHead">
        <Icon name="orbit" />
        {t("companion")}
        <span className="spacer" />
        <Tool icon="sliders" label={t("label")} action={settings} />
        <Tool icon="close" label={t("hide")} action={setOpen} />
      </header>
      <div className="coachScroll">
        <div className="sky">
          <Probe happy={passed} />
        </div>
        <div className="identity">
          <b>Kip</b>
          <span>
            <i className="dot" />
            {t("offline")}
          </span>
        </div>
        <div className="coaching">
          {tracing && sample ? (
            <Trace
              values={sample.values}
              t={t}
              close={() => {
                setTracing(false);
              }}
            />
          ) : (
            <>
              <div aria-live="polite">
                {topic && step > 0 ? (
                  <div className="progress">
                    {t("hint", { n: step })}
                    <div>
                      {[1, 2, 3].map((n) => (
                        <i key={n} className={step >= n ? "filled" : ""} />
                      ))}
                    </div>
                  </div>
                ) : (
                  <h2>{title}</h2>
                )}
                <p>{message}</p>
                {range && (
                  <button
                    className="tag"
                    onClick={() => {
                      jump(range.line);
                    }}
                  >
                    <Icon name="target" size={15} />
                    {t("location", { line: range.line })}
                  </button>
                )}
              </div>
              {topic && (
                <div className="actions">
                  {step > 0 && (
                    <Tool
                      icon="left"
                      label={t("previous")}
                      action={() => {
                        setStep(step === 3 ? 2 : step === 2 ? 1 : 0);
                      }}
                    />
                  )}
                  <button
                    className="soft"
                    onClick={() => {
                      if (step === 3) jump(range?.line ?? 1);
                      else setStep(step === 0 ? 1 : step === 1 ? 2 : 3);
                    }}
                  >
                    {t(step === 0 ? "first" : step === 3 ? "focus" : "next")}
                    <Icon name="arrow" size={16} />
                  </button>
                </div>
              )}
              {sample && !passed && (
                <button
                  className="link traceBtn"
                  onClick={() => {
                    setTracing(true);
                  }}
                >
                  <Icon name="list" size={16} />
                  {t("trace")}
                </button>
              )}
            </>
          )}
        </div>
      </div>
      <div className="coachFoot">
        <label>
          <input type="checkbox" checked={glow} onChange={toggleGlow} />
          {t("glow")}
        </label>
        <span className="spacer" />
        <Tool label={t("turnOff")} icon="power" action={disable} />
      </div>
    </aside>
  );
}

export type Tab = "checks" | "terminal" | "diagnostics";
type ResultsProps = {
  report: Report;
  stale: boolean;
  tab: Tab;
  setTab: (t: Tab) => void;
  t: Translate;
  stage: string;
  close: () => void;
  edit: () => void;
};
export function Results({ report, stale, tab, setTab, t, stage, close, edit }: ResultsProps) {
  const sample = check(report);
  const raw = report.stdout.trim();
  const code = report.code;
  const state =
    code !== undefined ? t("exit", { code }) : report.status === "exited" ? "" : t(report.status);
  const run = report.snapshot.run;
  const tabs = { checks: "check", terminal: "terminal", diagnostics: "warn" } as const;
  return (
    <section className="results" aria-label={t("panel")}>
      <div className="resultBar">
        {(Object.keys(tabs) as Tab[]).map((id) => (
          <button
            key={id}
            onClick={() => {
              setTab(id);
            }}
            aria-pressed={tab === id}
          >
            <Icon name={tabs[id]} size={15} />
            {t(id)}
            {!stage &&
              !stale &&
              ((id === "diagnostics" && report.diagnostics) ||
                (id === "checks" && sample && !sample.passed)) && <i className="alert" />}
          </button>
        ))}
        <span className="spacer" />
        <span className="runMeta">
          {stage || (stale ? t("old") : run === 0 ? t("example") : t("runLabel", { id: run }))}
        </span>
        <Tool icon="down" label={t("togglePanel")} action={close} />
      </div>
      <div className="resultBody" tabIndex={0} role="region" aria-label={t(tab)}>
        {stage ? (
          <p className="working">{stage}</p>
        ) : (
          <>
            {stale && <p className="caution">{t("oldHelp")}</p>}
            {tab === "checks" && (
              <>
                {sample ? (
                  <>
                    <div className="goal">{t("goal")}</div>
                    <div className="sample">
                      <div className="in">
                        <button className="inputLabel" title={t("goInput")} onClick={edit}>
                          {t("sample")}
                          <Icon name="right" size={14} />
                        </button>
                        <div className="values" dir="ltr">
                          {sample.values.map((n, i) => (
                            <span key={i}>{n}</span>
                          ))}
                        </div>
                      </div>
                      <div className="reading">
                        <small>{t("expected")}</small>
                        <b>{sample.expected}</b>
                      </div>
                      <div className="reading">
                        <small>{t("actual")}</small>
                        <b dir="ltr" className={sample.passed ? "green" : "peach"}>
                          {raw.slice(0, 10) || "—"}
                          {raw.length > 10 ? "…" : ""}
                        </b>
                      </div>
                      <strong className={sample.passed ? "verdict green" : "verdict peach"}>
                        <Icon name={sample.passed ? "check" : "warn"} size={16} />
                        {t(sample.passed ? "match" : "miss")}
                      </strong>
                    </div>
                  </>
                ) : (
                  <p>
                    {state} · {readings(report.snapshot.input) ? t("noCheck") : t("invalid")}
                  </p>
                )}
              </>
            )}
            {tab === "terminal" && (
              <div className="streams">
                <div>
                  <small>{t("stdout")}</small>
                  <pre dir="ltr">{report.stdout || t("noText")}</pre>
                </div>
                <div>
                  <small>{t("stderr")}</small>
                  <pre dir="ltr" className="peach">
                    {report.stderr || t("noText")}
                  </pre>
                </div>
                <span>{state}</span>
              </div>
            )}
            {tab === "diagnostics" && <pre dir="ltr">{report.diagnostics || t("none")}</pre>}
            {report.cut && <p className="caution">{t("cut")}</p>}
          </>
        )}
      </div>
    </section>
  );
}
