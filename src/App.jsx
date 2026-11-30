import { useCallback, useEffect, useState } from 'react';
import Header from './components/Header.jsx';
import Sidebar from './components/Sidebar.jsx';
import Dashboard from './components/Dashboard.jsx';
import useDashboardData from './hooks/useDashboardData.js';
import { formatPeriod } from './lib/formatters.js';
import styles from './styles/App.module.css';

export default function App() {
  const { summary, transactions, isLoading, error, isUsingSnapshot, snapshotAsOf, retry } =
    useDashboardData();
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [activeNav, setActiveNav] = useState('overview');

  const openNav = useCallback(() => setIsNavOpen(true), []);
  const closeNav = useCallback(() => setIsNavOpen(false), []);

  useEffect(() => {
    if (!isNavOpen) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        closeNav();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.body.classList.add('nav-lock');

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.classList.remove('nav-lock');
    };
  }, [isNavOpen, closeNav]);

  const handleNavigate = useCallback((itemId) => {
    setActiveNav(itemId);
    setIsNavOpen(false);
  }, []);

  const period = summary ? formatPeriod(summary.as_of) : null;

  return (
    <div className={styles.app}>
      <a className={styles.skipLink} href="#dashboard-content">
        Skip to dashboard content
      </a>

      <Sidebar isOpen={isNavOpen} activeItem={activeNav} onClose={closeNav} onNavigate={handleNavigate} />

      {isNavOpen ? (
        <button
          type="button"
          className={styles.overlay}
          aria-label="Close navigation menu"
          tabIndex={-1}
          onClick={closeNav}
        />
      ) : null}

      <div className={styles.main}>
        <Header
          period={period}
          isLoading={isLoading}
          isNavOpen={isNavOpen}
          onOpenNav={openNav}
          onCloseNav={closeNav}
        />
        <Dashboard
          id="dashboard-content"
          summary={summary}
          transactions={transactions}
          isLoading={isLoading}
          error={error}
          isUsingSnapshot={isUsingSnapshot}
          snapshotAsOf={snapshotAsOf}
          onRetry={retry}
        />
      </div>
    </div>
  );
}
