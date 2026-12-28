import { vi } from "vitest";

/** The JSON-RPC client of the Stellar SDK sends every request through fetch. */
export function cutNetwork() {
  const fetchSpy = vi.fn(async () => {
    throw new Error("network is off in this test");
  });
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

/** The flag is read when a module loads, so every test starts from fresh modules. */
export function setDemoFlag(value: "1" | undefined) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_DEMO_SEED", value);
}

/** Text a visitor can read, without tags. */
export function visibleText(html: string): string {
  return html
    .replace(/<!--.*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}
