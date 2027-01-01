export const PASSAGE_TYPES = [
  'Ménage',
  'Courses',
  'Aide au lever/coucher',
  'Autre'
];

export const MONTH_NAMES = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
];

/**
 * Date du jour au format YYYY-MM-DD dans le fuseau local (jamais en UTC).
 */
export function getLocalTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Date limite pour la règle des 5 ans (YYYY-MM-DD local).
 */
export function getFiveYearsAgoISO() {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 5);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatLongDateFr(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(date);
}

/**
 * Calcule la durée en minutes entre deux heures HH:mm.
 * Gère le passage sur minuit (ex. 23:30 -> 00:30 = 60 min).
 */
export function calculateDurationMinutes(heureDebut, heureFin) {
  if (!heureDebut || !heureFin) return null;

  const [h1, m1] = heureDebut.split(':').map(Number);
  const [h2, m2] = heureFin.split(':').map(Number);
  if ([h1, m1, h2, m2].some(Number.isNaN)) return null;

  const start = h1 * 60 + m1;
  const end = h2 * 60 + m2;

  if (end === start) return 0;
  return end > start ? end - start : 1440 - start + end;
}

export function formatHoursMinutes(totalMinutes) {
  const minutes = Math.max(0, Math.round(totalMinutes || 0));
  const h = Math.floor(minutes / 60);
  const m = String(minutes % 60).padStart(2, '0');
  return `${h}h ${m}`;
}

export function formatDecimalHours(totalMinutes) {
  const hours = (totalMinutes || 0) / 60;
  return hours.toFixed(2).replace('.', ',');
}

export function sumMinutes(passages) {
  return passages.reduce((acc, p) => acc + (Number(p.dureeMinutes) || 0), 0);
}

export function groupByType(passages) {
  const totals = new Map(PASSAGE_TYPES.map((t) => [t, { count: 0, minutes: 0 }]));

  for (const p of passages) {
    const key = totals.has(p.type) ? p.type : 'Autre';
    const current = totals.get(key);
    current.count += 1;
    current.minutes += Number(p.dureeMinutes) || 0;
  }

  return Array.from(totals.entries()).map(([type, data]) => ({
    type,
    count: data.count,
    minutes: data.minutes
  }));
}

export function computeMonthlySummary(passages, year, monthIndex) {
  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const inMonth = passages.filter((p) => p.date.startsWith(monthPrefix));

  const firstHalf = inMonth.filter((p) => Number(p.date.slice(8, 10)) <= 15);
  const secondHalf = inMonth.filter((p) => Number(p.date.slice(8, 10)) >= 16);

  return {
    totalMinutes: sumMinutes(inMonth),
    totalCount: inMonth.length,
    firstHalfMinutes: sumMinutes(firstHalf),
    firstHalfCount: firstHalf.length,
    secondHalfMinutes: sumMinutes(secondHalf),
    secondHalfCount: secondHalf.length,
    byType: groupByType(inMonth)
  };
}

export function computeYearlySummary(passages, year) {
  const yearPrefix = `${year}-`;
  const inYear = passages.filter((p) => p.date.startsWith(yearPrefix));

  const months = MONTH_NAMES.map((label, monthIndex) => {
    const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
    const items = inYear.filter((p) => p.date.startsWith(monthPrefix));
    return {
      monthIndex,
      label,
      count: items.length,
      minutes: sumMinutes(items)
    };
  });

  return {
    year,
    totalMinutes: sumMinutes(inYear),
    totalCount: inYear.length,
    months,
    byType: groupByType(inYear)
  };
}

export function computeLastFiveYears(passages) {
  const currentYear = new Date().getFullYear();
  const years = [];

  for (let y = currentYear; y >= currentYear - 4; y -= 1) {
    const items = passages.filter((p) => p.date.startsWith(`${y}-`));
    years.push({
      year: y,
      count: items.length,
      minutes: sumMinutes(items)
    });
  }

  return years;
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[;"\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Export CSV compatible Excel FR (séparateur ';', décimal ',', BOM UTF-8).
 */
export function buildCsvContent(passages) {
  const header = [
    'Date',
    'Heure début',
    'Heure fin',
    'Durée (hh:mm)',
    'Durée (heures décimales)',
    'Type',
    'Intervenant',
    'Remarque'
  ];

  const sorted = [...passages].sort((a, b) => a.date.localeCompare(b.date) || a.heureDebut.localeCompare(b.heureDebut));

  const rows = sorted.map((p) => [
    p.date,
    p.heureDebut,
    p.heureFin,
    formatHoursMinutes(p.dureeMinutes),
    formatDecimalHours(p.dureeMinutes),
    p.type,
    p.intervenant || '',
    p.note || ''
  ]);

  const lines = [header, ...rows].map((row) => row.map(escapeCsvCell).join(';'));
  return '\uFEFF' + lines.join('\r\n');
}

export function isValidPassageRecord(item) {
  if (!item || typeof item !== 'object') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date)) return false;
  if (!/^\d{2}:\d{2}$/.test(item.heureDebut)) return false;
  if (!/^\d{2}:\d{2}$/.test(item.heureFin)) return false;
  if (typeof item.type !== 'string' || !item.type.trim()) return false;
  const duration = Number(item.dureeMinutes);
  return Number.isFinite(duration) && duration > 0 && duration <= 1440;
}
