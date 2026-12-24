/*
 * Catches abuse that is clear from the words alone, before the AI is asked and when it is away.
 * It must never catch ordinary cricket talk, so anything that depends on context is left to the AI.
 */

/** Blocked wherever they appear as a word. English, then Hindi in Latin letters, then Devanagari. */
const WORDS = `
  nigger nigga faggot fag retard tranny paki kike spic cunt whore slut motherfucker
  cocksucker blowjob dickpic porn porno kys rapist
  madarchod madarchodo maderchod madarjaat behenchod bhenchod behnchod bhanchod benchod bhosdike
  bhosdika bhosadike bhosdiwale bhosda chutiya chutiye chutiyo chutia chutiyapa gandu gaandu lauda
  lavda lawda loda lund randi randwa harami haramkhor haramzada haramzade kutte kamina kamine
  katua katue katwa bhangi chinki
  मादरचोद बहनचोद भेनचोद भोसडीके भोसड़ीके चूतिया चुतिया गांडू गाँडू लौड़ा लंड रंडी हरामी हरामखोर
  हरामजादा कुत्ते कमीना कमीने कटुआ
`;

const YOU = "(?:you|u|ur|your|youre|ya)";
const PATTERNS = [
  /\bfuck(?:ing)? (?:you|u|off|your|ur)\b/,
  new RegExp(
    `\\b${YOU} (?:are |r )?(?:(?:a|an|all|bloody|fucking|stupid|such|dumb|absolute|total|little) )*` +
      "(?:idiots?|morons?|bitch(?:es)?|bastards?|assholes?|scum|pigs?|losers?|dickheads?)\\b",
  ),
  /\bkill (?:yourself|urself|your self)\b/,
  /\b(?:i|we)(?: will|ll| am going to| gonna) (?:kill|rape|stab|shoot) (?:you|u)\b/,
  /\bgo (?:and )?die\b/,
  /\bhope (?:you|u|your|he|she|they)(?: \w+)? (?:dies?|gets? cancer)\b/,
  /\bgo back to (?:your|ur) (?:own )?(?:country|village)\b/,
  /\b(?:teri|tere|tumhari|teree) (?:maa|ma|behen|behan|bhen) k[iao]\b/,
  /\bsend (?:me )?nudes?\b/,
];

/** Links and phone numbers bring spam, scams and private details, so none are allowed. */
const CONTACT = /https?:\/\/|\bwww\.|\b(?:t|wa|bit)\.(?:me|ly)\/|\b\d{10,}\b/i;

const LOOKALIKES = new Map(
  ["@a", "4a", "3e", "1i", "!i", "0o", "$s", "5s", "7t"].map((pair) => [
    pair.charAt(0),
    pair.charAt(1),
  ]),
);

const squeeze = (word: string) => word.replace(/(.)\1+/gu, "$1");
const BLOCKED = new Set(
  WORDS.trim()
    .split(/\s+/)
    .map((word) => squeeze(word.normalize("NFC"))),
);

function wordsOf(text: string): string[] {
  const plain = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{Cf}'’*]/gu, "") // Hidden characters, and "you're" to "youre".
    .normalize("NFC");
  const words = plain.split(/\s+/).map((word) => {
    const ends = word.replace(/^[^\p{L}\p{N}@$]+|[^\p{L}\p{M}\p{N}]+$/gu, "");
    // "50" and "4!" are scores. Only a mix of letters and signs can be a disguise.
    if (!/\p{L}/u.test(ends)) return ends;
    return ends.replace(/[@431!0$57]/g, (sign) => LOOKALIKES.get(sign) ?? sign);
  });
  // Joins letters written apart, as in "c h u t i y a".
  return words
    .join(" ")
    .replace(/(?<![\p{L}\p{N}])(?:\p{L}[ ._-]+){3,}\p{L}(?![\p{L}\p{N}])/gu, (run) =>
      run.replace(/[ ._-]/g, ""),
    )
    .split(/[^\p{L}\p{M}\p{N}]+/u);
}

export function isClearlyAbusive(text: string): boolean {
  if (CONTACT.test(text)) return true;
  const words = wordsOf(text);
  if (words.some((word) => BLOCKED.has(squeeze(word)))) return true;
  const sentence = words.join(" ");
  return PATTERNS.some((pattern) => pattern.test(sentence));
}
