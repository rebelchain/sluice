import type { CSSProperties } from "react";

/** A heading set line by line, so that each line can rise into view on its own. */
export function Lines({ lines, delays }: { lines: React.ReactNode[]; delays?: number[] }) {
  return lines.map((line, i) => (
    <span key={i}>
      {i > 0 && " "}
      <span className="sl-line">
        <span style={delays && ({ "--d": `${delays[i]}ms` } as CSSProperties)}>{line}</span>
      </span>
    </span>
  ));
}
