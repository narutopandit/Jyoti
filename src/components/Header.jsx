import styles from './Header.module.css';

export default function Header({ period, isLoading, isNavOpen, onOpenNav, onCloseNav }) {
  return (
    <header className={styles.header}>
      <div className={styles.topbar}>
        <span className={styles.topMonogram} aria-hidden="true">
          JP
        </span>
        <span className={styles.topTitle}>Sales overview</span>
        <button
          type="button"
          className={styles.menuButton}
          aria-label={isNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-controls="app-sidebar"
          aria-expanded={isNavOpen}
          onClick={isNavOpen ? onCloseNav : onOpenNav}
        >
          <svg width="20" height="14" viewBox="0 0 20 14" aria-hidden="true" focusable="false">
            <path
              d="M1 1h18M1 7h18M1 13h18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.titleBlock}>
          <h1 id="page-title" className={styles.title}>
            Sales overview
          </h1>
          <p className={styles.subtitle}>
            <span>Performance and transaction activity</span>
            {period ? (
              <>
                <span className={styles.subtitleDivider} aria-hidden="true" />
                <span>{period}</span>
              </>
            ) : null}
          </p>
        </div>

        <p className={styles.period} aria-label="Reporting period">
          {period || (isLoading ? 'Loading period' : 'Period unavailable')}
        </p>
      </div>
    </header>
  );
}
