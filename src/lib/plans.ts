// Plans and credits. Pure data, so the website, the app and the server all read the same numbers.
// Everything that costs us money costs credits; each plan gives a number of credits every month.

export type PlanId = "free" | "starter" | "pro" | "studio";
export const PLAN_IDS: PlanId[] = ["free", "starter", "pro", "studio"];

/** Older plan names saved in the database before credits. */
export function normalizePlan(p: string | null | undefined): PlanId {
  if (p === "starter" || p === "pro" || p === "studio") return p;
  if (p === "pro_avatar") return "pro";
  if (p === "team") return "studio";
  return "free";
}

export type Plan = {
  name: string;
  priceUsd: number;        // per month, in US dollars
  credits: number;         // fresh every month; unused monthly credits don't roll over
  accounts: number;        // social accounts that can post automatically (0 = copy and post by hand)
  watermark: boolean;      // small watermark on videos
  blurb: string;
  items: string[];
  featured?: boolean;
};

export const PLANS: Record<PlanId, Plan> = {
  free: {
    name: "Free", priceUsd: 0, credits: 60, accounts: 0, watermark: true,
    blurb: "Try every tool",
    items: ["60 credits every month", "About 7 posts, or 1 video and 4 posts", "Copy and post by hand", "Small watermark on videos"],
  },
  starter: {
    name: "Starter", priceUsd: 15, credits: 500, accounts: 0, watermark: false,
    blurb: "Post every day",
    items: ["500 credits every month", "About 60 posts, or 20 videos", "Copy and post by hand", "No watermark"],
  },
  pro: {
    name: "Pro", priceUsd: 29, credits: 1500, accounts: 2, watermark: false, featured: true,
    blurb: "For a real personal brand",
    items: ["1,500 credits every month", "About 180 posts, or 60 videos", "Auto-post to 2 accounts", "Long video into clips"],
  },
  studio: {
    name: "Studio", priceUsd: 49, credits: 4000, accounts: 5, watermark: false,
    blurb: "For agencies and heavy creators",
    items: ["4,000 credits every month", "About 500 posts, or 160 videos", "Auto-post to 5 accounts", "First to get new features"],
  },
};

export type CreditAction =
  | "ideas" | "post" | "post_basic" | "carousel" | "quote" | "rewrite" | "chat" | "voice" | "mine"
  | "video" | "clips" | "reedit" | "publish";

/** What each action costs, in credits. Shown to users in Settings and on the website. */
export const CREDIT_COST: Record<CreditAction, number> = {
  ideas: 10,       // a fresh batch of ideas (AI)
  post: 8,         // text post, thread or video script written by AI
  post_basic: 1,   // the same, made from a template while AI is off
  carousel: 12,    // carousel slides + caption
  quote: 1,        // quote card
  rewrite: 4,      // "make it shorter", "add a story": AI edit of a draft or slides
  chat: 4,         // one answer from Pip (AI)
  voice: 5,        // reading your past posts to learn your voice
  mine: 20,        // ideas pulled out of a long document or transcript
  video: 25,       // one edited video from a short recording or a few clips
  clips: 60,       // a long video (podcast, talk) cut into several clips
  reedit: 5,       // changing a finished video (chat edit or edit by text)
  publish: 2,      // posting to one social account
};

export const CREDIT_LABEL: Record<CreditAction, string> = {
  ideas: "A batch of ideas", post: "Text post, thread or script", post_basic: "Post from a template (AI off)",
  carousel: "Carousel", quote: "Quote card", rewrite: "AI edit of a draft", chat: "Answer from Pip",
  voice: "Learn your voice", mine: "Ideas from a long document", video: "Edited video",
  clips: "Long video into clips", reedit: "Change a finished video", publish: "Post to one account",
};

/** Shown in this order in price lists. post_basic is an internal fallback, not listed. */
export const CREDIT_LIST: CreditAction[] = ["post", "carousel", "ideas", "chat", "rewrite", "quote", "video", "clips", "reedit", "publish"];

/** Extra credits to buy once payments are switched on. They never expire.
 *  About 3 cents a credit, like Starter, so a plan stays the better deal. */
export const TOPUPS = [
  { credits: 300, priceUsd: 9 },
  { credits: 1000, priceUsd: 25 },
];

export const fmtInr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
export const fmtUsd = (n: number) => `$${n.toLocaleString("en-US")}`;
