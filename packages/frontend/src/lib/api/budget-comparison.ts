export type ComparisonRow = { categoryId: number; actual: number; previous: number; difference: number; percent: number | null };
export type BudgetComparison = { month: string; previousMonth: string; currentStart: string; currentEnd: string; previousStart: string; previousEnd: string; isCurrent: boolean; isFuture: boolean; mode: 'full' | 'elapsed'; rows: ComparisonRow[] };
export type CategoryHistory = (ComparisonRow & { month: string; start: string; end: string; isCurrent: boolean; isFuture: boolean })[];
export type ComparisonRule = { categoryId: number; enabled: boolean; percentThreshold: number; minimumDifference: number };
