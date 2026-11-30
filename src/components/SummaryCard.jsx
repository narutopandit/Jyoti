import styles from './SummaryCard.module.css';

export default function SummaryCard({ label, value, hint }) {
  return (
    <article className={styles.card}>
      <div className={styles.head}>
        <h2 className={styles.label}>{label}</h2>
        <span className={styles.accent} aria-hidden="true" />
      </div>
      <p className={styles.value}>{value}</p>
      {hint ? <p className={styles.hint}>{hint}</p> : null}
    </article>
  );
}
