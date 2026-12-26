import type { ExpenseCategory, ExpenseType, Friend } from '../types/ledger';
import { roundCurrency } from './currency';

export interface SmartParseResult {
  matched: boolean;
  type: ExpenseType;
  amount: number;
  friendNames: string[];
  matchedFriendIds: string[];
  paidByFriendName: string | null;
  otherFriendNames: string[];
  splitCount: number | null;
  includeMe: boolean;
  title: string;
  category: ExpenseCategory;
  dateHint: 'today' | 'yesterday' | null;
  myShareOverride: number | null;
  suggestedFriend: string | null;
  currencyHint: string | null;
  percentRatioHint: number[] | null;
}

const CATEGORY_KEYWORDS: Array<{ category: ExpenseCategory; words: string[] }> = [
  {
    category: 'snacks',
    words: [
      'chai',
      'tea',
      'coffee',
      'momos',
      'samosa',
      'snack',
      'snacks',
      'boba',
      'shake',
      'juice',
      'icecream',
      'ice',
      'puff',
      'maggi',
      'vadapav',
      'dabeli',
      'poha',
      'fries',
      'coke',
      'colddrink',
      'cold',
    ],
  },
  {
    category: 'food',
    words: [
      'dinner',
      'lunch',
      'breakfast',
      'biryani',
      'pizza',
      'burger',
      'food',
      'meal',
      'thali',
      'dosa',
      'cafe',
      'restaurant',
      'roll',
      'rolls',
      'paratha',
      'shawarma',
      'noodles',
      'pasta',
      'swiggy',
      'zomato',
    ],
  },
  {
    category: 'travel',
    words: [
      'auto',
      'rickshaw',
      'cab',
      'uber',
      'ola',
      'rapido',
      'metro',
      'bus',
      'train',
      'petrol',
      'fuel',
      'parking',
      'ride',
      'flight',
      'toll',
    ],
  },
  {
    category: 'entertainment',
    words: [
      'movie',
      'cinema',
      'ticket',
      'tickets',
      'imax',
      'pvr',
      'inox',
      'bowling',
      'arcade',
      'concert',
      'show',
      'game',
      'spotify',
      'netflix',
      'popcorn',
    ],
  },
  {
    category: 'outing',
    words: ['outing', 'trip', 'hangout', 'club', 'bar', 'pool', 'turf', 'cricket', 'mall', 'park'],
  },
  {
    category: 'shopping',
    words: [
      'shop',
      'shopping',
      'shirt',
      'shoes',
      'clothes',
      'amazon',
      'blinkit',
      'zepto',
      'instamart',
      'groceries',
      'mart',
    ],
  },
  {
    category: 'bills',
    words: ['bill', 'bills', 'wifi', 'broadband', 'rent', 'pg', 'electricity', 'recharge', 'water', 'gas', 'jio', 'airtel'],
  },
];

const STOP_WORDS = new Set([
  'to',
  'for',
  'with',
  'split',
  'paid',
  'pay',
  'owe',
  'owes',
  'owed',
  'by',
  'solo',
  'i',
  'me',
  'my',
  'share',
  'excluding',
  'exclude',
  'without',
  'and',
  'between',
  'among',
  'way',
  'ways',
  'rs',
  'inr',
  'rupees',
  'on',
  'at',
  'in',
  'of',
  'the',
  'yesterday',
  'yday',
  'today',
]);

function inferCategory(tokens: string[]): ExpenseCategory {
  const lower = tokens.map((t) => t.toLowerCase());
  for (const entry of CATEGORY_KEYWORDS) {
    if (lower.some((t) => entry.words.includes(t))) {
      return entry.category;
    }
  }
  return 'other';
}

function capitalizeWord(word: string): string {
  if (!word) return '';
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Evaluate simple left-to-right arithmetic expressions like "150+50" or "200*2"
 * with standard multiplication/division precedence and zero dynamic code evaluation.
 */
function evaluateSimpleArithmetic(expr: string): number | null {
  const parts = expr.replace(/\s+/g, '').match(/\d+(?:\.\d{1,2})?|[+\-*/]/g);
  if (!parts || parts.length < 3 || parts.length % 2 === 0) return null;

  const nums: number[] = [];
  const ops: string[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    if (i % 2 === 0) {
      const n = parseFloat(parts[i]);
      if (!Number.isFinite(n)) return null;
      nums.push(n);
    } else {
      ops.push(parts[i]);
    }
  }

  // Pass 1: * and /
  const passNums: number[] = [nums[0]];
  const passOps: string[] = [];
  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i];
    const rhs = nums[i + 1];
    if (op === '*') {
      passNums[passNums.length - 1] *= rhs;
    } else if (op === '/') {
      if (rhs === 0) return null;
      passNums[passNums.length - 1] /= rhs;
    } else {
      passOps.push(op);
      passNums.push(rhs);
    }
  }

  // Pass 2: + and -
  let total = passNums[0];
  for (let i = 0; i < passOps.length; i += 1) {
    total = passOps[i] === '+' ? total + passNums[i + 1] : total - passNums[i + 1];
  }
  return total > 0 && Number.isFinite(total) ? roundCurrency(total) : null;
}

/**
 * Deterministic regex/token parser for Keep-style instant entry:
 * Examples:
 * - "250 to Rahul momos"
 * - "800 split Aman Dev dinner"
 * - "150+50 chai with Aman yesterday"
 * - "2k biryani split Rahul, Aman & Dev"
 * - "Rahul paid 600 split 3 dinner"
 */
export function parseSmartLine(rawInput: string, knownFriends: Friend[] = []): SmartParseResult {
  const clean = rawInput.trim();
  if (!clean) {
    return {
      matched: false,
      type: 'solo',
      amount: 0,
      friendNames: [],
      matchedFriendIds: [],
      paidByFriendName: null,
      otherFriendNames: [],
      splitCount: null,
      includeMe: true,
      title: '',
      category: 'other',
      dateHint: null,
      myShareOverride: null,
      suggestedFriend: null,
      currencyHint: null,
      percentRatioHint: null,
    };
  }

  // Detect optional ISO currency code hints (e.g. "45 EUR hotel", "1200 THB cab")
  const isoMatch = clean.match(/\b(INR|USD|EUR|GBP|THB|AED|SGD|JPY|AUD|CAD|MYR|IDR|VND|LKR|NPR|KRW)\b/i);
  const currencyHint = isoMatch ? isoMatch[1].toUpperCase() : null;

  // Detect optional percent split hint (e.g. "60/40" or "65%")
  let percentRatioHint: number[] | null = null;
  const ratioMatch = clean.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/);
  if (ratioMatch) {
    const a = Number(ratioMatch[1]);
    const b = Number(ratioMatch[2]);
    if (a + b === 100 && a > 0 && b > 0) percentRatioHint = [a, b];
  } else {
    const pctMatch = clean.match(/\b(\d{1,2})%\b/);
    if (pctMatch) {
      const a = Number(pctMatch[1]);
      if (a > 0 && a < 100) percentRatioHint = [a, 100 - a];
    }
  }

  // Check date hint keywords before token cleanup
  let dateHint: 'today' | 'yesterday' | null = null;
  if (/\b(?:yesterday|yday)\b/i.test(clean)) {
    dateHint = 'yesterday';
  } else if (/\btoday\b/i.test(clean)) {
    dateHint = 'today';
  }

  // Normalize currency markers, strip ISO dates so "2026-12-20" never parses as amount, and clean punctuation
  let workStr = clean
    .replace(/\b\d{4}-\d{1,2}-\d{1,2}\b/g, ' ')
    .replace(/\b(?:INR|USD|EUR|GBP|THB|AED|SGD|JPY|AUD|CAD|MYR|IDR|VND|LKR|NPR|KRW)\b/gi, ' ')
    .replace(/\b\d{1,2}\s*\/\s*\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}%\b/g, ' ')
    .replace(/[₹$€£]/g, ' ')
    .replace(/\s*,\s*/g, ' ')
    .replace(/\s*&\s*/g, ' and ');

  // 1. Check inline arithmetic expressions like "150+50" or "200 + 80"
  const mathExprRegex = /\b(\d+(?:\.\d{1,2})?(?:\s*[+\-*/]\s*\d+(?:\.\d{1,2})?)+)\b/;
  const mathMatch = workStr.match(mathExprRegex);
  let amount = 0;
  let amountMatchText = '';

  if (mathMatch) {
    const computed = evaluateSimpleArithmetic(mathMatch[1]);
    if (computed !== null) {
      amount = computed;
      amountMatchText = '__MATH_CONSUMED__';
      workStr = workStr.replace(mathMatch[0], ' ');
    }
  }

  // 2. Extract optional "split N" count and explicit "my share N"
  const splitNumberMatch = workStr.match(/\bsplit\s+(\d+)\b/i);
  const splitCount = splitNumberMatch ? Math.max(2, parseInt(splitNumberMatch[1], 10)) : null;

  const myShareMatch = workStr.match(/\b(?:my\s+share|share)\s+(\d+(?:\.\d{1,2})?)\b/i);
  let myShareOverride: number | null = null;
  if (myShareMatch) {
    myShareOverride = roundCurrency(parseFloat(myShareMatch[1]));
    workStr = workStr.replace(myShareMatch[0], ' ');
  }

  // 3. Extract primary amount ("2k" shorthand or numeric amount)
  if (amount === 0) {
    const kMatch = workStr.match(/\b(\d+(?:\.\d{1,2})?)k\b/i);
    if (kMatch) {
      amount = roundCurrency(parseFloat(kMatch[1]) * 1000);
      amountMatchText = kMatch[0].toLowerCase();
    } else {
      const numberMatches = Array.from(workStr.matchAll(/\b(\d+(?:\.\d{1,2})?)\b/g));
      for (const m of numberMatches) {
        const val = parseFloat(m[1]);
        if (splitNumberMatch && m.index !== undefined && splitNumberMatch.index !== undefined) {
          const splitNumStart = splitNumberMatch.index + splitNumberMatch[0].indexOf(splitNumberMatch[1]);
          if (m.index === splitNumStart && numberMatches.length > 1) {
            continue;
          }
        }
        amount = roundCurrency(val);
        amountMatchText = m[1];
        break;
      }
    }
  }

  const lowerWork = workStr.toLowerCase();
  const knownByLower = new Map(knownFriends.map((f) => [f.name.toLowerCase(), f]));

  const categoryWordSet = new Set(CATEGORY_KEYWORDS.flatMap((c) => c.words));

  // Detect transaction pattern clues
  const iPaidStartMatch = /\b(?:i\s+paid|me\s+paid|i\s+covered)\b/i.test(workStr);
  const paidByMatch = workStr.match(/\bpaid\s+by\s+([A-Za-z][A-Za-z0-9_-]{1,18})\b/i);
  const friendPaidCandidate = workStr.match(/\b([A-Za-z][A-Za-z0-9_-]{1,18})\s+paid(?!\s+by\b)\b/i);
  const friendPaidName =
    friendPaidCandidate &&
    !STOP_WORDS.has(friendPaidCandidate[1].toLowerCase()) &&
    !categoryWordSet.has(friendPaidCandidate[1].toLowerCase())
      ? friendPaidCandidate[1]
      : null;
  const friendOwesCandidate = workStr.match(/\b([A-Za-z][A-Za-z0-9_-]{1,18})\s+owes\b/i);
  const friendOwesName =
    friendOwesCandidate &&
    !STOP_WORDS.has(friendOwesCandidate[1].toLowerCase()) &&
    !categoryWordSet.has(friendOwesCandidate[1].toLowerCase())
      ? friendOwesCandidate[1]
      : null;
  const toPayOweMatch = workStr.match(/\b(?:to|owe|pay)\s+([A-Za-z][A-Za-z0-9_-]{1,18})\b/i);
  const hasSplitKeyword = /\bsplit\b|\bwith\b|\bamong\b/i.test(workStr);
  const hasSoloKeyword = /\bsolo\b|\bjust me\b|\bmyself\b/i.test(workStr);
  const hasExcludeMe = /\b(?:exclude me|without me|no me|not me)\b/i.test(workStr);
  const hasPaidForMatch = /\bfor\s+([A-Za-z][A-Za-z0-9_-]{1,18})\b/i.exec(workStr);

  let type: ExpenseType = 'solo';
  const friendNames: string[] = [];
  const matchedFriendIds: string[] = [];
  let includeMe = !hasExcludeMe;

  const pushFriend = (rawName: string) => {
    const lower = rawName.toLowerCase();
    if (STOP_WORDS.has(lower)) return;
    const known = knownByLower.get(lower);
    const canonical = known ? known.name : capitalizeWord(rawName);
    if (!friendNames.some((n) => n.toLowerCase() === canonical.toLowerCase())) {
      friendNames.push(canonical);
      if (known) matchedFriendIds.push(known.id);
    }
  };

  if (iPaidStartMatch) {
    type = 'i_paid';
  } else if (friendOwesName) {
    type = 'i_paid';
    includeMe = false;
    pushFriend(friendOwesName);
  } else if (paidByMatch) {
    type = 'friend_paid';
    pushFriend(paidByMatch[1]);
  } else if (friendPaidName) {
    type = 'friend_paid';
    pushFriend(friendPaidName);
  } else if (toPayOweMatch && (!hasSplitKeyword || knownByLower.has(toPayOweMatch[1].toLowerCase()))) {
    type = 'friend_paid';
    pushFriend(toPayOweMatch[1]);
  } else if (hasSplitKeyword) {
    type = 'i_paid';
  } else if (hasSoloKeyword) {
    type = 'solo';
  } else if (hasPaidForMatch && knownByLower.has(hasPaidForMatch[1].toLowerCase())) {
    type = 'i_paid';
    includeMe = false;
    pushFriend(hasPaidForMatch[1]);
  }

  // Extract additional friend names: known friends anywhere, or Capitalized names in split lists
  const rawTokens = workStr.split(/\s+/).filter(Boolean);

  for (const tok of rawTokens) {
    const cleanTok = tok.replace(/[^A-Za-z0-9_-]/g, '');
    if (!cleanTok) continue;
    const lowerTok = cleanTok.toLowerCase();
    if (STOP_WORDS.has(lowerTok) || categoryWordSet.has(lowerTok)) continue;
    if (/^\d+(?:\.\d+)?$/.test(cleanTok) || lowerTok === amountMatchText) continue;

    if (knownByLower.has(lowerTok)) {
      if (type === 'solo' && !hasSoloKeyword) {
        type = 'i_paid';
      }
      pushFriend(cleanTok);
    } else if (hasSplitKeyword && /^[A-Z][a-zA-Z0-9_-]{1,18}$/.test(cleanTok)) {
      pushFriend(cleanTok);
    }
  }

  // Suggest autocomplete friend name when user is mid-typing a word (>=2 chars, no trailing space)
  let suggestedFriend: string | null = null;
  if (!/\s$/.test(rawInput)) {
    const tailMatch = rawInput.match(/([A-Za-z][A-Za-z0-9_-]{1,18})$/);
    const prefix = tailMatch?.[1]?.toLowerCase() ?? '';
    if (
      prefix.length >= 2 &&
      !STOP_WORDS.has(prefix) &&
      !categoryWordSet.has(prefix) &&
      !knownByLower.has(prefix)
    ) {
      const candidate = knownFriends.find((f) => f.name.toLowerCase().startsWith(prefix));
      if (candidate) {
        suggestedFriend = candidate.name;
      }
    }
  }

  // Build clean note/title from remaining non-friend, non-amount, non-stop tokens
  const friendLowerSet = new Set(friendNames.map((n) => n.toLowerCase()));
  const titleTokens: string[] = [];
  for (const tok of rawTokens) {
    const cleanTok = tok.replace(/[^A-Za-z0-9'+/-]/g, '');
    if (!cleanTok) continue;
    const lower = cleanTok.toLowerCase();
    if (lower === amountMatchText) continue;
    if (splitNumberMatch && cleanTok === splitNumberMatch[1]) continue;
    if (STOP_WORDS.has(lower)) continue;
    if (friendLowerSet.has(lower)) continue;
    titleTokens.push(cleanTok);
  }

  const category = inferCategory(titleTokens.length ? titleTokens : rawTokens);
  const title = titleTokens.length
    ? titleTokens.map((t, i) => (i === 0 ? capitalizeWord(t) : t)).join(' ')
    : '';

  if (type === 'friend_paid' && splitCount && amount > 0) {
    return {
      matched: amount > 0 || friendNames.length > 0 || Boolean(title),
      type,
      amount,
      friendNames,
      matchedFriendIds,
      paidByFriendName: friendNames[0] ?? null,
      otherFriendNames: friendNames.slice(1),
      splitCount,
      includeMe,
      title,
      category,
      dateHint,
      myShareOverride: null,
      suggestedFriend,
      currencyHint,
      percentRatioHint,
    };
  }

  if (type === 'i_paid' && friendNames.length === 0 && !lowerWork.includes('split')) {
    type = 'solo';
  }

  const paidByFriendName = type === 'friend_paid' ? (friendNames[0] ?? null) : null;
  const otherFriendNames = type === 'friend_paid' ? friendNames.slice(1) : friendNames;

  return {
    matched: amount > 0 || friendNames.length > 0 || Boolean(title),
    type,
    amount,
    friendNames,
    matchedFriendIds,
    paidByFriendName,
    otherFriendNames,
    splitCount,
    includeMe,
    title,
    category,
    dateHint,
    myShareOverride,
    suggestedFriend,
    currencyHint,
    percentRatioHint,
  };
}
