// Bundled copy of the supplied read-only API payloads.
// Used only when the live API cannot be reached, so the dashboard still renders the
// real supplied records instead of an empty error state.
import summaryJson from '../../mock-backend/summary.json';
import transactionsJson from '../../mock-backend/transactions.json';

export const SNAPSHOT_SUMMARY = summaryJson;
export const SNAPSHOT_TRANSACTIONS = transactionsJson;
