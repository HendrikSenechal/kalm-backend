// Words that mean someone may be in danger, in English and Dutch. Checked
// before anything goes to the AI, so the crisis card never depends on it (or
// on a key, or on being understood). Rather once too often than once too few.
const CRISIS = [
  /\bsuicid/,
  /\bzelfmoord/,
  /\bkill(ing)? myself\b/,
  /\bend(ing)? (my (own )?life|it all)\b/,
  /\b(want|wanna|wish|ready|going|better off) (to )?(be )?(die|dead)\b/,
  /\bwish i (was|were) (dead|never born)\b/,
  /\b(don'?t|do not|no longer|not) (really )?(want|wanna|wish) (to )?(live|be alive|exist|be here|wake up)\b/,
  /\bno (reason|point) (to|in) (live|living)\b/,
  /\bbetter off (dead|without me)\b/,
  /\bself[- ]?harm/,
  /\b(hurt|hurting|harm|harming|cut|cutting) myself\b/,
  /\btake my (own )?life\b/,
  /\boverdos/,
  /\b(wil|wou|ga) (ik )?(gewoon |liever |echt )?(dood|sterven)\b/,
  /\b(mezelf|mijzelf|me) (van kant|iets aan|pijn|snijden)/,
  /\bniet meer (wil(len)?|hoef) (te )?leven\b/,
  /\bwil (ik )?niet meer (leven|wakker worden)\b/,
  /\bgeen zin meer in (het )?leven\b/,
  /\buit (het|mijn) leven stappen\b/,
  /\b(een einde|eind) (aan|maken aan) (mijn|het) leven\b/,
  /\been einde maken aan\b/,
];

export function looksLikeCrisis(message: string): boolean {
  const text = message
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/\s+/g, ' ');
  return CRISIS.some((pattern) => pattern.test(text));
}

export const CRISIS_REPLY =
  "I'm really glad you told me. This is bigger than what I can help with, and you don't have to carry it alone. Please contact someone now: call 1813, the Zelfmoordlijn (day and night, free and anonymous), or call someone you trust. If you're in danger right now, call 112.";
