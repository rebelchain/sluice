// Runs the real JudgeTourClient without a browser, so that its buttons can be pressed. Only the
// two React hooks it uses are replaced, by ones that keep their state between renders.
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { vi } from "vitest";
import { elementByTestId, visibleText } from "./helpers";

export interface HookStore {
  values: unknown[];
  next: number;
}

export function statefulReact(react: typeof import("react"), store: HookStore) {
  return {
    ...react,
    useState: (initial: unknown) => {
      const slot = store.next++;
      if (!(slot in store.values)) {
        store.values[slot] = typeof initial === "function" ? initial() : initial;
      }
      const set = (next: unknown) => {
        store.values[slot] = typeof next === "function" ? next(store.values[slot]) : next;
      };
      return [store.values[slot], set];
    },
    useCallback: <T,>(callback: T) => callback,
  };
}

type Props = Record<string, unknown> & { children?: ReactNode };

function find(node: ReactNode, match: (element: ReactElement<Props>) => boolean): ReactElement<Props> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = find(child, match);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<Props>(node)) return null;
  return match(node) ? node : find(node.props.children, match);
}

/** The /judge page as the server would first render it, on the network the test has set up. */
export async function openJudgeTour(store: HookStore) {
  store.values.length = 0;
  const { readExitBoardSnapshot } = await import("@/lib/stellar");
  const initialSnapshot = await readExitBoardSnapshot(1000);
  const { JudgeTourClient } = await import("@/components/JudgeTourClient");
  const tree = () => {
    store.next = 0;
    return JudgeTourClient({ initialSnapshot });
  };
  const html = () => renderToStaticMarkup(tree());

  /** Presses without waiting for the work the press starts. */
  function click(match: (element: ReactElement<Props>) => boolean) {
    const button = find(tree(), match);
    if (!button) throw new Error("button not found");
    (button.props.onClick as (event: { stopPropagation(): void }) => void)({ stopPropagation() {} });
  }

  async function press(match: (element: ReactElement<Props>) => boolean) {
    click(match);
    await vi.waitFor(() => {
      if (/Syncing…|Executing Stage/.test(html())) throw new Error("still busy");
    });
  }

  const byTestId = (testId: string) => (el: ReactElement<Props>) => el.props["data-testid"] === testId;

  return {
    html,
    select: (stage: "01" | "02" | "03" | "04") => click(byTestId(`judge-stage-${stage}`)),
    /** Presses the run button of the selected stage and returns while it is still running. */
    start: (stage: "01" | "02" | "03" | "04") => click(byTestId(`judge-run-btn-${stage}`)),
    text: () => visibleText(html()),
    part: (testId: string) => elementByTestId(html(), testId),
    partText: (testId: string) => visibleText(elementByTestId(html(), testId)).trim(),
    run: async (stage: "01" | "02" | "03" | "04") => {
      const runButton = (el: ReactElement<Props>) => el.props["data-testid"] === `judge-run-btn-${stage}`;
      // Only the selected stage and the one after it have a button; otherwise select first.
      if (!find(tree(), runButton)) {
        await press((el) => el.props["data-testid"] === `judge-stage-${stage}`);
      }
      await press(runButton);
    },
    sync: () =>
      press((el) => el.type === "button" && renderToStaticMarkup(el).includes("Sync Live State")),
  };
}
