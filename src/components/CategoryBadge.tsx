import React from 'react';
import {
  CarFront,
  Clapperboard,
  Coffee,
  Layers,
  Receipt,
  ShoppingBag,
  Ticket,
  UtensilsCrossed,
} from 'lucide-react';
import type { ExpenseCategory } from '../types/ledger';

const CATEGORY_META: Record<
  ExpenseCategory,
  {
    Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    label: string;
    tintFg: string;
    barColor: string;
  }
> = {
  food: {
    Icon: UtensilsCrossed,
    label: 'Food',
    tintFg: 'var(--md-on-surface)',
    barColor: 'var(--md-primary)',
  },
  snacks: {
    Icon: Coffee,
    label: 'Chai & Snacks',
    tintFg: 'var(--md-on-surface)',
    barColor: 'color-mix(in srgb, var(--md-primary) 78%, var(--md-on-surface-variant))',
  },
  outing: {
    Icon: Ticket,
    label: 'Hangouts',
    tintFg: 'var(--md-on-surface)',
    barColor: 'color-mix(in srgb, var(--md-primary) 58%, var(--md-on-surface-variant))',
  },
  travel: {
    Icon: CarFront,
    label: 'Travel',
    tintFg: 'var(--md-on-surface)',
    barColor: 'color-mix(in srgb, var(--md-primary) 42%, var(--md-on-surface-variant))',
  },
  shopping: {
    Icon: ShoppingBag,
    label: 'Shopping',
    tintFg: 'var(--md-on-surface)',
    barColor: 'color-mix(in srgb, var(--md-primary) 68%, var(--md-on-surface-variant))',
  },
  entertainment: {
    Icon: Clapperboard,
    label: 'Entertainment',
    tintFg: 'var(--md-on-surface)',
    barColor: 'color-mix(in srgb, var(--md-primary) 48%, var(--md-on-surface-variant))',
  },
  bills: {
    Icon: Receipt,
    label: 'Bills',
    tintFg: 'var(--md-on-surface)',
    barColor: 'color-mix(in srgb, var(--md-primary) 34%, var(--md-on-surface-variant))',
  },
  other: {
    Icon: Layers,
    label: 'Other',
    tintFg: 'var(--md-on-surface-variant)',
    barColor: 'var(--md-on-surface-variant)',
  },
};

export function getCategoryMeta(category: ExpenseCategory) {
  return CATEGORY_META[category] ?? CATEGORY_META.other;
}

interface CategoryBadgeProps {
  category: ExpenseCategory;
  size?: 'sm' | 'md';
}

export const CategoryBadge: React.FC<CategoryBadgeProps> = ({ category, size = 'md' }) => {
  const { Icon, tintFg } = getCategoryMeta(category);
  const boxSize = size === 'sm' ? 'w-9 h-9 rounded-[12px]' : 'w-10 h-10 rounded-[14px]';
  const iconSize = size === 'sm' ? 'w-4 h-4' : 'w-[18px] h-[18px]';

  return (
    <div
      aria-hidden="true"
      className={`${boxSize} matte-well flex items-center justify-center shrink-0`}
      style={{ color: tintFg }}
    >
      <Icon className={iconSize} strokeWidth={1.85} />
    </div>
  );
};
