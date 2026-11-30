import styles from './Sidebar.module.css';

const NAV_ITEMS = [
  { id: 'overview', index: '01', label: 'Overview' },
  { id: 'transactions', index: '02', label: 'Transactions' },
  { id: 'customers', index: '03', label: 'Customers', unavailable: true },
  { id: 'reports', index: '04', label: 'Reports', unavailable: true },
];

export default function Sidebar({ isOpen, activeItem, onClose, onNavigate }) {
  return (
    <nav
      id="app-sidebar"
      className={`${styles.sidebar} ${isOpen ? styles.sidebarOpen : ''}`}
      aria-label="Primary"
    >
      <div className={styles.brand}>
        <span className={styles.monogram} aria-hidden="true">
          JP
        </span>
        <span className={styles.brandText}>
          <span className={styles.brandName}>JYOTI PANDEY</span>
          <span className={styles.brandKicker}>Operations / Sales</span>
        </span>
        <button
          type="button"
          className={styles.closeButton}
          aria-label="Close navigation menu"
          onClick={onClose}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>

      <ul className={styles.nav}>
        {NAV_ITEMS.map((item) => (
          <li key={item.id}>
            {item.unavailable ? (
              <span className={styles.navItemDisabled} aria-disabled="true">
                <span className={styles.navIndex}>{item.index}</span>
                <span>{item.label}</span>
                <span className={styles.navBadge}>Soon</span>
              </span>
            ) : (
              <a
                className={styles.navItem}
                href={`#${item.id}`}
                aria-current={activeItem === item.id ? 'page' : undefined}
                onClick={() => onNavigate(item.id)}
              >
                <span className={styles.navIndex}>{item.index}</span>
                <span>{item.label}</span>
              </a>
            )}
          </li>
        ))}
      </ul>

      <p className={styles.footerMeta}>Dashboard · Reference</p>
    </nav>
  );
}
