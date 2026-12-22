import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Our own text sizes, so "text-small text-muted" keeps both.
const merge = extendTailwindMerge({
  extend: { classGroups: { 'font-size': [{ text: ['caption', 'small', 'body', 'heading', 'display'] }] } },
});

export const cn = (...classes: ClassValue[]) => merge(clsx(classes));
