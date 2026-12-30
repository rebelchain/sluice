// Runs a real page component without a browser, so that its effects can be run and its buttons
// pressed. The hooks it uses are replaced by ones that keep their state between renders; the
// wallet is replaced by one that is not connected.
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

export interface PageHooks {
  values: unknown[];
  next: number;
  effects: Array<() => unknown>;
}

export function pageReact(react: typeof import("react"), store: PageHooks) {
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
    useMemo: <T,>(make: () => T) => make(),
    useEffect: (effect: () => unknown) => {
      store.effects.push(effect);
    },
  };
}

export const noWallet = {
  useWallet: () => ({ address: null, connect: async () => null, signTransaction: async () => "" }),
};

export type PageElement = ReactElement<Record<string, unknown> & { children?: ReactNode }>;

function find(node: ReactNode, match: (element: PageElement) => boolean): PageElement | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = find(child, match);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<PageElement["props"]>(node)) return null;
  return match(node) ? node : find(node.props.children, match);
}

export function openPage<P>(store: PageHooks, Page: (props: P) => ReactNode, props: P) {
  store.values.length = 0;
  const tree = () => {
    store.next = 0;
    store.effects.length = 0;
    return Page(props);
  };
  return {
    html: () => renderToStaticMarkup(tree()),
    find: (match: (element: PageElement) => boolean) => find(tree(), match),
    /** Runs the effects of one element of the page, as React would once it is mounted. */
    mount(element: PageElement) {
      store.effects.length = 0;
      (element.type as (p: unknown) => unknown)(element.props);
      for (const effect of store.effects.splice(0)) effect();
    },
  };
}
