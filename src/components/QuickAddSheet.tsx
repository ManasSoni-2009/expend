import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Calendar,
  Camera,
  Check,
  CornerDownLeft,
  Globe,
  Minus,
  Plus,
  StickyNote,
  TextCursorInput,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  CurrencyCode,
  CurrencySymbol,
  Expense,
  ExpenseCategory,
  ExpenseGroup,
  ExpensePayer,
  ExpenseType,
  Friend,
  FxRateSnapshot,
  ReceiptAttachment,
  SplitMode,
  SplitSpec,
  ThemeMode,
} from '../types/ledger';
import { SPRING_EXPRESSIVE, SPRING_SNAPPY } from '../design/motion';
import { EXPENSE_CATEGORIES, formatRelativeDateLabel, getTodayISO } from '../engine/ledger';
import { formatCurrency, fromPaise, roundCurrency, splitEqually, toPaise } from '../engine/currency';
import { searchCurrencies, symbolToIsoCode, getCurrencyMeta } from '../engine/currencies';
import {
  buildIdentityFx,
  convertAmountWithFx,
  fetchLiveFxRate,
  formatFxCaption,
  makeManualFx,
} from '../engine/fxService';
import { solveSplit } from '../engine/splitEngine';
import { compressAndSaveReceiptPhoto } from '../engine/receiptStore';
import { parseSmartLine } from '../engine/smartParser';
import { getFriendAvatarStyle, pickNextFriendColorToken } from '../design/tokens';
import { getCategoryMeta } from './CategoryBadge';
import { MotionSheet } from './MotionSheet';
import { SegmentedPill } from './SegmentedPill';
import { triggerHaptic } from '../design/haptics';
import { keepInputVisible, useViewportKeyboard } from '../hooks/useViewportKeyboard';

interface QuickAddSheetProps {
  open: boolean;
  initialType?: ExpenseType;
  initialGroupId?: string | null;
  editingExpense: Expense | null;
  friends: Friend[];
  groups?: ExpenseGroup[];
  lastSettlementByFriendId?: Record<string, string>;
  currency: CurrencySymbol;
  baseCurrencyCode?: CurrencyCode;
  savedFxRates?: Record<string, FxRateSnapshot>;
  mode: ThemeMode;
  onClose: () => void;
  onSave: (
    draft: Omit<Expense, 'id' | 'createdAt'>,
    editingExpenseId?: string,
    newFriendsToCreate?: Friend[],
  ) => void;
  onSaveFxRate?: (fx: FxRateSnapshot) => void;
  onDelete: (expenseId: string) => void;
}

function sanitizeAmountInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}`;
}

function getYesterdayISO(): string {
  const dt = new Date();
  dt.setDate(dt.getDate() - 1);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const QuickAddSheet: React.FC<QuickAddSheetProps> = memo(({
  open,
  initialType = 'solo',
  initialGroupId = null,
  editingExpense,
  friends,
  groups = [],
  lastSettlementByFriendId,
  currency,
  baseCurrencyCode,
  savedFxRates,
  mode,
  onClose,
  onSave,
  onSaveFxRate,
  onDelete,
}) => {
  const effectiveBaseCode = (baseCurrencyCode || symbolToIsoCode(currency)).toUpperCase();
  const [smartTypeOpen, setSmartTypeOpen] = useState(false);
  const [smartLine, setSmartLine] = useState('');
  const [expenseType, setExpenseType] = useState<ExpenseType>('solo');
  const [amountStr, setAmountStr] = useState('');
  const [amountPulseKey, setAmountPulseKey] = useState(0);
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [title, setTitle] = useState('');
  const [dateISO, setDateISO] = useState(getTodayISO());

  // v2 progressive-disclosure metadata rail states
  const [activeRailPanel, setActiveRailPanel] = useState<'none' | 'group' | 'currency' | 'payers' | 'splitmode' | 'note'>('none');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [origCurrency, setOrigCurrency] = useState<CurrencyCode>(effectiveBaseCode);
  const [currencySearch, setCurrencySearch] = useState('');
  const [activeFx, setActiveFx] = useState<FxRateSnapshot | null>(null);
  const [manualRateStr, setManualRateStr] = useState('');
  const [fxLoading, setFxLoading] = useState(false);
  const [multiPayerEnabled, setMultiPayerEnabled] = useState(false);
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({});
  const [advSplitMode, setAdvSplitMode] = useState<SplitMode>('equal');
  const [advSplitValues, setAdvSplitValues] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [receiptAttachment, setReceiptAttachment] = useState<ReceiptAttachment | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Friend-paid state
  const [payerFriendId, setPayerFriendId] = useState<string>('');
  const [friendPaidSplitMode, setFriendPaidSplitMode] = useState<'exact' | 'split'>('exact');
  const [friendPaidDivisor, setFriendPaidDivisor] = useState(2);

  // Shared multi-party split state (I Paid + Friend Paid Split bill)
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [includeMe, setIncludeMe] = useState(true);
  const [splitMethod, setSplitMethod] = useState<'equal' | 'custom'>('equal');
  const [customPayerShareStr, setCustomPayerShareStr] = useState('');
  const [customMyShareStr, setCustomMyShareStr] = useState('');
  const [customFriendStrs, setCustomFriendStrs] = useState<Record<string, string>>({});

  // Inline friend creation & secondary drawers
  const [stagedFriends, setStagedFriends] = useState<Friend[]>([]);
  const [inlineFriendOpen, setInlineFriendOpen] = useState(false);
  const [inlineFriendTarget, setInlineFriendTarget] = useState<'payer' | 'split'>('split');
  const [inlineFriendName, setInlineFriendName] = useState('');
  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const smartInputRef = useRef<HTMLInputElement | null>(null);
  const amountInputRef = useRef<HTMLInputElement | null>(null);
  const inlineFriendInputRef = useRef<HTMLInputElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);
  const lastEditingIdRef = useRef<string | null>(null);
  const { imeOpen } = useViewportKeyboard();

  useEffect(() => {
    if (!inlineFriendOpen) return;
    const t = window.setTimeout(() => {
      inlineFriendInputRef.current?.focus({ preventScroll: true });
      keepInputVisible(inlineFriendInputRef.current);
    }, 60);
    return () => window.clearTimeout(t);
  }, [inlineFriendOpen, inlineFriendTarget]);

  const allAvailableFriends = useMemo(
    () => [...friends, ...stagedFriends],
    [friends, stagedFriends],
  );

  // Initialize strictly on sheet open transition or switching edited expense ID —
  // NEVER reset mid-typing when parent arrays (`friends`, `groups`) re-render!
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      lastEditingIdRef.current = null;
      return;
    }
    const nextEditId = editingExpense?.id ?? null;
    if (wasOpenRef.current && lastEditingIdRef.current === nextEditId) {
      return;
    }
    wasOpenRef.current = true;
    lastEditingIdRef.current = nextEditId;

    setSmartTypeOpen(false);
    setSmartLine('');
    setStagedFriends([]);
    setInlineFriendOpen(false);
    setInlineFriendName('');
    setDateMenuOpen(false);
    setConfirmDelete(false);
    setActiveRailPanel('none');
    setCurrencySearch('');
    setFxLoading(false);

    if (editingExpense) {
      setExpenseType(editingExpense.type);
      setGroupId(editingExpense.groupId ?? null);
      setNotes(editingExpense.notes ?? '');
      setReceiptAttachment(editingExpense.receipt ?? null);
      if (editingExpense.originalCurrency && editingExpense.originalTotalAmount !== undefined) {
        setOrigCurrency(editingExpense.originalCurrency);
        setAmountStr(String(editingExpense.originalTotalAmount));
        setActiveFx(editingExpense.fxRate ?? buildIdentityFx(editingExpense.originalCurrency));
        setManualRateStr(editingExpense.fxRate ? String(editingExpense.fxRate.rateMicro / 1_000_000) : '');
      } else {
        setOrigCurrency(effectiveBaseCode);
        setAmountStr(String(editingExpense.totalAmount));
        setActiveFx(null);
        setManualRateStr('');
      }
      if (editingExpense.payers && editingExpense.payers.length > 1) {
        setMultiPayerEnabled(true);
        const pMap: Record<string, string> = {};
        editingExpense.payers.forEach((p) => { pMap[p.participantId] = String(p.amount); });
        setPayerAmounts(pMap);
      } else {
        setMultiPayerEnabled(false);
        setPayerAmounts({});
      }
      if (editingExpense.splitSpec && editingExpense.splitSpec.mode !== 'equal' && editingExpense.splitSpec.mode !== 'exact') {
        setAdvSplitMode(editingExpense.splitSpec.mode);
        const sMap: Record<string, string> = {};
        editingExpense.splitSpec.inputs.forEach((i) => { sMap[i.participantId] = String(i.value); });
        setAdvSplitValues(sMap);
      } else {
        setAdvSplitMode('equal');
        setAdvSplitValues({});
      }
      setCategory(editingExpense.category);
      setTitle(editingExpense.title);
      setDateISO(editingExpense.dateISO);

      if (editingExpense.type === 'friend_paid') {
        const payerId = editingExpense.paidByFriendId ?? friends[0]?.id ?? '';
        setPayerFriendId(payerId);
        const coSplits = editingExpense.splits.filter((s) => s.friendId !== payerId);
        const coIds = coSplits.map((s) => s.friendId);

        if (coIds.length > 0) {
          const meIncluded = editingExpense.myShare > 0;
          const totalPeople = 1 + coIds.length + (meIncluded ? 1 : 0);
          const equalShares = splitEqually(editingExpense.totalAmount, totalPeople);
          const expectedMy = meIncluded ? equalShares[1] ?? 0 : 0;
          const coStart = meIncluded ? 2 : 1;
          const isEqual =
            toPaise(editingExpense.myShare) === toPaise(expectedMy) &&
            coSplits.every((s, idx) => toPaise(s.amount) === toPaise(equalShares[coStart + idx] ?? 0));

          const coSum = fromPaise(coSplits.reduce((acc, s) => acc + toPaise(s.amount), 0));
          const payerOwn = Math.max(
            0,
            fromPaise(toPaise(editingExpense.totalAmount) - toPaise(editingExpense.myShare) - toPaise(coSum)),
          );
          const map: Record<string, string> = {};
          coSplits.forEach((s) => {
            map[s.friendId] = String(s.amount);
          });

          setFriendPaidSplitMode('split');
          setSelectedFriendIds(coIds);
          setIncludeMe(meIncluded);
          setSplitMethod(isEqual ? 'equal' : 'custom');
          setCustomPayerShareStr(String(payerOwn));
          setCustomMyShareStr(String(editingExpense.myShare));
          setCustomFriendStrs(map);
          setFriendPaidDivisor(totalPeople);
        } else if (
          editingExpense.totalAmount > editingExpense.myShare &&
          editingExpense.myShare > 0
        ) {
          const approxDiv = Math.max(
            2,
            Math.round(editingExpense.totalAmount / editingExpense.myShare),
          );
          setFriendPaidSplitMode('split');
          setSelectedFriendIds([]);
          setIncludeMe(true);
          setSplitMethod('equal');
          setFriendPaidDivisor(approxDiv);
        } else {
          setFriendPaidSplitMode('exact');
          setSelectedFriendIds([]);
          setIncludeMe(true);
          setSplitMethod('equal');
          setFriendPaidDivisor(2);
        }
      } else if (editingExpense.type === 'i_paid') {
        const ids = editingExpense.splits.map((s) => s.friendId);
        setSelectedFriendIds(ids);
        const meIncluded = editingExpense.myShare > 0;
        setIncludeMe(meIncluded);

        const equalShares = splitEqually(
          editingExpense.totalAmount,
          ids.length + (meIncluded ? 1 : 0),
        );
        const expectedFriendAmt = meIncluded ? equalShares[1] : equalShares[0];
        const isEqual = editingExpense.splits.every(
          (s) => Math.abs(s.amount - (expectedFriendAmt ?? 0)) <= 0.02,
        );
        setSplitMethod(isEqual ? 'equal' : 'custom');
        setCustomPayerShareStr('');
        setCustomMyShareStr(String(editingExpense.myShare));
        const map: Record<string, string> = {};
        editingExpense.splits.forEach((s) => {
          map[s.friendId] = String(s.amount);
        });
        setCustomFriendStrs(map);
      } else {
        setSelectedFriendIds([]);
      }
      return;
    }

    // Fresh quick-add defaults
    setExpenseType(initialType);
    setGroupId(initialGroupId ?? null);
    setOrigCurrency(effectiveBaseCode);
    setActiveFx(null);
    setManualRateStr('');
    setMultiPayerEnabled(false);
    setPayerAmounts({});
    setAdvSplitMode('equal');
    setAdvSplitValues({});
    setNotes('');
    setReceiptAttachment(null);
    setAmountStr('');
    setCategory('food');
    setTitle('');
    setDateISO(getTodayISO());
    setPayerFriendId(friends[0]?.id ?? '');
    setFriendPaidSplitMode('exact');
    setFriendPaidDivisor(2);
    const initialGroup = initialGroupId ? groups.find((g) => g.id === initialGroupId) : null;
    setSelectedFriendIds(initialGroup ? initialGroup.memberIds : []);
    setIncludeMe(true);
    setSplitMethod('equal');
    setCustomPayerShareStr('');
    setCustomMyShareStr('');
    setCustomFriendStrs({});
    setInlineFriendTarget('split');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingExpense?.id]);

  const rawEnteredAmount = useMemo(() => {
    const val = parseFloat(amountStr);
    return Number.isFinite(val) ? roundCurrency(val) : 0;
  }, [amountStr]);

  const isForeignCurrency = origCurrency !== effectiveBaseCode;

  const numericAmount = useMemo(() => {
    if (!isForeignCurrency) return rawEnteredAmount;
    if (!activeFx) return rawEnteredAmount;
    return convertAmountWithFx(rawEnteredAmount, activeFx);
  }, [isForeignCurrency, rawEnteredAmount, activeFx]);

  const handleSelectCurrency = async (nextCode: CurrencyCode) => {
    triggerHaptic('tick');
    setOrigCurrency(nextCode);
    if (nextCode === effectiveBaseCode) {
      setActiveFx(null);
      setManualRateStr('');
      setActiveRailPanel('none');
      return;
    }
    setFxLoading(true);
    const fx = await fetchLiveFxRate(nextCode, effectiveBaseCode, { savedRates: savedFxRates });
    setFxLoading(false);
    if (fx) {
      setActiveFx(fx);
      setManualRateStr(String(fx.rateMicro / 1_000_000));
      onSaveFxRate?.(fx);
    }
  };

  const handlePhotoPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const saved = await compressAndSaveReceiptPhoto(file);
    if (saved) {
      setReceiptAttachment(saved);
      triggerHaptic('confirm');
    } else {
      triggerHaptic('reject');
    }
  };

  const applySmartLine = (text: string) => {
    setSmartLine(text);
    const parsed = parseSmartLine(text, allAvailableFriends);
    if (!parsed.matched) return;

    if (parsed.amount > 0) setAmountStr(String(parsed.amount));
    setExpenseType(parsed.type);
    setCategory(parsed.category);
    if (parsed.title) setTitle(parsed.title);
    if (parsed.dateHint === 'yesterday') {
      setDateISO(getYesterdayISO());
    } else if (parsed.dateHint === 'today') {
      setDateISO(getTodayISO());
    }

    if (parsed.friendNames.length > 0) {
      const nextStaged: Friend[] = [...stagedFriends];
      const resolvedIds: string[] = [];

      for (const name of parsed.friendNames) {
        const existing = [...friends, ...nextStaged].find(
          (f) => f.name.toLowerCase() === name.toLowerCase(),
        );
        if (existing) {
          resolvedIds.push(existing.id);
        } else {
          const created: Friend = {
            id: `fr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${nextStaged.length}`,
            name,
            colorToken: pickNextFriendColorToken(friends.length + nextStaged.length),
            createdAt: new Date().toISOString(),
          };
          nextStaged.push(created);
          resolvedIds.push(created.id);
        }
      }

      if (nextStaged.length !== stagedFriends.length) {
        setStagedFriends(nextStaged);
      }

      if (parsed.type === 'friend_paid') {
        const [payerId, ...otherIds] = resolvedIds;
        setPayerFriendId(payerId ?? '');
        if (otherIds.length > 0) {
          setFriendPaidSplitMode('split');
          setSelectedFriendIds(otherIds);
          setIncludeMe(parsed.includeMe);
          setSplitMethod('equal');
        } else if (parsed.splitCount && parsed.splitCount >= 2) {
          setFriendPaidSplitMode('split');
          setSelectedFriendIds([]);
          setFriendPaidDivisor(parsed.splitCount);
        } else {
          setFriendPaidSplitMode('exact');
          setSelectedFriendIds([]);
        }
      } else if (parsed.type === 'i_paid') {
        setSelectedFriendIds(resolvedIds);
        setIncludeMe(parsed.includeMe);
        if (
          parsed.myShareOverride !== null &&
          parsed.amount > parsed.myShareOverride &&
          resolvedIds.length > 0
        ) {
          const remaining = roundCurrency(parsed.amount - parsed.myShareOverride);
          const friendShares = splitEqually(remaining, resolvedIds.length);
          const nextMap: Record<string, string> = {};
          resolvedIds.forEach((fid, idx) => {
            nextMap[fid] = String(friendShares[idx] ?? 0);
          });
          setSplitMethod('custom');
          setCustomMyShareStr(String(parsed.myShareOverride));
          setCustomFriendStrs(nextMap);
        } else {
          setSplitMethod('equal');
        }
      }
    }
  };

  const handleCreateInlineFriend = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = inlineFriendName.trim();
    if (!clean) return;

    const existing = allAvailableFriends.find(
      (f) => f.name.toLowerCase() === clean.toLowerCase(),
    );
    let targetId: string;
    if (existing) {
      targetId = existing.id;
    } else {
      const created: Friend = {
        id: `fr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: clean,
        colorToken: pickNextFriendColorToken(allAvailableFriends.length),
        createdAt: new Date().toISOString(),
      };
      setStagedFriends((prev) => [...prev, created]);
      targetId = created.id;
    }

    if (expenseType === 'friend_paid' && inlineFriendTarget === 'payer') {
      setPayerFriendId(targetId);
      setSelectedFriendIds((prev) => prev.filter((id) => id !== targetId));
    } else {
      setSelectedFriendIds((prev) => (prev.includes(targetId) ? prev : [...prev, targetId]));
    }

    setInlineFriendName('');
    setInlineFriendOpen(false);
    triggerHaptic('tick');
  };

  const coFriendIds = useMemo(
    () =>
      expenseType === 'friend_paid'
        ? selectedFriendIds.filter((id) => id !== payerFriendId)
        : selectedFriendIds,
    [expenseType, selectedFriendIds, payerFriendId],
  );

  const computedSplits = useMemo(() => {
    if (expenseType === 'solo') {
      return {
        totalAmount: numericAmount,
        myShare: numericAmount,
        splits: [] as Array<{ friendId: string; amount: number }>,
        valid: numericAmount > 0,
        customMismatch: 0,
      };
    }

    if (expenseType === 'friend_paid') {
      const hasPayer = Boolean(payerFriendId);
      if (friendPaidSplitMode === 'exact') {
        return {
          totalAmount: numericAmount,
          myShare: numericAmount,
          splits: [] as Array<{ friendId: string; amount: number }>,
          valid: numericAmount > 0 && hasPayer,
          customMismatch: 0,
        };
      }

      if (coFriendIds.length === 0) {
        const shares = splitEqually(numericAmount, Math.max(2, friendPaidDivisor));
        const share = shares[1] ?? shares[0] ?? 0;
        return {
          totalAmount: numericAmount,
          myShare: share,
          splits: [] as Array<{ friendId: string; amount: number }>,
          valid: numericAmount > 0 && share > 0 && hasPayer,
          customMismatch: 0,
        };
      }

      if (splitMethod === 'equal') {
        const totalPeople = 1 + coFriendIds.length + (includeMe ? 1 : 0);
        const shares = splitEqually(numericAmount, totalPeople);
        const myShare = includeMe ? shares[1] ?? 0 : 0;
        const coStartIdx = includeMe ? 2 : 1;
        const splits = coFriendIds.map((fid, i) => ({
          friendId: fid,
          amount: shares[coStartIdx + i] ?? 0,
        }));
        return {
          totalAmount: numericAmount,
          myShare,
          splits,
          valid:
            numericAmount > 0 &&
            hasPayer &&
            (myShare > 0 || splits.some((s) => s.amount > 0)),
          customMismatch: 0,
        };
      }

      const rawPayer = parseFloat(customPayerShareStr);
      const rawMy = parseFloat(customMyShareStr);
      const payerOwnShare = customPayerShareStr.trim() === '' ? 0 : roundCurrency(rawPayer);
      const myShare = includeMe ? (customMyShareStr.trim() === '' ? 0 : roundCurrency(rawMy)) : 0;
      const rawSplits = coFriendIds.map((fid) => {
        const raw = customFriendStrs[fid] ?? '';
        const val = raw.trim() === '' ? 0 : roundCurrency(parseFloat(raw));
        return { friendId: fid, amount: val };
      });
      const hasNegative =
        payerOwnShare < 0 ||
        (includeMe && myShare < 0) ||
        rawSplits.some((s) => s.amount < 0);
      const splits = rawSplits.map((s) => ({
        friendId: s.friendId,
        amount: Math.max(0, s.amount),
      }));
      const totalPaise = toPaise(numericAmount);
      const sumPaise =
        toPaise(payerOwnShare) +
        toPaise(myShare) +
        splits.reduce((acc, s) => acc + toPaise(s.amount), 0);
      const mismatchPaise = totalPaise - sumPaise;
      return {
        totalAmount: numericAmount,
        myShare: Math.max(0, myShare),
        splits,
        valid:
          totalPaise > 0 &&
          hasPayer &&
          !hasNegative &&
          mismatchPaise === 0 &&
          (myShare > 0 || splits.some((s) => s.amount > 0)),
        customMismatch: fromPaise(mismatchPaise),
      };
    }

    const countFriends = coFriendIds.length;
    if (countFriends === 0 || numericAmount <= 0) {
      return {
        totalAmount: numericAmount,
        myShare: includeMe ? numericAmount : 0,
        splits: [] as Array<{ friendId: string; amount: number }>,
        valid: false,
        customMismatch: 0,
      };
    }

    if (splitMethod === 'equal') {
      const totalPeople = countFriends + (includeMe ? 1 : 0);
      const shares = splitEqually(numericAmount, totalPeople);
      const myShare = includeMe ? shares[0] ?? 0 : 0;
      const friendStartIdx = includeMe ? 1 : 0;
      const splits = coFriendIds.map((fid, i) => ({
        friendId: fid,
        amount: shares[friendStartIdx + i] ?? 0,
      }));
      return {
        totalAmount: numericAmount,
        myShare,
        splits,
        valid: true,
        customMismatch: 0,
      };
    }

    const rawMy = parseFloat(customMyShareStr);
    const myShare = includeMe ? (customMyShareStr.trim() === '' ? 0 : roundCurrency(rawMy)) : 0;
    const rawSplits = coFriendIds.map((fid) => {
      const raw = customFriendStrs[fid] ?? '';
      const val = raw.trim() === '' ? 0 : roundCurrency(parseFloat(raw));
      return { friendId: fid, amount: val };
    });
    const hasNegative = (includeMe && myShare < 0) || rawSplits.some((s) => s.amount < 0);
    const splits = rawSplits.map((s) => ({
      friendId: s.friendId,
      amount: Math.max(0, s.amount),
    }));
    const totalPaise = toPaise(numericAmount);
    const sumPaise = toPaise(myShare) + splits.reduce((acc, s) => acc + toPaise(s.amount), 0);
    const mismatchPaise = totalPaise - sumPaise;
    return {
      totalAmount: numericAmount,
      myShare: Math.max(0, myShare),
      splits,
      valid:
        totalPaise > 0 &&
        !hasNegative &&
        mismatchPaise === 0 &&
        (myShare > 0 || splits.some((s) => s.amount > 0)),
      customMismatch: fromPaise(mismatchPaise),
    };
  }, [
    expenseType,
    numericAmount,
    payerFriendId,
    friendPaidSplitMode,
    friendPaidDivisor,
    coFriendIds,
    includeMe,
    splitMethod,
    customPayerShareStr,
    customMyShareStr,
    customFriendStrs,
  ]);

  const handleSelectSplitMethod = (nextMethod: 'equal' | 'custom') => {
    triggerHaptic('tick');
    if (nextMethod === 'custom' && splitMethod === 'equal') {
      if (expenseType === 'friend_paid') {
        const totalPeople = 1 + coFriendIds.length + (includeMe ? 1 : 0);
        const shares = splitEqually(numericAmount, Math.max(1, totalPeople));
        setCustomPayerShareStr(String(shares[0] ?? 0));
        setCustomMyShareStr(includeMe ? String(shares[1] ?? 0) : '0');
        const nextMap: Record<string, string> = {};
        const offset = includeMe ? 2 : 1;
        coFriendIds.forEach((fid, idx) => {
          nextMap[fid] = String(shares[offset + idx] ?? 0);
        });
        setCustomFriendStrs(nextMap);
      } else {
        const totalPeople = coFriendIds.length + (includeMe ? 1 : 0);
        const shares = splitEqually(numericAmount, Math.max(1, totalPeople));
        setCustomMyShareStr(includeMe ? String(shares[0] ?? 0) : '0');
        const nextMap: Record<string, string> = {};
        const offset = includeMe ? 1 : 0;
        coFriendIds.forEach((fid, idx) => {
          nextMap[fid] = String(shares[offset + idx] ?? 0);
        });
        setCustomFriendStrs(nextMap);
      }
    }
    setSplitMethod(nextMethod);
  };

  const quickIncrement = (delta: number) => {
    triggerHaptic('tick');
    const next = roundCurrency(numericAmount + delta);
    setAmountStr(String(next));
    setAmountPulseKey((k) => k + 1);
  };

  const payerName =
    allAvailableFriends.find((f) => f.id === payerFriendId)?.name ?? 'friend';

  const smartParsed = useMemo(
    () => (smartLine.trim() ? parseSmartLine(smartLine, allAvailableFriends) : null),
    [smartLine, allAvailableFriends],
  );

  const smartStarterChips = useMemo(() => {
    const f1 = friends[0]?.name ?? 'Rahul';
    const f2 = friends[1]?.name ?? 'Aman';
    const f3 = friends[2]?.name ?? 'Dev';
    return [
      `250 to ${f1} momos`,
      `1200 ${f1} paid split ${f2} ${f3} dinner`,
      '120 auto solo',
    ];
  }, [friends]);

  const handleAcceptSuggestedFriend = () => {
    if (!smartParsed?.suggestedFriend) return;
    const completed = smartLine.replace(
      /([A-Za-z][A-Za-z0-9_-]{1,18})$/,
      `${smartParsed.suggestedFriend} `,
    );
    triggerHaptic('tick');
    applySmartLine(completed);
    smartInputRef.current?.focus({ preventScroll: true });
  };

  const saveLabel = useMemo(() => {
    if (editingExpense) return 'Save changes';
    if (numericAmount <= 0) return 'Enter an amount';

    if (expenseType === 'solo') {
      return `Log ${formatCurrency(numericAmount, currency)} solo`;
    }
    if (expenseType === 'friend_paid') {
      if (!payerFriendId) return 'Select who paid';
      if (friendPaidSplitMode === 'split' && coFriendIds.length > 0) {
        if (!includeMe) {
          const singleFriendName =
            allAvailableFriends.find((f) => f.id === coFriendIds[0])?.name ?? 'friends';
          return coFriendIds.length === 1
            ? `Log ${payerName} paid for ${singleFriendName}`
            : `Log ${payerName} paid for ${coFriendIds.length}`;
        }
        return `Log ${formatCurrency(computedSplits.myShare, currency)} · Split ${
          coFriendIds.length + 2
        }`;
      }
      return `Log ${formatCurrency(computedSplits.myShare, currency)} · Owe ${payerName}`;
    }
    if (coFriendIds.length === 0) return 'Select friends to split';
    if (!includeMe) {
      const singleFriendName =
        allAvailableFriends.find((f) => f.id === coFriendIds[0])?.name ?? 'friends';
      return coFriendIds.length === 1
        ? `Cover ${formatCurrency(numericAmount, currency)} for ${singleFriendName}`
        : `Cover ${formatCurrency(numericAmount, currency)} for ${coFriendIds.length}`;
    }
    return `Log ${formatCurrency(computedSplits.myShare, currency)} · Split ${coFriendIds.length + 1}`;
  }, [
    editingExpense,
    numericAmount,
    expenseType,
    friendPaidSplitMode,
    currency,
    payerFriendId,
    payerName,
    computedSplits.myShare,
    coFriendIds,
    includeMe,
    allAvailableFriends,
  ]);

  const activeGroupsList = useMemo(() => groups.filter((g) => !g.deletedAt && !g.archivedAt), [groups]);
  const selectedGroupObj = useMemo(
    () => activeGroupsList.find((g) => g.id === groupId) ?? null,
    [activeGroupsList, groupId],
  );
  const currencyResults = useMemo(() => searchCurrencies(currencySearch).slice(0, 12), [currencySearch]);

  const advParticipantIds = useMemo(() => {
    if (expenseType === 'solo') return [];
    if (expenseType === 'friend_paid') {
      return [payerFriendId, ...(includeMe ? ['me'] : []), ...coFriendIds].filter(Boolean);
    }
    return [...(includeMe ? ['me'] : []), ...coFriendIds];
  }, [expenseType, payerFriendId, includeMe, coFriendIds]);

  const advSplitSolved = useMemo(() => {
    if (advSplitMode === 'equal' || advSplitMode === 'exact' || advParticipantIds.length === 0) {
      return null;
    }
    const inputs = advParticipantIds.map((pid) => ({
      participantId: pid,
      value: parseFloat(advSplitValues[pid] ?? (advSplitMode === 'shares' ? '1' : '0')) || 0,
    }));
    return solveSplit(numericAmount, advParticipantIds, advSplitMode, inputs);
  }, [advSplitMode, advParticipantIds, advSplitValues, numericAmount]);

  const multiPayerCheck = useMemo(() => {
    if (!multiPayerEnabled || expenseType === 'solo') {
      return { valid: true, payers: undefined as ExpensePayer[] | undefined, diffPaise: 0 };
    }
    const ids = Array.from(new Set(['me', ...(expenseType === 'friend_paid' && payerFriendId ? [payerFriendId] : []), ...coFriendIds]));
    const payers: ExpensePayer[] = ids
      .map((pid) => ({
        participantId: pid,
        amount: roundCurrency(parseFloat(payerAmounts[pid] ?? '0') || 0),
      }))
      .filter((p) => p.amount > 0);
    const sumPaise = payers.reduce((acc, p) => acc + toPaise(p.amount), 0);
    const diffPaise = toPaise(numericAmount) - sumPaise;
    return {
      valid: payers.length >= 1 && diffPaise === 0,
      payers,
      diffPaise,
    };
  }, [multiPayerEnabled, expenseType, payerFriendId, coFriendIds, payerAmounts, numericAmount]);

  const submitExpense = () => {
    const usesAdvSplit = Boolean(advSplitSolved);
    const isValid = usesAdvSplit
      ? Boolean(advSplitSolved?.valid && multiPayerCheck.valid && numericAmount > 0 && (!isForeignCurrency || Boolean(activeFx)))
      : Boolean(computedSplits.valid && multiPayerCheck.valid && (!isForeignCurrency || Boolean(activeFx)));
    if (!isValid) {
      triggerHaptic('reject');
      return;
    }

    const fallbackCategoryLabel = getCategoryMeta(category).label;
    const finalTitle = title.trim() || fallbackCategoryLabel;

    let finalMyShare = computedSplits.myShare;
    let finalSplits = computedSplits.splits;
    let splitSpec: SplitSpec | undefined;

    if (advSplitSolved && advSplitMode !== 'equal' && advSplitMode !== 'exact') {
      finalMyShare = includeMe ? (advSplitSolved.shares.me ?? 0) : 0;
      finalSplits = coFriendIds.map((fid) => ({
        friendId: fid,
        amount: advSplitSolved.shares[fid] ?? 0,
      }));
      splitSpec = {
        mode: advSplitMode,
        inputs: advParticipantIds.map((pid) => ({
          participantId: pid,
          value: parseFloat(advSplitValues[pid] ?? (advSplitMode === 'shares' ? '1' : '0')) || 0,
        })),
        excludeMe: !includeMe,
      };
    }

    onSave(
      {
        type: expenseType,
        title: finalTitle,
        category,
        dateISO,
        totalAmount: computedSplits.totalAmount,
        myShare: finalMyShare,
        paidByFriendId: expenseType === 'friend_paid' ? payerFriendId : undefined,
        splits: finalSplits,
        groupId: groupId ?? null,
        ...(multiPayerEnabled && multiPayerCheck.payers && multiPayerCheck.payers.length > 0
          ? { payers: multiPayerCheck.payers }
          : {}),
        ...(splitSpec ? { splitSpec } : {}),
        ...(isForeignCurrency && activeFx
          ? {
              originalCurrency: origCurrency,
              originalTotalAmount: rawEnteredAmount,
              fxRate: activeFx,
            }
          : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(receiptAttachment ? { receipt: receiptAttachment } : {}),
      },
      editingExpense?.id,
      stagedFriends,
    );
    onClose();
  };

  const renderMultiSplitSection = (
    heading: string,
    eligibleFriends: Friend[],
    showInlineHere: boolean,
    isFriendPaidMode: boolean,
  ) => (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-[12.5px] font-medium text-[var(--md-on-surface-variant)]">
          {heading}
        </span>
        <div className="flex items-center gap-3 text-[12px] font-medium">
          {coFriendIds.length > 0 && (
            <button
              type="button"
              onClick={() =>
                handleSelectSplitMethod(splitMethod === 'equal' ? 'custom' : 'equal')
              }
              className="cursor-pointer transition-colors"
              style={{
                color:
                  splitMethod === 'custom'
                    ? 'var(--md-primary)'
                    : 'var(--md-on-surface-variant)',
              }}
            >
              {splitMethod === 'custom' ? 'Equal split' : 'Custom'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tick');
              setIncludeMe((v) => !v);
            }}
            className="cursor-pointer transition-colors"
            style={{
              color: !includeMe
                ? 'var(--md-primary)'
                : 'var(--md-on-surface-variant)',
            }}
          >
            {includeMe ? 'Exclude me' : 'Include me'}
          </button>
        </div>
      </div>

      {/* Multi-Select Circular Avatar Chips */}
      <div className="-mx-5 px-5 mask-fade-x flex items-center gap-2 overflow-x-auto no-scrollbar pr-8 pb-0.5">
        {eligibleFriends.map((fr) => {
          const selected = coFriendIds.includes(fr.id);
          const av = getFriendAvatarStyle(fr.colorToken, mode);
          return (
            <button
              key={fr.id}
              type="button"
              onClick={() => {
                triggerHaptic('tick');
                setSelectedFriendIds((prev) =>
                  prev.includes(fr.id)
                    ? prev.filter((id) => id !== fr.id)
                    : [...prev, fr.id],
                );
              }}
              className="min-h-[40px] pl-1.5 pr-3.5 rounded-full flex items-center gap-2 text-xs font-semibold shrink-0 cursor-pointer transition-colors"
              style={{
                backgroundColor: selected
                  ? 'var(--md-primary)'
                  : 'var(--md-surface-container-high)',
                color: selected ? 'var(--md-on-primary)' : 'var(--md-on-surface)',
              }}
            >
              <span
                className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold"
                style={selected ? { background: 'rgba(0,0,0,0.16)', color: 'inherit' } : av}
              >
                {selected ? (
                  <Check className="w-3.5 h-3.5" strokeWidth={2.8} />
                ) : (
                  fr.name.charAt(0).toUpperCase()
                )}
              </span>
              <span>{fr.name}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            triggerHaptic('tick');
            if (inlineFriendOpen && inlineFriendTarget === 'split') {
              setInlineFriendOpen(false);
            } else {
              setInlineFriendTarget('split');
              setInlineFriendOpen(true);
            }
          }}
          className="min-h-[40px] px-3 rounded-full flex items-center gap-1 text-xs font-semibold shrink-0 matte-well text-[var(--md-primary)] cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>New</span>
        </button>
      </div>

      {showInlineHere && (
        <div data-scroll-row className="flex items-center gap-2 pt-0.5">
          <div className="focus-ring-field flex-1 min-w-0 rounded-[16px] matte-well">
            <input
              ref={inlineFriendInputRef}
              type="text"
              enterKeyHint="done"
              value={inlineFriendName}
              onChange={(e) => setInlineFriendName(e.target.value)}
              onFocus={(e) => keepInputVisible(e.currentTarget)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCreateInlineFriend();
                }
              }}
              placeholder="Friend name..."
              className="w-full min-h-[42px] px-3.5 bg-transparent text-sm text-[var(--md-on-surface)] border-0 outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => handleCreateInlineFriend()}
            className="min-h-[42px] px-4 rounded-[16px] text-xs font-bold cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--md-primary-container)',
              color: 'var(--md-on-primary-container)',
            }}
          >
            Add
          </button>
        </div>
      )}

      {/* Anonymous Split Stepper fallback when friend_paid & 0 co-friends picked */}
      {isFriendPaidMode && coFriendIds.length === 0 && (
        <div className="rounded-[16px] px-3.5 py-2 matte-well flex items-center justify-between gap-2">
          <span className="text-xs text-[var(--md-on-surface-variant)]">
            Your share:{' '}
            <strong className="text-[var(--md-on-surface)] tabular-nums">
              {formatCurrency(computedSplits.myShare, currency)}
            </strong>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tick');
                setFriendPaidDivisor((d) => Math.max(2, d - 1));
              }}
              aria-label="Decrease split count"
              className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--md-surface-container)] cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="min-w-[34px] text-center font-display font-bold text-xs tabular-nums">
              ÷ {friendPaidDivisor}
            </span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tick');
                setFriendPaidDivisor((d) => Math.min(20, d + 1));
              }}
              aria-label="Increase split count"
              className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--md-surface-container)] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {coFriendIds.length > 0 && splitMethod === 'equal' && numericAmount > 0 && (
        <p className="text-[12.5px] text-[var(--md-on-surface-variant)] px-0.5 m-0 tabular-nums">
          Your spend:{' '}
          <strong className="text-[var(--md-on-surface)] font-semibold">
            {formatCurrency(computedSplits.myShare, currency)}
          </strong>{' '}
          · {coFriendIds.length}{' '}
          {isFriendPaidMode
            ? coFriendIds.length === 1
              ? `friend owes ${payerName}`
              : `friends owe ${payerName}`
            : coFriendIds.length === 1
              ? 'friend owes'
              : 'friends owe'}{' '}
          <strong
            style={{
              color: isFriendPaidMode ? 'var(--md-on-surface)' : 'var(--md-collect-fg)',
            }}
          >
            {formatCurrency(computedSplits.splits[0]?.amount ?? 0, currency)}
          </strong>
          {coFriendIds.length > 1 ? ' each' : ''}
        </p>
      )}

      {coFriendIds.length > 0 && splitMethod === 'custom' && (
        <div data-scroll-row className="rounded-[20px] p-3 matte-well space-y-2">
          {isFriendPaidMode && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--md-on-surface-variant)]">
                {payerName} (paid) share
              </span>
              <div className="focus-ring-field w-24 rounded-[12px] bg-[var(--md-surface-container)]">
                <input
                  type="text"
                  inputMode="decimal"
                  value={customPayerShareStr}
                  onFocus={(e) => keepInputVisible(e.currentTarget)}
                  onChange={(e) =>
                    setCustomPayerShareStr(sanitizeAmountInput(e.target.value))
                  }
                  className="w-full min-h-[36px] px-2.5 bg-transparent text-right font-display font-bold text-sm tabular-nums text-[var(--md-on-surface)] border-0 outline-none"
                />
              </div>
            </div>
          )}
          {includeMe && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--md-on-surface)]">
                Me (your spend)
              </span>
              <div className="focus-ring-field w-24 rounded-[12px] bg-[var(--md-surface-container)]">
                <input
                  type="text"
                  inputMode="decimal"
                  value={customMyShareStr}
                  onFocus={(e) => keepInputVisible(e.currentTarget)}
                  onChange={(e) =>
                    setCustomMyShareStr(sanitizeAmountInput(e.target.value))
                  }
                  className="w-full min-h-[36px] px-2.5 bg-transparent text-right font-display font-bold text-sm tabular-nums text-[var(--md-on-surface)] border-0 outline-none"
                />
              </div>
            </div>
          )}
          {coFriendIds.map((fid) => {
            const fName = allAvailableFriends.find((f) => f.id === fid)?.name ?? 'Friend';
            return (
              <div key={fid} className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--md-on-surface-variant)]">
                  {isFriendPaidMode ? `${fName} owes ${payerName}` : `${fName} owes`}
                </span>
                <div className="focus-ring-field w-24 rounded-[12px] bg-[var(--md-surface-container)]">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={customFriendStrs[fid] ?? ''}
                    onFocus={(e) => keepInputVisible(e.currentTarget)}
                    onChange={(e) =>
                      setCustomFriendStrs((prev) => ({
                        ...prev,
                        [fid]: sanitizeAmountInput(e.target.value),
                      }))
                    }
                    className="w-full min-h-[36px] px-2.5 bg-transparent text-right font-display font-bold text-sm tabular-nums text-[var(--md-on-surface)] border-0 outline-none"
                  />
                </div>
              </div>
            );
          })}
          {toPaise(computedSplits.customMismatch) !== 0 && (
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tick');
                  const diffPaise = toPaise(computedSplits.customMismatch);
                  if (expenseType === 'friend_paid') {
                    const cur = Math.max(0, toPaise(parseFloat(customPayerShareStr) || 0));
                    const next = cur + diffPaise;
                    if (next >= 0) {
                      setCustomPayerShareStr(String(fromPaise(next)));
                      return;
                    }
                  } else if (includeMe) {
                    const cur = Math.max(0, toPaise(parseFloat(customMyShareStr) || 0));
                    const next = cur + diffPaise;
                    if (next >= 0) {
                      setCustomMyShareStr(String(fromPaise(next)));
                      return;
                    }
                  }
                  const lastFriendId = coFriendIds[coFriendIds.length - 1];
                  if (lastFriendId) {
                    const cur = Math.max(0, toPaise(parseFloat(customFriendStrs[lastFriendId] || '0') || 0));
                    const next = cur + diffPaise;
                    if (next >= 0) {
                      setCustomFriendStrs((prev) => ({
                        ...prev,
                        [lastFriendId]: String(fromPaise(next)),
                      }));
                      return;
                    }
                  }
                  // Fallback when single target would go negative: reset to exact equal split
                  const totalPeople =
                    (expenseType === 'friend_paid' ? 1 : 0) +
                    coFriendIds.length +
                    (includeMe ? 1 : 0);
                  const eq = splitEqually(numericAmount, Math.max(1, totalPeople));
                  let cursor = 0;
                  if (expenseType === 'friend_paid') {
                    setCustomPayerShareStr(String(eq[cursor++] ?? 0));
                  }
                  if (includeMe) {
                    setCustomMyShareStr(String(eq[cursor++] ?? 0));
                  }
                  const nextMap: Record<string, string> = {};
                  coFriendIds.forEach((fid) => {
                    nextMap[fid] = String(eq[cursor++] ?? 0);
                  });
                  setCustomFriendStrs(nextMap);
                }}
                className="min-h-[28px] px-2.5 rounded-full text-[11px] font-bold cursor-pointer"
                style={{
                  backgroundColor: 'var(--md-primary-container)',
                  color: 'var(--md-on-primary-container)',
                }}
              >
                Auto-balance
              </button>
              <div
                className="text-[11.5px] font-semibold text-right tabular-nums"
                style={{ color: 'var(--md-owe-fg)' }}
              >
                {computedSplits.customMismatch > 0
                  ? `${formatCurrency(computedSplits.customMismatch, currency)} left to assign`
                  : `Over by ${formatCurrency(Math.abs(computedSplits.customMismatch), currency)}`}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitExpense();
  };

  const amountDigitChars = Math.max(1, (amountStr || '0').length);
  const heroFontClass =
    amountDigitChars >= 7
      ? 'text-[40px]'
      : amountDigitChars >= 5
        ? 'text-[48px]'
        : 'text-[56px]';

  return (
    <AnimatePresence>
      {open && (
        <MotionSheet
          asForm
          onSubmit={handleSubmit}
          onClose={onClose}
          ariaLabelledBy="quickadd-title"
          maxHeightClass="max-h-[92dvh]"
        >
          {(dragControls) => (
            <>
              {/* Symmetrical Opaque Draggable Header */}
              <div
                onPointerDown={(e) => dragControls.start(e)}
                className="px-5 pt-3 pb-2.5 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
              >
                <div className="w-10 h-1 rounded-full matte-handle mx-auto mb-3.5" aria-hidden="true" />
                <div className="flex items-center justify-between gap-2 min-h-[36px]">
                  {!editingExpense ? (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.92 }}
                      transition={SPRING_SNAPPY}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        triggerHaptic('tick');
                        const next = !smartTypeOpen;
                        setSmartTypeOpen(next);
                        if (next) {
                          window.setTimeout(() => {
                            smartInputRef.current?.focus({ preventScroll: true });
                            keepInputVisible(smartInputRef.current);
                          }, 80);
                        }
                      }}
                      aria-expanded={smartTypeOpen}
                      aria-label="Toggle smart quick type"
                      className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors shrink-0"
                      style={{
                        backgroundColor: smartTypeOpen
                          ? 'var(--md-primary)'
                          : 'var(--md-surface-container-high)',
                        color: smartTypeOpen ? 'var(--md-on-primary)' : 'var(--md-primary)',
                      }}
                    >
                      <TextCursorInput className="w-4 h-4" />
                    </motion.button>
                  ) : (
                    <div className="w-9 shrink-0" aria-hidden="true" />
                  )}

                  <h2
                    id="quickadd-title"
                    className="font-display font-bold text-[17px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0"
                  >
                    {editingExpense ? 'Edit expense' : 'Log expense'}
                  </h2>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    transition={SPRING_SNAPPY}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      triggerHaptic('tick');
                      onClose();
                    }}
                    aria-label="Close quick add"
                    className="w-9 h-9 rounded-full flex items-center justify-center matte-pill cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </motion.button>
                </div>
              </div>

              {/* Scrollable Matte Sheet Body */}
              <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar app-scroll px-5 pb-3 space-y-4">
                {/* Collapsible Smart Parser (Consistent spacing & zero jump) */}
                <AnimatePresence initial={false}>
                  {!editingExpense && smartTypeOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, transition: { duration: 0.08 } }}
                      transition={SPRING_SNAPPY}
                      data-scroll-row
                      className="space-y-2 overflow-hidden"
                    >
                      <div className="focus-ring-field rounded-[18px] pl-3.5 pr-1.5 py-1 flex items-center gap-2 matte-well">
                        <TextCursorInput className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                        <input
                          ref={smartInputRef}
                          type="text"
                          enterKeyHint="done"
                          value={smartLine}
                          onFocus={(e) => keepInputVisible(e.currentTarget)}
                          onChange={(e) => applySmartLine(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (smartParsed?.matched && computedSplits.valid) {
                                submitExpense();
                              } else {
                                amountInputRef.current?.focus({ preventScroll: true });
                                keepInputVisible(amountInputRef.current);
                              }
                            }
                          }}
                          placeholder='e.g. "250 to Rahul momos" or "600 split Aman Dev"'
                          aria-label="Smart quick entry line"
                          className="flex-1 min-w-0 min-h-[38px] bg-transparent text-[13px] text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)] border-0 outline-none"
                        />
                        {smartLine && computedSplits.valid && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('confirm');
                              submitExpense();
                            }}
                            aria-label="Instant log from smart entry"
                            className="min-h-[30px] px-2.5 rounded-full inline-flex items-center gap-1 text-[11px] font-bold cursor-pointer shrink-0"
                            style={{
                              background: 'var(--md-primary)',
                              color: 'var(--md-on-primary)',
                            }}
                          >
                            <span>Log</span>
                            <CornerDownLeft className="w-3 h-3" />
                          </button>
                        )}
                        {smartLine && (
                          <button
                            type="button"
                            onClick={() => setSmartLine('')}
                            aria-label="Clear smart line"
                            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {!smartLine && (
                        <div className="-mx-5 px-5 mask-fade-x flex items-center gap-1.5 overflow-x-auto no-scrollbar pr-8">
                          {smartStarterChips.map((example) => (
                            <button
                              key={example}
                              type="button"
                              onClick={() => {
                                triggerHaptic('tick');
                                applySmartLine(example);
                              }}
                              className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium matte-well text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)] cursor-pointer"
                            >
                              {example}
                            </button>
                          ))}
                        </div>
                      )}

                      {(smartParsed?.suggestedFriend || smartParsed?.matched) && (
                        <div className="flex flex-wrap items-center gap-1.5 px-0.5">
                          {smartParsed.suggestedFriend && (
                            <button
                              type="button"
                              onClick={handleAcceptSuggestedFriend}
                              className="px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer"
                              style={{
                                background: 'var(--md-primary-container)',
                                color: 'var(--md-on-primary-container)',
                              }}
                            >
                              Tap: {smartParsed.suggestedFriend}
                            </button>
                          )}
                          {smartParsed.matched && (
                            <>
                              <span
                                className="px-2 py-0.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1"
                                style={{
                                  background: 'var(--md-primary-container)',
                                  color: 'var(--md-on-primary-container)',
                                }}
                              >
                                <Check className="w-3 h-3" />
                                <span>
                                  {smartParsed.type === 'solo'
                                    ? 'Solo'
                                    : smartParsed.type === 'friend_paid'
                                      ? smartParsed.otherFriendNames.length > 0
                                        ? `Paid by ${smartParsed.paidByFriendName ?? 'friend'} · +${smartParsed.otherFriendNames.join(', ')}`
                                        : `Owe ${smartParsed.paidByFriendName ?? 'friend'}`
                                      : smartParsed.friendNames.length > 0
                                        ? `With ${smartParsed.friendNames.join(', ')}`
                                        : 'I paid'}
                                </span>
                              </span>
                              {smartParsed.amount > 0 && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold matte-well text-[var(--md-on-surface)] tabular-nums">
                                  {formatCurrency(
                                    computedSplits.myShare > 0
                                      ? computedSplits.myShare
                                      : smartParsed.amount,
                                    currency,
                                  )}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Unified 3-Way Mode Selector (Horizontal-only pill track) */}
                <SegmentedPill
                  layoutId="quickLogMode"
                  value={expenseType}
                  onChange={(nextType) => {
                    setExpenseType(nextType);
                    if (nextType === 'friend_paid' && !payerFriendId && allAvailableFriends[0]) {
                      setPayerFriendId(allAvailableFriends[0].id);
                    }
                  }}
                  options={[
                    { id: 'solo', label: 'Solo' },
                    { id: 'friend_paid', label: 'Friend paid' },
                    { id: 'i_paid', label: 'I paid' },
                  ]}
                />

                {/* Open, Borderless Hero Amount Stage (Auto-compacts when IME open so digits stay visible) */}
                <div
                  data-scroll-row
                  className={`flex flex-col items-center justify-center transition-all duration-150 ${
                    imeOpen ? 'py-2 space-y-2.5' : 'py-4 space-y-3.5'
                  }`}
                >
                  <motion.div
                    key={amountPulseKey}
                    initial={amountPulseKey > 0 ? { scale: 1.05 } : false}
                    animate={{ scale: 1 }}
                    transition={SPRING_EXPRESSIVE}
                    onClick={() => {
                      amountInputRef.current?.focus({ preventScroll: true });
                      keepInputVisible(amountInputRef.current);
                    }}
                    className="flex items-center justify-center gap-[2px] cursor-text will-change-transform"
                  >
                    <span
                      className={`font-display font-medium opacity-[0.48] text-[var(--md-on-surface)] self-start mt-[0.16em] leading-none shrink-0 ${
                        amountDigitChars >= 7
                          ? 'text-[22px]'
                          : amountDigitChars >= 5 || imeOpen
                            ? 'text-[26px]'
                            : 'text-[31px]'
                      }`}
                    >
                      {getCurrencyMeta(origCurrency).symbol}
                    </span>
                    {/* Stable mirror-grid wrapper keeps digits centered tightly next to currency symbol with zero caret jumps */}
                    <div className="inline-grid items-center justify-items-center">
                      <span
                        aria-hidden="true"
                        className={`col-start-1 row-start-1 invisible whitespace-pre px-0.5 font-display font-extrabold leading-none tracking-[-0.04em] tabular-nums min-w-[1.05ch] max-w-[9ch] ${
                          imeOpen && amountDigitChars < 5 ? 'text-[46px]' : heroFontClass
                        }`}
                      >
                        {amountStr || '0'}
                      </span>
                      <input
                        ref={amountInputRef}
                        type="text"
                        size={1}
                        inputMode="decimal"
                        enterKeyHint="next"
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        value={amountStr}
                        onFocus={(e) => keepInputVisible(e.currentTarget)}
                        onChange={(e) => setAmountStr(sanitizeAmountInput(e.target.value))}
                        placeholder="0"
                        aria-label="Expense amount"
                        style={{ caretColor: 'var(--md-primary)' }}
                        className={`col-start-1 row-start-1 w-full min-w-0 bg-transparent text-center font-display font-extrabold leading-none tracking-[-0.04em] tabular-nums text-[var(--md-on-surface)] placeholder:opacity-28 border-0 outline-none ${
                          imeOpen && amountDigitChars < 5 ? 'text-[46px]' : heroFontClass
                        }`}
                      />
                    </div>
                  </motion.div>

                  {isForeignCurrency && rawEnteredAmount > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveRailPanel('currency')}
                      className="text-[12px] font-medium text-[var(--md-on-surface-variant)] tabular-nums cursor-pointer"
                    >
                      {fxLoading
                        ? 'Fetching live rate…'
                        : activeFx
                          ? `≈ ${formatCurrency(numericAmount, currency)} · ${formatFxCaption(activeFx)}`
                          : `Tap Currency to set ${origCurrency} → ${effectiveBaseCode} rate`}
                    </button>
                  )}

                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    {[50, 100, 500].map((inc) => (
                      <motion.button
                        key={inc}
                        type="button"
                        whileTap={{ scale: 0.93 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => quickIncrement(inc)}
                        className="h-[31px] px-3.5 rounded-full text-[12px] font-semibold tabular-nums matte-well text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)] cursor-pointer transition-colors"
                      >
                        +{inc}
                      </motion.button>
                    ))}
                    {numericAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          setAmountStr('');
                        }}
                        className="h-[31px] px-2.5 rounded-full text-[12px] font-medium text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {/* Adaptive Friend Context (Smooth fade without popLayout jump) */}
                {expenseType === 'friend_paid' && (
                  <motion.div
                    key="ctx-friend-paid"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[12.5px] font-medium text-[var(--md-on-surface-variant)]">
                        Who paid?
                      </span>
                      <SegmentedPill
                        size="compact"
                        fullWidth={false}
                        layoutId="friendPaidSplitMode"
                        value={friendPaidSplitMode}
                        onChange={setFriendPaidSplitMode}
                        options={[
                          { id: 'exact', label: 'My share' },
                          { id: 'split', label: 'Split bill' },
                        ]}
                      />
                    </div>

                    {/* Circular Avatar Friend Chips */}
                    <div className="-mx-5 px-5 mask-fade-x flex items-center gap-2 overflow-x-auto no-scrollbar pr-8 pb-0.5">
                      {allAvailableFriends.map((fr) => {
                        const selected = payerFriendId === fr.id;
                        const av = getFriendAvatarStyle(fr.colorToken, mode);
                        return (
                          <button
                            key={fr.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic('tick');
                              setPayerFriendId(fr.id);
                              setSelectedFriendIds((prev) => prev.filter((id) => id !== fr.id));
                            }}
                            className="min-h-[40px] pl-1.5 pr-3.5 rounded-full flex items-center gap-2 text-xs font-semibold shrink-0 cursor-pointer transition-colors"
                            style={{
                              backgroundColor: selected
                                ? 'var(--md-primary)'
                                : 'var(--md-surface-container-high)',
                              color: selected ? 'var(--md-on-primary)' : 'var(--md-on-surface)',
                            }}
                          >
                            <span
                              className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold"
                              style={selected ? { background: 'rgba(0,0,0,0.16)', color: 'inherit' } : av}
                            >
                              {fr.name.charAt(0).toUpperCase()}
                            </span>
                            <span>{fr.name}</span>
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          if (inlineFriendOpen && inlineFriendTarget === 'payer') {
                            setInlineFriendOpen(false);
                          } else {
                            setInlineFriendTarget('payer');
                            setInlineFriendOpen(true);
                          }
                        }}
                        className="min-h-[40px] px-3 rounded-full flex items-center gap-1 text-xs font-semibold shrink-0 matte-well text-[var(--md-primary)] cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>New</span>
                      </button>
                    </div>

                    {inlineFriendOpen && inlineFriendTarget === 'payer' && (
                      <div data-scroll-row className="flex items-center gap-2 pt-0.5">
                        <div className="focus-ring-field flex-1 min-w-0 rounded-[16px] matte-well">
                          <input
                            ref={inlineFriendInputRef}
                            type="text"
                            enterKeyHint="done"
                            value={inlineFriendName}
                            onFocus={(e) => keepInputVisible(e.currentTarget)}
                            onChange={(e) => setInlineFriendName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleCreateInlineFriend();
                              }
                            }}
                            placeholder="Friend name..."
                            className="w-full min-h-[42px] px-3.5 bg-transparent text-sm text-[var(--md-on-surface)] border-0 outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCreateInlineFriend()}
                          className="min-h-[42px] px-4 rounded-[16px] text-xs font-bold cursor-pointer shrink-0"
                          style={{
                            backgroundColor: 'var(--md-primary-container)',
                            color: 'var(--md-on-primary-container)',
                          }}
                        >
                          Add
                        </button>
                      </div>
                    )}

                    {friendPaidSplitMode === 'split' &&
                      renderMultiSplitSection(
                        'Also in split',
                        allAvailableFriends.filter((f) => f.id !== payerFriendId),
                        inlineFriendOpen && inlineFriendTarget === 'split',
                        true,
                      )}
                  </motion.div>
                )}

                {expenseType === 'i_paid' && (
                  <motion.div
                    key="ctx-i-paid"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-3"
                  >
                    {renderMultiSplitSection(
                      'Split with',
                      allAvailableFriends,
                      inlineFriendOpen && inlineFriendTarget === 'split',
                      false,
                    )}
                  </motion.div>
                )}

                {/* Flat Edge-Masked Category Chips (Full-bleed horizontal alignment) */}
                <div className="-mx-5 px-5 mask-fade-x flex items-center gap-2 overflow-x-auto no-scrollbar pr-8 pb-0.5">
                  {EXPENSE_CATEGORIES.map((cat) => {
                    const active = category === cat.id;
                    const meta = getCategoryMeta(cat.id);
                    const Icon = meta.Icon;
                    return (
                      <motion.button
                        key={cat.id}
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => {
                          triggerHaptic('tick');
                          setCategory(cat.id);
                        }}
                        className={`min-h-[38px] px-3.5 flex items-center gap-1.5 text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                          active ? 'rounded-[14px]' : 'rounded-full'
                        }`}
                        style={{
                          backgroundColor: active
                            ? 'var(--md-primary)'
                            : 'var(--md-surface-container-high)',
                          color: active ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                        }}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{meta.label}</span>
                      </motion.button>
                    );
                  })}
                </div>

                {/* Combined Matte Bar: Note + Tucked Today Pill */}
                <div data-scroll-row className="space-y-2">
                  <div className="focus-ring-field rounded-[20px] pl-4 pr-1.5 py-1 flex items-center gap-2 matte-well">
                    <input
                      type="text"
                      enterKeyHint="done"
                      value={title}
                      onFocus={(e) => keepInputVisible(e.currentTarget)}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="What was it for?"
                      aria-label="Expense note"
                      className="flex-1 min-w-0 min-h-[42px] bg-transparent text-[14px] text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)] border-0 outline-none"
                    />

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tick');
                        setDateMenuOpen((v) => !v);
                      }}
                      aria-expanded={dateMenuOpen}
                      className="h-[34px] px-3 rounded-[14px] flex items-center gap-1.5 text-[12px] font-semibold card-surface text-[var(--md-on-surface)] cursor-pointer shrink-0"
                    >
                      <Calendar className="w-3.5 h-3.5 text-[var(--md-primary)]" />
                      <span>{formatRelativeDateLabel(dateISO)}</span>
                    </button>
                    <input
                      ref={dateInputRef}
                      type="date"
                      value={dateISO}
                      onChange={(e) => {
                        if (e.target.value) setDateISO(e.target.value);
                        setDateMenuOpen(false);
                      }}
                      aria-label="Expense date"
                      className="sr-only"
                    />
                  </div>

                  {dateMenuOpen && (
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          setDateISO(getTodayISO());
                          setDateMenuOpen(false);
                        }}
                        className="min-h-[32px] px-3 rounded-full text-xs font-semibold cursor-pointer"
                        style={{
                          background:
                            dateISO === getTodayISO()
                              ? 'var(--md-primary-container)'
                              : 'color-mix(in srgb, var(--md-on-surface) 6%, transparent)',
                          color:
                            dateISO === getTodayISO()
                              ? 'var(--md-on-primary-container)'
                              : 'var(--md-on-surface-variant)',
                        }}
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          setDateISO(getYesterdayISO());
                          setDateMenuOpen(false);
                        }}
                        className="min-h-[32px] px-3 rounded-full text-xs font-semibold cursor-pointer"
                        style={{
                          background:
                            dateISO === getYesterdayISO()
                              ? 'var(--md-primary-container)'
                              : 'color-mix(in srgb, var(--md-on-surface) 6%, transparent)',
                          color:
                            dateISO === getYesterdayISO()
                              ? 'var(--md-on-primary-container)'
                              : 'var(--md-on-surface-variant)',
                        }}
                      >
                        Yesterday
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          dateInputRef.current?.showPicker?.();
                          dateInputRef.current?.click();
                        }}
                        className="min-h-[32px] px-3 rounded-full text-xs font-semibold matte-well text-[var(--md-on-surface)] cursor-pointer"
                      >
                        Pick date…
                      </button>
                    </div>
                  )}
                  {(() => {
                    if (!lastSettlementByFriendId || expenseType === 'solo') return null;
                    const affectedIds =
                      expenseType === 'friend_paid'
                        ? [payerFriendId].filter(Boolean)
                        : coFriendIds;
                    const shifted = affectedIds
                      .map((id) => ({
                        name: allAvailableFriends.find((f) => f.id === id)?.name ?? 'Friend',
                        date: lastSettlementByFriendId[id],
                      }))
                      .filter((x): x is { name: string; date: string } => Boolean(x.date && dateISO <= x.date));
                    if (shifted.length === 0) return null;
                    const first = shifted[0];
                    return (
                      <p className="text-[11px] leading-snug text-[var(--md-on-surface-variant)] px-1 m-0">
                        Dated on or before {first.name}’s last settlement ({formatRelativeDateLabel(first.date)}) — earlier balance will shift.
                      </p>
                    );
                  })()}
                </div>

                {/* Quiet Progressive-Disclosure Metadata Rail (default muted, tints ONLY when customized) */}
                <div className="-mx-5 px-5 mask-fade-x flex items-center gap-1.5 overflow-x-auto no-scrollbar pr-8 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveRailPanel((p) => (p === 'group' ? 'none' : 'group'))}
                    className="h-8 px-3 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: selectedGroupObj || activeRailPanel === 'group' ? 'var(--md-primary-container)' : 'var(--md-surface-container-high)',
                      color: selectedGroupObj || activeRailPanel === 'group' ? 'var(--md-on-primary-container)' : 'var(--md-on-surface-variant)',
                    }}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>{selectedGroupObj ? selectedGroupObj.name : 'Group'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveRailPanel((p) => (p === 'currency' ? 'none' : 'currency'))}
                    className="h-8 px-3 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: isForeignCurrency || activeRailPanel === 'currency' ? 'var(--md-primary-container)' : 'var(--md-surface-container-high)',
                      color: isForeignCurrency || activeRailPanel === 'currency' ? 'var(--md-on-primary-container)' : 'var(--md-on-surface-variant)',
                    }}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>{origCurrency}</span>
                  </button>

                  {expenseType !== 'solo' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setMultiPayerEnabled(true);
                          setActiveRailPanel((p) => (p === 'payers' ? 'none' : 'payers'));
                        }}
                        className="h-8 px-3 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                        style={{
                          backgroundColor: multiPayerEnabled || activeRailPanel === 'payers' ? 'var(--md-primary-container)' : 'var(--md-surface-container-high)',
                          color: multiPayerEnabled || activeRailPanel === 'payers' ? 'var(--md-on-primary-container)' : 'var(--md-on-surface-variant)',
                        }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{multiPayerEnabled ? 'Multi-payer' : 'Payer'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveRailPanel((p) => (p === 'splitmode' ? 'none' : 'splitmode'))}
                        className="h-8 px-3 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                        style={{
                          backgroundColor: (advSplitMode !== 'equal' && advSplitMode !== 'exact') || activeRailPanel === 'splitmode' ? 'var(--md-primary-container)' : 'var(--md-surface-container-high)',
                          color: (advSplitMode !== 'equal' && advSplitMode !== 'exact') || activeRailPanel === 'splitmode' ? 'var(--md-on-primary-container)' : 'var(--md-on-surface-variant)',
                        }}
                      >
                        <span>
                          {advSplitMode === 'percent' ? '%' : advSplitMode === 'shares' ? 'Shares' : advSplitMode === 'adjustment' ? '+/-' : 'Split mode'}
                        </span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="h-8 px-3 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: receiptAttachment ? 'var(--md-primary-container)' : 'var(--md-surface-container-high)',
                      color: receiptAttachment ? 'var(--md-on-primary-container)' : 'var(--md-on-surface-variant)',
                    }}
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{receiptAttachment ? 'Photo ✓' : 'Photo'}</span>
                  </button>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handlePhotoPicked(e)}
                    className="sr-only"
                  />

                  <button
                    type="button"
                    onClick={() => setActiveRailPanel((p) => (p === 'note' ? 'none' : 'note'))}
                    className="h-8 px-3 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: notes.trim() || activeRailPanel === 'note' ? 'var(--md-primary-container)' : 'var(--md-surface-container-high)',
                      color: notes.trim() || activeRailPanel === 'note' ? 'var(--md-on-primary-container)' : 'var(--md-on-surface-variant)',
                    }}
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    <span>Note</span>
                  </button>
                </div>

                {/* Expandable Panel for Active Metadata Pill */}
                <AnimatePresence initial={false}>
                  {activeRailPanel === 'group' && (
                    <motion.div
                      key="rail-group"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={SPRING_SNAPPY}
                      className="matte-well rounded-[20px] p-3 flex flex-wrap gap-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setGroupId(null);
                          setActiveRailPanel('none');
                        }}
                        className="h-8 px-3 rounded-full text-xs font-semibold cursor-pointer"
                        style={{
                          backgroundColor: !groupId ? 'var(--md-primary)' : 'var(--md-surface-container)',
                          color: !groupId ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                        }}
                      >
                        Direct
                      </button>
                      {activeGroupsList.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setGroupId(g.id);
                            if (expenseType !== 'solo' && coFriendIds.length === 0) {
                              setSelectedFriendIds(g.memberIds);
                            }
                            if (!amountStr && g.defaultCurrency && g.defaultCurrency !== origCurrency) {
                              setActiveRailPanel('currency');
                            } else {
                              setActiveRailPanel('none');
                            }
                          }}
                          className="h-8 px-3 rounded-full text-xs font-semibold cursor-pointer"
                          style={{
                            backgroundColor: groupId === g.id ? 'var(--md-primary)' : 'var(--md-surface-container)',
                            color: groupId === g.id ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                          }}
                        >
                          {g.name}
                        </button>
                      ))}
                      {selectedGroupObj?.defaultCurrency &&
                        selectedGroupObj.defaultCurrency !== origCurrency &&
                        !amountStr && (
                          <button
                            type="button"
                            onClick={() => void handleSelectCurrency(selectedGroupObj.defaultCurrency!)}
                            className="h-8 px-3 rounded-full text-xs font-semibold cursor-pointer"
                            style={{
                              backgroundColor: 'var(--md-primary-container)',
                              color: 'var(--md-on-primary-container)',
                            }}
                          >
                            Switch to {selectedGroupObj.defaultCurrency}
                          </button>
                        )}
                      {activeGroupsList.length === 0 && (
                        <span className="text-xs text-[var(--md-on-surface-variant)] px-1 py-1">
                          Create a group under People → Groups first.
                        </span>
                      )}
                    </motion.div>
                  )}

                  {activeRailPanel === 'currency' && (
                    <motion.div
                      key="rail-currency"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={SPRING_SNAPPY}
                      className="matte-well rounded-[20px] p-3 space-y-2.5"
                    >
                      <input
                        type="text"
                        value={currencySearch}
                        onChange={(e) => setCurrencySearch(e.target.value)}
                        placeholder="Search currency (EUR, THB, JPY, USD…)"
                        className="w-full min-h-[38px] px-3 rounded-[12px] card-surface text-xs text-[var(--md-on-surface)] border-0 outline-none"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {currencyResults.map((c) => (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => void handleSelectCurrency(c.code)}
                            className="h-8 px-2.5 rounded-full text-[11.5px] font-semibold cursor-pointer"
                            style={{
                              backgroundColor: origCurrency === c.code ? 'var(--md-primary)' : 'var(--md-surface-container)',
                              color: origCurrency === c.code ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                            }}
                          >
                            {c.code} {c.symbol}
                          </button>
                        ))}
                      </div>
                      {isForeignCurrency && (
                        <div className="flex items-center gap-2 pt-1">
                          <span className="text-[11.5px] text-[var(--md-on-surface-variant)] shrink-0">
                            1 {origCurrency} =
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={manualRateStr}
                            onChange={(e) => {
                              const cleaned = sanitizeAmountInput(e.target.value);
                              setManualRateStr(cleaned);
                              const num = parseFloat(cleaned);
                              if (Number.isFinite(num) && num > 0) {
                                const fx = makeManualFx(origCurrency, effectiveBaseCode, num);
                                setActiveFx(fx);
                                onSaveFxRate?.(fx);
                              }
                            }}
                            placeholder="Rate"
                            className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-[10px] card-surface text-xs font-bold tabular-nums text-[var(--md-on-surface)] border-0 outline-none"
                          />
                          <span className="text-[11.5px] font-semibold text-[var(--md-on-surface-variant)]">
                            {effectiveBaseCode}
                          </span>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {activeRailPanel === 'payers' && expenseType !== 'solo' && (
                    <motion.div
                      key="rail-payers"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={SPRING_SNAPPY}
                      className="matte-well rounded-[20px] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--md-on-surface)]">
                          Who paid how much?{isForeignCurrency ? ` (${effectiveBaseCode})` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setMultiPayerEnabled(false);
                            setPayerAmounts({});
                            setActiveRailPanel('none');
                          }}
                          className="text-[11px] font-semibold text-[var(--md-primary)] cursor-pointer"
                        >
                          Single payer
                        </button>
                      </div>
                      {Array.from(new Set(['me', ...(expenseType === 'friend_paid' && payerFriendId ? [payerFriendId] : []), ...coFriendIds])).map((pid) => {
                        const label = pid === 'me' ? 'You' : allAvailableFriends.find((f) => f.id === pid)?.name ?? 'Friend';
                        return (
                          <div key={pid} className="flex items-center justify-between gap-2">
                            <span className="text-xs text-[var(--md-on-surface-variant)]">{label}</span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={payerAmounts[pid] ?? ''}
                              onChange={(e) =>
                                setPayerAmounts((prev) => ({ ...prev, [pid]: sanitizeAmountInput(e.target.value) }))
                              }
                              placeholder="0"
                              className="w-24 min-h-[34px] px-2.5 rounded-[10px] card-surface text-right font-display font-bold text-xs tabular-nums text-[var(--md-on-surface)] border-0 outline-none"
                            />
                          </div>
                        );
                      })}
                      {/* Animated GPU scaleX zero-sum balance bar */}
                      {numericAmount > 0 && (() => {
                        const paidSumPaise = Math.max(0, toPaise(numericAmount) - multiPayerCheck.diffPaise);
                        const ratio = Math.min(1, paidSumPaise / Math.max(1, toPaise(numericAmount)));
                        const barColor = multiPayerCheck.diffPaise === 0
                          ? 'var(--md-collect-fg)'
                          : multiPayerCheck.diffPaise < 0
                            ? 'var(--md-owe-fg)'
                            : 'var(--md-primary)';
                        return (
                          <div className="pt-1 space-y-1">
                            <div className="h-1.5 w-full rounded-full overflow-hidden bg-[var(--md-surface-container)]">
                              <motion.div
                                initial={false}
                                animate={{ scaleX: ratio }}
                                transition={SPRING_SNAPPY}
                                style={{ transformOrigin: 'left center', backgroundColor: barColor }}
                                className="h-full w-full rounded-full"
                              />
                            </div>
                          </div>
                        );
                      })()}
                      {multiPayerCheck.diffPaise !== 0 && (
                        <div className="flex items-center justify-between pt-0.5 text-[11.5px] font-semibold" style={{ color: 'var(--md-owe-fg)' }}>
                          <span>
                            {multiPayerCheck.diffPaise > 0
                              ? `${formatCurrency(fromPaise(multiPayerCheck.diffPaise), currency)} left`
                              : `Over by ${formatCurrency(fromPaise(Math.abs(multiPayerCheck.diffPaise)), currency)}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const ids = Array.from(new Set(['me', ...(expenseType === 'friend_paid' && payerFriendId ? [payerFriendId] : []), ...coFriendIds]));
                              const target = ids[ids.length - 1];
                              const next = Math.max(0, toPaise(parseFloat(payerAmounts[target] || '0') || 0) + multiPayerCheck.diffPaise);
                              setPayerAmounts((prev) => ({ ...prev, [target]: String(fromPaise(next)) }));
                            }}
                            className="px-2.5 py-1 rounded-full card-surface text-[var(--md-primary)] cursor-pointer"
                          >
                            Auto-balance
                          </button>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {activeRailPanel === 'splitmode' && expenseType !== 'solo' && (
                    <motion.div
                      key="rail-splitmode"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={SPRING_SNAPPY}
                      className="matte-well rounded-[20px] p-3 space-y-2.5"
                    >
                      <SegmentedPill
                        size="compact"
                        layoutId="advSplitMode"
                        value={advSplitMode}
                        onChange={(m) => {
                          setAdvSplitMode(m);
                          if (m === 'shares') {
                            const init: Record<string, string> = {};
                            advParticipantIds.forEach((id) => { init[id] = advSplitValues[id] || '1'; });
                            setAdvSplitValues(init);
                          }
                        }}
                        options={[
                          { id: 'equal', label: 'Equal' },
                          { id: 'percent', label: '%' },
                          { id: 'shares', label: 'Shares' },
                          { id: 'adjustment', label: '+/-' },
                        ]}
                      />
                      {(advSplitMode === 'percent' || advSplitMode === 'shares' || advSplitMode === 'adjustment') && (
                        <div className="space-y-1.5">
                          {advParticipantIds.map((pid) => {
                            const label = pid === 'me' ? 'You' : allAvailableFriends.find((f) => f.id === pid)?.name ?? 'Friend';
                            const preview = advSplitSolved?.shares[pid];
                            return (
                              <div key={pid} className="flex items-center justify-between gap-2">
                                <span className="text-xs text-[var(--md-on-surface-variant)] truncate">
                                  {label}
                                  {preview !== undefined ? ` (${formatCurrency(preview, currency)})` : ''}
                                </span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={advSplitValues[pid] ?? (advSplitMode === 'shares' ? '1' : '')}
                                  onChange={(e) =>
                                    setAdvSplitValues((prev) => ({
                                      ...prev,
                                      [pid]: e.target.value.replace(/[^0-9.-]/g, ''),
                                    }))
                                  }
                                  placeholder={advSplitMode === 'percent' ? '0' : advSplitMode === 'shares' ? '1' : '+/-0'}
                                  className="w-20 min-h-[34px] px-2.5 rounded-[10px] card-surface text-right font-display font-bold text-xs tabular-nums text-[var(--md-on-surface)] border-0 outline-none"
                                />
                              </div>
                            );
                          })}
                          {advSplitSolved?.error && (
                            <p className="text-[11px] font-semibold m-0 pt-0.5" style={{ color: 'var(--md-owe-fg)' }}>
                              {advSplitSolved.error}
                            </p>
                          )}
                        </div>
                      )}
                    </motion.div>
                  )}

                  {activeRailPanel === 'note' && (
                    <motion.div
                      key="rail-note"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={SPRING_SNAPPY}
                      className="matte-well rounded-[18px] p-2.5"
                    >
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Add optional details, booking ref, or context…"
                        className="w-full bg-transparent text-xs text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)] border-0 outline-none resize-none"
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* 1-Tap Default Ratio Chip + Live "Your burn" Truth Line */}
              {(() => {
                const defaultGroupPct =
                  expenseType !== 'solo' &&
                  selectedGroupObj?.defaultSplit?.mode === 'percent' &&
                  selectedGroupObj.defaultSplit.inputs.length > 0
                    ? selectedGroupObj.defaultSplit.inputs
                    : null;
                const singleFriendId =
                  expenseType === 'i_paid' && coFriendIds.length === 1
                    ? coFriendIds[0]
                    : expenseType === 'friend_paid' && coFriendIds.length === 0 && payerFriendId
                      ? payerFriendId
                      : null;
                const singleFriend = singleFriendId
                  ? allAvailableFriends.find((f) => f.id === singleFriendId)
                  : null;
                const defaultOneOnOnePct =
                  !defaultGroupPct &&
                  singleFriend &&
                  typeof singleFriend.defaultSplitRatioWithMe === 'number' &&
                  singleFriend.defaultSplitRatioWithMe > 0 &&
                  singleFriend.defaultSplitRatioWithMe < 100
                    ? singleFriend.defaultSplitRatioWithMe
                    : null;
                const hasDefaultChip = Boolean(defaultGroupPct || defaultOneOnOnePct !== null);
                const myBurnVal =
                  advSplitSolved && advSplitMode !== 'equal' && advSplitMode !== 'exact'
                    ? includeMe
                      ? advSplitSolved.shares.me ?? 0
                      : 0
                    : computedSplits.myShare;
                const myPaidOutOfPocket =
                  expenseType === 'solo'
                    ? numericAmount
                    : multiPayerEnabled
                      ? roundCurrency(parseFloat(payerAmounts.me ?? '0') || 0)
                      : expenseType === 'i_paid'
                        ? numericAmount
                        : 0;
                const showTruthLine = numericAmount > 0 && (expenseType !== 'solo' || (isForeignCurrency && Boolean(activeFx)));

                if (!hasDefaultChip && !showTruthLine) return null;
                return (
                  <div className="px-5 pt-1.5 flex items-center justify-between gap-2 text-[11.5px] shrink-0">
                    <div className="min-w-0 truncate text-[var(--md-on-surface-variant)] tabular-nums">
                      {showTruthLine && (
                        <>
                          <span>
                            Your burn:{' '}
                            <strong className="text-[var(--md-on-surface)] font-display font-bold">
                              {formatCurrency(myBurnVal, currency)}
                            </strong>
                          </span>
                          {expenseType !== 'solo' && (
                            <span> · Out of pocket {formatCurrency(myPaidOutOfPocket, currency)}</span>
                          )}
                          {isForeignCurrency && activeFx && (
                            <span> · {formatFxCaption(activeFx)}</span>
                          )}
                        </>
                      )}
                    </div>
                    {hasDefaultChip && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          setAdvSplitMode('percent');
                          if (defaultGroupPct) {
                            const nextMap: Record<string, string> = {};
                            defaultGroupPct.forEach((inp) => {
                              nextMap[inp.participantId] = String(inp.value);
                            });
                            setAdvSplitValues(nextMap);
                          } else if (defaultOneOnOnePct !== null && singleFriend) {
                            setAdvSplitValues({
                              me: String(defaultOneOnOnePct),
                              [singleFriend.id]: String(Math.max(0, 100 - defaultOneOnOnePct)),
                            });
                          }
                          setActiveRailPanel('splitmode');
                        }}
                        className="h-7 px-2.5 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--md-primary-container)',
                          color: 'var(--md-on-primary-container)',
                        }}
                      >
                        {defaultGroupPct
                          ? 'Apply default ratio'
                          : `Use ${defaultOneOnOnePct}/${100 - (defaultOneOnOnePct ?? 50)}%`}
                      </button>
                    )}
                  </div>
                );
              })()}

              {/* Flat Solid 54px Primary Save CTA */}
              <div
                className="px-5 pt-2 shrink-0 flex items-center gap-2.5"
                style={{
                  paddingBottom: imeOpen
                    ? '0.65rem'
                    : 'max(1.25rem, var(--safe-bottom))',
                }}
              >
              {editingExpense && (
                <button
                  type="button"
                  onClick={() => {
                    if (!confirmDelete) {
                      triggerHaptic('tick');
                      setConfirmDelete(true);
                      return;
                    }
                    onDelete(editingExpense.id);
                    onClose();
                  }}
                  aria-label="Delete expense"
                  className="h-[54px] px-4 rounded-full font-semibold text-sm flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                  style={{
                    backgroundColor: confirmDelete
                      ? 'var(--md-owe-bg)'
                      : 'var(--md-surface-container-high)',
                    color: confirmDelete ? 'var(--md-owe-fg)' : 'var(--md-on-surface-variant)',
                  }}
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{confirmDelete ? 'Confirm' : 'Delete'}</span>
                </button>
              )}

              <motion.button
                type="submit"
                whileTap={{ scale: 0.96, borderRadius: '18px' }}
                transition={SPRING_SNAPPY}
                disabled={!(advSplitSolved ? advSplitSolved.valid && numericAmount > 0 : computedSplits.valid) || !multiPayerCheck.valid}
                className="flex-1 h-[54px] px-5 rounded-full font-display font-bold text-[15.5px] flex items-center justify-center gap-2 cursor-pointer transition-colors"
                style={{
                  backgroundColor:
                    (advSplitSolved ? advSplitSolved.valid && numericAmount > 0 : computedSplits.valid) && multiPayerCheck.valid
                      ? 'var(--md-primary)'
                      : 'var(--md-surface-container-high)',
                  color:
                    (advSplitSolved ? advSplitSolved.valid && numericAmount > 0 : computedSplits.valid) && multiPayerCheck.valid
                      ? 'var(--md-on-primary)'
                      : 'var(--md-on-surface-variant)',
                }}
              >
                {(advSplitSolved ? advSplitSolved.valid && numericAmount > 0 : computedSplits.valid) && multiPayerCheck.valid && <Check className="w-4 h-4" strokeWidth={2.7} />}
                <span className="truncate">{saveLabel}</span>
              </motion.button>
            </div>
            </>
          )}
        </MotionSheet>
      )}
    </AnimatePresence>
  );
});

QuickAddSheet.displayName = 'QuickAddSheet';
