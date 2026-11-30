import { formatDate, formatInr } from '../lib/formatters.js';
import styles from './TransactionTable.module.css';

const STATUS_OPTIONS = ['All', 'Completed', 'Pending', 'Refunded', 'Failed'];

export default function TransactionTable({
  id,
  transactions,
  totalCount,
  filters,
  dateBounds,
  onFilterChange,
  onReset,
}) {
  const isFiltered =
    filters.status !== 'All' || filters.from !== '' || filters.to !== '' || filters.sort !== 'newest';

  return (
    <section id={id} className={styles.panel} aria-labelledby="transactions-heading">
      <div className={styles.panelHead}>
        <div>
          <h2 id="transactions-heading" className={styles.title}>
            Recent transactions
          </h2>
          <p className={styles.subtitle}>Filter by status and date, then order the results.</p>
        </div>
      </div>

      <div className={styles.toolbar} role="group" aria-label="Transaction filters">
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="status-filter">
            Status
          </label>
          <select
            id="status-filter"
            className={styles.control}
            value={filters.status}
            onChange={(event) => onFilterChange({ status: event.target.value })}
          >
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="from-date">
            From
          </label>
          <input
            id="from-date"
            className={styles.control}
            type="date"
            value={filters.from}
            min={dateBounds.min}
            max={dateBounds.max}
            onChange={(event) => onFilterChange({ from: event.target.value })}
          />
        </div>

        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="to-date">
            To
          </label>
          <input
            id="to-date"
            className={styles.control}
            type="date"
            value={filters.to}
            min={dateBounds.min}
            max={dateBounds.max}
            onChange={(event) => onFilterChange({ to: event.target.value })}
          />
        </div>

        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="sort-order">
            Sort by date
          </label>
          <select
            id="sort-order"
            className={styles.control}
            value={filters.sort}
            onChange={(event) => onFilterChange({ sort: event.target.value })}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>

        <button type="button" className={styles.resetButton} onClick={onReset} disabled={!isFiltered}>
          Reset filters
        </button>
      </div>

      <p className={styles.resultSummary} role="status">
        Showing <strong>{transactions.length}</strong> of <strong>{totalCount}</strong> transactions
      </p>

      {transactions.length === 0 ? (
        <div className={styles.empty}>
          <h3 className={styles.emptyTitle}>No transactions match these filters</h3>
          <p className={styles.emptyText}>Try a different status or widen the date range.</p>
          <button type="button" className={styles.emptyButton} onClick={onReset}>
            Reset filters
          </button>
        </div>
      ) : (
        <div className={styles.scrollArea}>
          <table className={styles.table}>
            <caption className="visuallyHidden">
              Transactions for November 2026 with customer, product, date, status and amount
            </caption>
            <thead>
              <tr>
                <th scope="col">Transaction</th>
                <th scope="col">Customer</th>
                <th scope="col">Product</th>
                <th scope="col">Date</th>
                <th scope="col">Status</th>
                <th scope="col" className={styles.amountHeader}>
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((transaction) => (
                <tr key={transaction.transaction_id}>
                  <td className={styles.idCell}>{transaction.transaction_id}</td>
                  <td>{transaction.customer}</td>
                  <td className={styles.productCell}>{transaction.product}</td>
                  <td className={styles.dateCell}>
                    <time dateTime={transaction.date}>{formatDate(transaction.date)}</time>
                  </td>
                  <td>
                    <span className={styles.status} data-status={transaction.status}>
                      <span className={styles.statusDot} aria-hidden="true" />
                      {transaction.status}
                    </span>
                  </td>
                  <td className={styles.amountCell}>{formatInr(transaction.amount_inr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
