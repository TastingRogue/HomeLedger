/**
 * API functions for savings goals management.
 * Uses apiGet/apiPost/apiPut from the client module.
 */

import { apiGet, apiPost, apiPut } from './client';

// ─── Types ───

export type TrackingMode = 'manual' | 'accounts' | 'monthly_expenses';
export type GoalType = 'Lista de Deseos' | 'Deuda';
export type GoalStatus = 'Activa' | 'Completada';

export interface GoalData {
  trackingMode?: TrackingMode;
  linkedAccountIds?: number[];
  id: number;
  userId?: number;
  name: string;
  targetAmount: number;
  savedAmount: number;
  type: GoalType;
  deadline: string | null;
  status: GoalStatus;
  progress: number;
  period?: string | null;
  trackingState?: 'within_limit' | 'over_limit' | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateGoalPayload {
  trackingMode?: TrackingMode;
  linkedAccountIds?: number[];
  name: string;
  targetAmount: number;
  type: GoalType;
  deadline?: string;
}

export interface UpdateGoalPayload {
  trackingMode?: TrackingMode;
  linkedAccountIds?: number[];
  name?: string;
  targetAmount?: number;
  type?: GoalType;
  deadline?: string | null;
}

export interface FundGoalPayload {
  amount: number;
}

export interface FundGoalResponse extends GoalData {
  fundedAmount: number;
}

export interface WithdrawGoalResponse extends GoalData {
  withdrawnAmount: number;
}

// ─── API Functions ───

/** List all goals for the authenticated user */
export function listGoals(): Promise<GoalData[]> {
  return apiGet<GoalData[]>('/goals');
}

/** Create a new savings goal */
export function createGoal(input: CreateGoalPayload): Promise<GoalData> {
  return apiPost<GoalData>('/goals', input);
}

/** Update an existing goal */
export function updateGoal(id: number, input: UpdateGoalPayload): Promise<GoalData> {
  return apiPut<GoalData>(`/goals/${id}`, input);
}

/** Fund a goal (assign savings). Server caps at targetAmount - savedAmount. */
export function fundGoal(id: number, payload: FundGoalPayload): Promise<FundGoalResponse> {
  return apiPost<FundGoalResponse>(`/goals/${id}/fund`, payload);
}

/** Withdraw funds from a goal. Server caps at savedAmount (floor of 0). */
export function withdrawGoal(id: number, payload: FundGoalPayload): Promise<WithdrawGoalResponse> {
  return apiPost<WithdrawGoalResponse>(`/goals/${id}/withdraw`, payload);
}

// ─── Forecast (P4.8) ───

export interface GoalForecast {
  goalId: number;
  targetAmount: number;
  savedAmount: number;
  remaining: number;
  monthlyContribution: number;
  estimated: boolean;
  monthsToComplete: number | null;
  estimatedDate: string | null;
  deadline: string | null;
  onTrackForDeadline: boolean | null;
  alreadyComplete: boolean;
}

/** Goal completion forecast; optionally pass a planned monthly contribution. */
export function getGoalForecast(id: number, monthly?: number): Promise<GoalForecast> {
  return apiGet<GoalForecast>(`/goals/${id}/forecast`, monthly != null ? { monthly } : undefined);
}
