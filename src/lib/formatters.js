const numberFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

const dayFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const monthFormatter = new Intl.DateTimeFormat('en-GB', {
  month: 'long',
  year: 'numeric',
});

export function formatInr(value) {
  return `INR ${numberFormatter.format(Number(value) || 0)}`;
}

export function formatCount(value) {
  return numberFormatter.format(Number(value) || 0);
}

export function formatDate(isoDate) {
  if (!isoDate) {
    return '—';
  }

  const date = new Date(`${isoDate}T00:00:00`);
  return Number.isNaN(date.getTime()) ? isoDate : dayFormatter.format(date);
}

export function formatPeriod(isoDate) {
  if (!isoDate) {
    return null;
  }

  const [year, month] = isoDate.split('-').map(Number);

  if (!year || !month) {
    return null;
  }

  return monthFormatter.format(new Date(year, month - 1, 1));
}
