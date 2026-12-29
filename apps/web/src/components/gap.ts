/** The contracts keep the gap between the two sources as a whole number: 0 means below 1. */
export const formatGap = (bps: number) => (bps < 1 ? "under 1 bps" : `${bps} bps`);
