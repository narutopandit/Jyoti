import { SNAPSHOT_SUMMARY, SNAPSHOT_TRANSACTIONS } from '../data/snapshot.js';

const DEFAULT_API_BASE_URL = 'http://localhost:8768';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, '');

async function requestJson(path, signal) {
  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw error;
    }
    throw new Error('Could not reach the dashboard API.');
  }

  if (!response.ok) {
    throw new Error(`The dashboard API responded with ${response.status} for ${path}.`);
  }

  return response.json();
}

function assertSummary(summary) {
  const required = ['total_sales_inr', 'completed_transactions', 'pending_transactions'];
  const isComplete = summary && required.every((key) => Number.isFinite(summary[key]));

  if (!isComplete) {
    throw new Error('The summary endpoint returned an unexpected payload.');
  }

  return summary;
}

export function getSnapshotData() {
  if (!Array.isArray(SNAPSHOT_TRANSACTIONS)) {
    throw new Error('The bundled snapshot has no transactions.');
  }

  const summary = assertSummary(SNAPSHOT_SUMMARY);

  return {
    summary,
    transactions: SNAPSHOT_TRANSACTIONS,
    snapshotAsOf: summary.as_of ?? null,
  };
}

export async function fetchDashboardData(signal) {
  const [summary, transactions] = await Promise.all([
    requestJson('/api/summary', signal),
    requestJson('/api/transactions', signal),
  ]);

  if (!Array.isArray(transactions)) {
    throw new Error('The transactions endpoint returned an unexpected payload.');
  }

  return { summary: assertSummary(summary), transactions };
}
