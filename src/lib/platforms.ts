// Platform facts shared by server and browser code.
export const PLATFORMS: Record<string, { label: string; needsMedia: boolean; maxText: number }> = {
  linkedin: { label: "LinkedIn", needsMedia: false, maxText: 3000 },
  instagram: { label: "Instagram", needsMedia: true, maxText: 2200 },
  twitter: { label: "X", needsMedia: false, maxText: 280 },
  youtube: { label: "YouTube", needsMedia: true, maxText: 5000 },
  tiktok: { label: "TikTok", needsMedia: true, maxText: 2200 },
  threads: { label: "Threads", needsMedia: false, maxText: 500 },
  facebook: { label: "Facebook", needsMedia: false, maxText: 60000 },
};

/** Which platforms each kind of draft suits, in order of preference. */
export const SUITS: Record<string, string[]> = {
  linkedin: ["linkedin", "threads", "facebook"],
  x: ["twitter", "threads"],
  thread: ["twitter"],
  instagram: ["instagram"],
  carousel: ["linkedin", "instagram"],
  quote: ["instagram", "linkedin", "twitter", "threads", "facebook"],
  script: ["instagram", "youtube", "linkedin", "tiktok"],
  video: ["instagram", "youtube", "linkedin", "tiktok"],
};

/** Accounts a draft goes to by default: the ones whose platform suits the format. */
export function defaultTargets(kind: string, accounts: { id: string; platform: string; active: boolean }[]) {
  const suits = SUITS[kind] ?? [];
  const many = kind === "carousel" || kind === "script" || kind === "video";
  return accounts.filter((a) => a.active && (many ? suits.includes(a.platform) : a.platform === suits[0])).map((a) => a.id);
}
