import { useMemo, useState } from 'react';
import SummaryCard from './SummaryCard.jsx';
import TransactionTable from './TransactionTable.jsx';
import { API_BASE_URL } from '../lib/api.js';
import { formatCount, formatDate, formatInr } from '../lib/formatters.js';
import styles from './Dashboard.module.css';

const DEFAULT_FILTERS = {
  status: 'All',
  from: '',
  to: '',
  sort: 'newest',
};

function filterAndSort(transactions, filters) {
  const filtered = transactions.filter((transaction) => {
    if (filters.status !== 'All' && transaction.status !== filters.status) {
      return false;
    }

    if (filters.from && transaction.date < filters.from) {
      return false;
    }

    if (filters.to && transaction.date > filters.to) {
      return false;
    }

    return true;
  });

  return filtered.sort((first, second) => {
    const byDate = first.date.localeCompare(second.date);

    if (byDate !== 0) {
      return filters.sort === 'oldest' ? byDate : -byDate;
    }

    return filters.sort === 'oldest'
      ? first.transaction_id.localeCompare(second.transaction_id)
      : second.transaction_id.localeCompare(first.transaction_id);
  });
}

function DashboardSkeleton() {
  return (
    <div aria-hidden="true">
      <div className={styles.skeletonCards}>
        <div className={styles.skeletonCard} />
        <div className={styles.skeletonCard} />
        <div className={styles.skeletonCard} />
      </div>
      <div className={styles.skeletonPanel}>
        <div className={styles.skeletonLine} />
        <div className={styles.skeletonLineShort} />
        <div className={styles.skeletonRows}>
          <div className={styles.skeletonRow} />
          <div className={styles.skeletonRow} />
          <div className={styles.skeletonRow} />
          <div className={styles.skeletonRow} />
          <div className={styles.skeletonRow} />
        </div>
      </div>
    </div>
  );
}

export default function Dashboard({
  id,
  summary,
  transactions,
  isLoading,
  error,
  isUsingSnapshot,
  snapshotAsOf,
  onRetry,
}) {
  const [filters, setFilters] = useState(DEFAULT_FILTERS);

  const visibleTransactions = useMemo(
    () => filterAndSort(transactions, filters),
    [transactions, filters],
  );

  const dateBounds = useMemo(() => {
    if (transactions.length === 0) {
      return { min: undefined, max: undefined };
    }

    const dates = transactions.map((transaction) => transaction.date);
    return { min: dates.reduce((min, date) => (date < min ? date : min)), max: dates.reduce((max, date) => (date > max ? date : max)) };
  }, [transactions]);

  const handleFilterChange = (patch) => {
    setFilters((previous) => ({ ...previous, ...patch }));
  };

  const handleReset = () => {
    setFilters(DEFAULT_FILTERS);
  };

  const hasError = Boolean(error) || (!isLoading && !summary);

  return (
    <main
      id={id}
      className={styles.dashboard}
      tabIndex={-1}
      aria-labelledby="page-title"
      aria-busy={isLoading}
    >
      {isLoading ? (
        <>
          <p className={styles.loadingStatus} role="status">
            Loading dashboard data…
          </p>
          <DashboardSkeleton />
        </>
      ) : null}

      {!isLoading && hasError ? (
        <div className={styles.errorPanel} role="alert">
          <h2 className={styles.errorTitle}>Dashboard data could not be loaded</h2>
          <p className={styles.errorText}>
            {error ? error.message : 'The summary endpoint did not return any metrics.'} Check that the
            local read-only API is running and answering at{' '}
            <code className={styles.code}>{API_BASE_URL}</code>.
          </p>
          <p className={styles.errorHint}>
            Start it with <code className={styles.code}>python mock-backend/server.py</code>, then try again.
          </p>
          <button type="button" className={styles.retryButton} onClick={onRetry}>
            Try again
          </button>
        </div>
      ) : null}

      {!isLoading && !hasError && isUsingSnapshot ? (
        <div className={styles.snapshotNotice} role="status">
          <p className={styles.snapshotText}>
            Live API unavailable at <code className={styles.code}>{API_BASE_URL}</code> — showing the
            bundled data snapshot
            {snapshotAsOf ? ` as of ${formatDate(snapshotAsOf)}` : ''}. These are the supplied
            transaction records, not live figures.
          </p>
          <button type="button" className={styles.snapshotButton} onClick={onRetry}>
            Try live API again
          </button>
        </div>
      ) : null}

      {!isLoading && !hasError ? (
        <>
          <section id="overview" className={styles.cards} aria-label="Sales summary">
            <SummaryCard
              label="Total sales"
              value={formatInr(summary.total_sales_inr)}
              hint="Completed transactions only"
            />
            <SummaryCard
              label="Completed"
              value={formatCount(summary.completed_transactions)}
              hint="Paid in full"
            />
            <SummaryCard
              label="Pending"
              value={formatCount(summary.pending_transactions)}
              hint="Awaiting payment"
            />
          </section>

          <TransactionTable
            id="transactions"
            transactions={visibleTransactions}
            totalCount={transactions.length}
            filters={filters}
            dateBounds={dateBounds}
            onFilterChange={handleFilterChange}
            onReset={handleReset}
          />
        </>
      ) : null}
    </main>
  );
}
