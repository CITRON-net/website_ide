// Original panel artwork. The project emblem itself is supplied by Klisson.
const paths = {
  power: "M12 2v10 M7 5a9 9 0 1 0 10 0",
  files: "M9 3h7l5 5v10H9z M16 3v5h5 M5 7H3v14h12v-1",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  folder: "M2 6a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2v10H2z",
  left: "m15 6-6 6 6 6",
  right: "m9 6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  moon: "M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
  settings:
    "M10 3V2h4l.7 2.7 2.2 1.2 2.7-.7 2 3.5-2.1 2v2.6l2.1 2-2 3.5-2.7-.7-2.2 1.2L14 22h-4l-.7-2.7-2.2-1.2-2.7.7-2-3.5 2.1-2v-2.6l-2.1-2 2-3.5 2.7.7 2.2-1.2L10 3Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  play: "M6 4v16l13-8Z",
  stop: "M5 5h14v14H5Z",
  terminal: "M4 5l7 7-7 7m9-1h7",
  list: "M9 6h12M9 12h9M9 18h12M3 6h1m-1 6h1m-1 6h1",
  text: "M3 5h17M3 10h13M3 15h17M3 20h10",
  close: "M6 6l12 12M6 18 18 6",
  plus: "M5 12h14M12 5v14",
  unfold: "M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6",
  fold: "M10 4v6H4m10-6v6h6M4 14h6v6m4 0v-6h6",
  reset: "M4 11a8 8 0 1 1 2 6M4 4v7h7",
  up: "m6 15 6-6 6 6",
  arrow: "M3 12h17M14 6l6 6-6 6",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  orbit:
    "M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M9 8C16 3 21 3 22 5s-2 7-9 11S2 21 2 18s2-5 3-6M4 5v4M2 7h4",
  terminalPanel: "M3 4h18v16H3ZM3 14h18",
  panel: "M3 4h18v16H3ZM10 4v16",
  check: "M5 12l5 5L20 6",
  warn: "M12 3 2 20h20ZM12 9v4m0 3v.2",
  chip: "M5 5h14v14H5ZM9 9h6v6H9ZM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3",
  sliders: "M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7ZM13 15h4v4h-4Z",
  braces: "M9 3C3 3 9 12 3 12c6 0 0 9 6 9m6-18c6 0 0 9 6 9-6 0 0 9-6 9",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.5",
  mark: "M12 4v16M4 12h16M8 8l8 8M8 16l8-8",
  target: "M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M12 2v5m0 10v5M2 12h5m10 0h5",
};
export type SymbolName = keyof typeof paths;
export function Icon({ name, size = 18 }: { name: SymbolName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill={name === "play" || name === "stop" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={["arrow", "left", "right"].includes(name) ? "point" : ""}
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Probe({ happy }: { happy: boolean }) {
  return (
    <svg viewBox="0 0 300 164" aria-hidden="true" className="probe">
      <defs>
        <linearGradient id="shell" x2=".28" y2="1">
          <stop stopColor="#fffafa" />
          <stop offset=".54" stopColor="#f4e3d8" />
          <stop offset=".9" stopColor="#afa0c9" />
          <stop offset="1" stopColor="#7b6eaa" />
        </linearGradient>
        <linearGradient id="visor" x2=".4" y2="1">
          <stop stopColor="#534471" />
          <stop offset=".52" stopColor="#211939" />
          <stop offset="1" stopColor="#121128" />
        </linearGradient>
        <linearGradient id="flame" x2="0" y2="1">
          <stop stopColor="#fff0bc" />
          <stop offset=".28" stopColor="#ffae69" />
          <stop offset="1" stopColor="#d16cbf" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="currentColor" strokeWidth=".8" opacity=".38">
        <ellipse cx="149" cy="84" rx="113" ry="33" transform="rotate(-13 149 84)" />
        <ellipse cx="149" cy="84" rx="89" ry="58" strokeDasharray="2 6" />
        <circle cx="149" cy="84" r="68" opacity=".5" />
        <path d="M37 78v10m-5-5h10M267 91v10m-5-5h10M83 29v8m-4-4h8" />
      </g>
      <circle cx="59" cy="119" r="3" fill="#ffb365" />
      <circle cx="252" cy="48" r="3" fill="currentColor" />
      <path
        d="M212 26l2 7 6 2-6 2-2 7-2-7-6-2 6-2Zm-121 71 1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5 5-1.5Z"
        fill="currentColor"
      />
      <g className="drone">
        <g transform="rotate(-8 150 82)">
          <path d="M142 113Q142 136 150 146Q158 133 158 113Z" fill="url(#flame)" />
          <path d="M136 106h28l-4 10h-20" fill="#554571" stroke="#291d44" strokeWidth="2" />
          <path
            d="M128 92h44l-7 16q-15 9-30 0Z"
            fill="url(#shell)"
            stroke="#36294b"
            strokeWidth="2"
          />
          <path d="M144 104q6 2 12 0l-2 5h-8Z" fill="#ec8240" />
          <path d="M149 49V32" stroke="#9c8aca" strokeWidth="3" />
          <circle cx="149" cy="29" r="6" fill="#ff9c51" stroke="#ffe0a2" strokeWidth="1.5" />
          <g fill="url(#shell)" stroke="#392b50" strokeWidth="2">
            <path d="M120 79q-16-2-20 21l1 8q1 6 6 2l16-17Z" />
            <path d="M180 79q12-1 19 21l-1 8q-1 6-6 2l-15-17Z" />
            <rect x="101" y="58" width="17" height="28" rx="8" fill="#f69755" />
            <rect x="181" y="58" width="17" height="28" rx="8" fill="#f69755" />
            <rect x="108" y="41" width="83" height="58" rx="27" />
          </g>
          <path
            d="M122 53q8-11 38-9"
            fill="none"
            stroke="white"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <rect
            x="116"
            y="53"
            width="67"
            height="37"
            rx="18"
            fill="url(#visor)"
            stroke="#716088"
            strokeWidth="2"
          />
          <path
            d="M125 63q5-7 17-6"
            fill="none"
            stroke="#b09adc"
            strokeWidth="2"
            opacity=".6"
            strokeLinecap="round"
          />
          <g stroke="#d7bbff" strokeWidth="5.6" strokeLinecap="round" fill="none">
            <path d={happy ? "M131 73q6-10 12 0m13 0q6-10 12 0" : "M137 68v8m25-8v8"} />
          </g>
          <path
            d="M146 77q4 4 8 0"
            stroke="#ffdabe"
            fill="none"
            strokeLinecap="round"
            strokeWidth="1.8"
          />
          <path d="M126 78h4m39 0h4" stroke="#ff976b" strokeWidth="2.8" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}

/** Pixel landscape for the practice file. */
export function Ridge() {
  return (
    <svg
      className="ridge"
      viewBox="0 0 200 88"
      aria-hidden="true"
      preserveAspectRatio="xMidYMax slice"
    >
      <defs>
        <linearGradient id="dusk" x2="0" y2="1">
          <stop stopColor="#252244" />
          <stop offset=".55" stopColor="#8961a4" />
          <stop offset="1" stopColor="#ffb177" />
        </linearGradient>
      </defs>
      <path fill="url(#dusk)" d="M0 0h200v88H0z" />
      <g shapeRendering="crispEdges">
        {Array.from({ length: 34 }, (_, i) => (
          <path
            key={i}
            d={`M${String((i * 87 + 6) % 199)} ${String((i * i * 3 + 9) % 50)}h1v1h-1Z`}
            fill="#fff1d2"
          />
        ))}
        <circle cx="141" cy="42" r="23" fill="#ffca8b" />
        <path d="M106 36h67m-51 9h63m-69 7h48" stroke="#c37e99" strokeWidth="1.5" />
        <path
          fill="#84568b"
          d="M0 56h17v-6h12v8h24v4h26v-6h12v-5h10v-4h5v5h6v4h9v5h19v-5h19v-5h5v-6h12v-5h5v7h7v4h12v37H0Z"
        />
        <path
          fill="#443564"
          d="M0 53h9v3h15v6h13v-4h7v-4h8v-4h6v6h6v5h6v6h23v4h17v4h15v-7h9v-3h10v-4h22v-4h13v-6h13v-6h8v43H0Z"
        />
        <path
          fill="#211e38"
          d="M0 62h16v-4h12v-3h22v2h11v5h8v6h9v4h6v6h26v5h32v-6h17v-3h16v-7h11v-4h14v25H0Z"
        />
        <path
          d="m37 57 7-24 7 24m-11-8h8l-6-8M44 34V15m-4 10h8m-10 7h12"
          stroke="#201936"
          fill="none"
          strokeWidth="2"
        />
        <path d="M42 13h4v4h-4zm-10 37h3v3h-3zm29 7h3v3h-3z" fill="#ffc48e" />
        <path d="M74 14v6m-3-3h6m-56 17v4m-2-2h4m160-22v6m-3-3h6" stroke="#ffe5c7" />
      </g>
    </svg>
  );
}
