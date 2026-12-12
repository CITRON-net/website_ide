import { useRef, type RefObject } from "react";
import type { highlight } from "./lesson";

// A paint layer over ordinary selection, IME and undo. Limited to the study.
// No HTML injection and no syntax-based decisions about correctness.
const token =
  /(\/\/.*|"(?:\\.|[^"\\])*"|<stdio\.h>|#\w+|\b(?:int|void|if|for|return|while|char|const|float|double|long|unsigned|else|break|struct|size_t)\b|\b[A-Z_][\w]*\b|\b\d+\b|\b\w+(?=\()|[=<>!+&%-]+)/g;
function color(text: string) {
  if (text.startsWith("//")) return "comment";
  if (text.startsWith('"') || text.includes(".h>")) return "str";
  if (/^\d|^[A-Z_]/.test(text)) return "num";
  if (/^[=<>!+&%-]/.test(text)) return "op";
  if (
    text === "main" ||
    !/^(?:#|int|void|if|for|return|while|char|const|float|double|long|unsigned|else|break|struct|size_t)/.test(
      text,
    )
  )
    return "fn";
  return "kw";
}
function paint(line: string) {
  return line.split(token).map((part, i) =>
    i % 2 ? (
      <span className={color(part)} key={i}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}
type Props = {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onEdit: (text: string) => void;
  onCursor: (row: number, col: number) => void;
  range: ReturnType<typeof highlight>;
  precise: boolean;
};
export function Source({ inputRef, value, onEdit, onCursor, range, precise }: Props) {
  const ink = useRef<HTMLPreElement>(null);
  const numbers = useRef<HTMLDivElement>(null);
  const lines = value.split("\n", 1501);
  const plain = lines.length > 1500 || value.length > 64000;
  function sync(area: HTMLTextAreaElement) {
    if (ink.current)
      ink.current.style.transform = `translate(${String(-area.scrollLeft)}px, ${String(-area.scrollTop)}px)`;
    if (numbers.current)
      numbers.current.style.transform = `translateY(${String(-area.scrollTop)}px)`;
  }
  return (
    <div dir="ltr" className={plain ? "source plain" : "source"}>
      <div className="margin" aria-hidden="true">
        <div ref={numbers}>
          {!plain &&
            lines.map((_, i) => (
              <div className={range?.line === i + 1 ? "lit" : ""} key={i}>
                {i + 1}
              </div>
            ))}
        </div>
      </div>
      <div className="layers">
        <pre aria-hidden="true" ref={ink}>
          {!plain &&
            lines.map((line, i) => {
              const lit = i + 1 === range?.line;
              const at = range?.at ?? 0;
              const end = at + (range?.length ?? 0);
              return (
                <span className={lit ? "row lit" : "row"} key={i}>
                  {lit && precise && end > at ? (
                    <>
                      {paint(line.slice(0, at))}
                      <mark>{paint(line.slice(at, end))}</mark>
                      {paint(line.slice(end))}
                    </>
                  ) : (
                    paint(line)
                  )}
                  {"\n"}
                </span>
              );
            })}
        </pre>
        <textarea
          aria-label="main.c"
          ref={inputRef}
          value={value}
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          wrap="off"
          onScroll={(e) => {
            sync(e.currentTarget);
          }}
          onChange={(e) => {
            onEdit(e.currentTarget.value);
            sync(e.currentTarget);
          }}
          onSelect={(e) => {
            const area = e.currentTarget;
            const before = area.value.slice(0, area.selectionStart);
            onCursor(before.split("\n").length, before.length - before.lastIndexOf("\n"));
          }}
        />
      </div>
    </div>
  );
}
