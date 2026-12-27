/**
 * API functions for alerts/notifications management.
 * Uses apiGet/apiPatch from the client module.
 */

import { apiGet, apiPatch, apiPost, apiDelete } from './client';

// ─── Types ───

export type AlertType =
  | 'balance_low'
  | 'credit_high'
  | 'payment_due'
  | 'payment_overdue'
  | 'goal_completed'
  | 'budget_threshold'
  | 'budget_exceeded'
  | 'budget_change';

export type AlertSeverity = 'warning' | 'critical' | 'info';

export interface AlertData {
  id: number;
  userId: number;
  type: AlertType;
  title: string;
  message: string;
  severity: AlertSeverity;
  data: Record<string, unknown> | null;
  isRead: boolean;
  hash: string;
  createdAt: string;
}

export interface AlertSettings {
  balanceLow: boolean;
  creditHigh: boolean;
  paymentDue: boolean;
  paymentOverdue: boolean;
  goalCompleted: boolean;
}

// ─── API Functions ───

/** List all alerts for the authenticated user */
export function listAlerts(): Promise<AlertData[]> {
  return apiGet<AlertData[]>('/alerts');
}

/** Mark a single alert as read */
export async function markAlertAsRead(id: number): Promise<void> {
  await apiPatch(`/alerts/${id}/read`);
}

/** Mark all alerts as read */
export async function markAllAlertsAsRead(): Promise<void> {
  await apiPatch('/alerts/read-all');
}

/** Get alert configuration settings */
export function getAlertSettings(): Promise<AlertSettings> {
  return apiGet<AlertSettings>('/alerts/settings');
}

/** Update alert configuration settings */
export function updateAlertSettings(settings: AlertSettings): Promise<AlertSettings> {
  return apiPatch<AlertSettings>('/alerts/settings', settings);
}

export function deleteAllAlerts(throughId: number): Promise<{ deleted: number }> {
  return apiDelete('/alerts/all?throughId=' + throughId);
}

/** Delete an alert */
export async function deleteAlert(id: number): Promise<void> {
  await apiDelete(`/alerts/${id}`);
}

/** Manually trigger alert evaluation */
export function evaluateAlerts(): Promise<{ generated: number }> {
  return apiPost<{ generated: number }>('/alerts/evaluate', {});
}
