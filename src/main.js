import './styles/main.scss';
import {
  getAllPassages,
  getPassagesByDate,
  savePassage,
  deletePassage,
  importPassages,
  purgeOlderThan
} from './db/indexedDb.js';
import {
  MONTH_NAMES,
  getLocalTodayISO,
  getFiveYearsAgoISO,
  formatLongDateFr,
  calculateDurationMinutes,
  formatHoursMinutes,
  formatDecimalHours,
  computeMonthlySummary,
  computeYearlySummary,
  computeLastFiveYears,
  buildCsvContent,
  isValidPassageRecord
} from './utils/periods.js';

const elements = {
  headerDate: document.getElementById('header-date'),
  feedback: document.getElementById('feedback-banner'),
  tabButtons: Array.from(document.querySelectorAll('[data-tab]')),
  panels: {
    saisie: document.getElementById('panel-saisie'),
    recap: document.getElementById('panel-recap'),
    historique: document.getElementById('panel-historique')
  },
  form: document.getElementById('passage-form'),
  formTitle: document.getElementById('form-title'),
  inputId: document.getElementById('passage-id'),
  inputDate: document.getElementById('passage-date'),
  inputDebut: document.getElementById('passage-debut'),
  inputFin: document.getElementById('passage-fin'),
  inputType: document.getElementById('passage-type'),
  inputIntervenant: document.getElementById('passage-intervenant'),
  inputNote: document.getElementById('passage-note'),
  durationPreview: document.getElementById('duration-preview'),
  submitBtn: document.getElementById('submit-btn'),
  cancelEditBtn: document.getElementById('cancel-edit-btn'),
  dayListTitle: document.getElementById('day-list-title'),
  dayListContainer: document.getElementById('day-list-container'),
  recapYear: document.getElementById('recap-year'),
  recapMonth: document.getElementById('recap-month'),
  recapContainer: document.getElementById('recap-container'),
  historyContainer: document.getElementById('history-container'),
  purgeInfo: document.getElementById('purge-info'),
  purgeBtn: document.getElementById('purge-btn'),
  exportCsvBtn: document.getElementById('export-csv-btn'),
  exportJsonBtn: document.getElementById('export-json-btn'),
  importJsonInput: document.getElementById('import-json-input')
};

let allPassages = [];
let feedbackTimer = null;

function getTypeKey(type) {
  if (type === 'Ménage') return 'menage';
  if (type === 'Courses') return 'courses';
  if (type === 'Aide au lever/coucher') return 'aide';
  return 'autre';
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text ?? '';
  return div.innerHTML;
}

function showFeedback(message, type = 'success') {
  clearTimeout(feedbackTimer);
  elements.feedback.textContent = message;
  elements.feedback.className = `feedback feedback--${type}`;
  elements.feedback.hidden = false;

  feedbackTimer = setTimeout(() => {
    elements.feedback.hidden = true;
  }, 5000);
}

function switchTab(tabName) {
  for (const btn of elements.tabButtons) {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('tabs__button--active', active);
    btn.setAttribute('aria-selected', String(active));
  }

  for (const [name, panel] of Object.entries(elements.panels)) {
    panel.hidden = name !== tabName;
  }

  if (tabName === 'recap') renderRecap();
  if (tabName === 'historique') renderHistory();
}

function updateDurationPreview() {
  const debut = elements.inputDebut.value;
  const fin = elements.inputFin.value;
  const minutes = calculateDurationMinutes(debut, fin);

  if (minutes === null) {
    elements.durationPreview.textContent = 'Choisissez une heure d’arrivée et une heure de départ.';
    elements.durationPreview.className = 'duration-preview';
    return;
  }

  if (minutes === 0) {
    elements.durationPreview.textContent = 'Les deux heures sont identiques.';
    elements.durationPreview.className = 'duration-preview duration-preview--error';
    return;
  }

  const nextDayNote = fin < debut ? ' (fin le lendemain)' : '';
  elements.durationPreview.innerHTML = `Durée prévue : <strong>${formatHoursMinutes(minutes)}</strong>${nextDayNote}`;
  elements.durationPreview.className = 'duration-preview';
}

function resetForm(keepDate = true) {
  const savedDate = elements.inputDate.value || getLocalTodayISO();
  elements.form.reset();
  elements.inputId.value = '';
  elements.inputDate.value = keepDate ? savedDate : getLocalTodayISO();
  elements.inputDebut.value = '09:00';
  elements.inputFin.value = '10:30';
  elements.formTitle.textContent = 'Noter une visite';
  elements.submitBtn.textContent = 'Enregistrer la visite';
  elements.cancelEditBtn.hidden = true;
  updateDurationPreview();
}

async function renderDayList() {
  const dateStr = elements.inputDate.value || getLocalTodayISO();
  elements.dayListTitle.textContent =
    dateStr === getLocalTodayISO()
      ? 'Visites d’aujourd’hui'
      : `Visites du ${formatLongDateFr(dateStr)}`;

  const items = await getPassagesByDate(dateStr);

  if (items.length === 0) {
    elements.dayListContainer.innerHTML =
      '<p class="empty-state">Aucune visite enregistrée pour cette journée.</p>';
    return;
  }

  const listHtml = items
    .map((item) => {
      const key = getTypeKey(item.type);

      return `
        <li class="visit-item visit-item--${key}">
          <div class="visit-item__header">
            <span class="visit-item__time">${escapeHtml(item.heureDebut)} – ${escapeHtml(item.heureFin)}</span>
            <span class="visit-item__duration">${formatHoursMinutes(item.dureeMinutes)}</span>
          </div>
          <div class="visit-item__details">
            <span class="badge badge--${key}">${escapeHtml(item.type)}</span>
            ${item.intervenant ? `<span class="visit-item__meta">${escapeHtml(item.intervenant)}</span>` : ''}
          </div>
          ${item.note ? `<p class="visit-item__meta">${escapeHtml(item.note)}</p>` : ''}
          <div class="visit-item__actions">
            <button type="button" class="btn btn--secondary btn--small" data-edit-id="${escapeHtml(item.id)}">
              Modifier
            </button>
            <button type="button" class="btn btn--danger btn--small" data-delete-id="${escapeHtml(item.id)}">
              Supprimer
            </button>
          </div>
        </li>
      `;
    })
    .join('');

  elements.dayListContainer.innerHTML = `<ul class="visit-list">${listHtml}</ul>`;
}

function populateRecapSelectors() {
  const currentYear = new Date().getFullYear();
  const years = new Set();
  for (let y = currentYear; y >= currentYear - 4; y -= 1) years.add(y);
  for (const p of allPassages) years.add(Number(p.date.slice(0, 4)));

  const sortedYears = Array.from(years).sort((a, b) => b - a);
  const previousYear = Number(elements.recapYear.value) || currentYear;
  elements.recapYear.innerHTML = sortedYears
    .map((y) => `<option value="${y}">${y}</option>`)
    .join('');
  elements.recapYear.value = sortedYears.includes(previousYear)
    ? String(previousYear)
    : String(currentYear);

  if (!elements.recapMonth.options.length) {
    elements.recapMonth.innerHTML = MONTH_NAMES.map(
      (name, idx) => `<option value="${idx}">${name}</option>`
    ).join('');
    elements.recapMonth.value = String(new Date().getMonth());
  }
}

function renderRecap() {
  populateRecapSelectors();
  const year = Number(elements.recapYear.value);
  const monthIndex = Number(elements.recapMonth.value);
  const monthName = MONTH_NAMES[monthIndex];

  const monthly = computeMonthlySummary(allPassages, year, monthIndex);
  const yearly = computeYearlySummary(allPassages, year);
  const totalMonthMinutes = monthly.totalMinutes || 0;

  const typeRows = monthly.byType
    .map((row) => {
      const key = getTypeKey(row.type);
      const pct = totalMonthMinutes > 0
        ? Math.round((row.minutes / totalMonthMinutes) * 100)
        : 0;

      return `
        <tr>
          <td>
            <span class="badge badge--${key}">${escapeHtml(row.type)}</span>
            <div class="type-bar" aria-hidden="true">
              <div class="type-bar__fill type-bar__fill--${key}" style="width: ${pct}%"></div>
            </div>
          </td>
          <td class="data-table__num">${row.count}</td>
          <td class="data-table__num">${formatHoursMinutes(row.minutes)}</td>
          <td class="data-table__num">${formatDecimalHours(row.minutes)} h</td>
        </tr>
      `;
    })
    .join('');

  const yearRows = yearly.months
    .map(
      (row) => `
        <tr>
          <td>${escapeHtml(row.label)}</td>
          <td class="data-table__num">${row.count}</td>
          <td class="data-table__num">${formatHoursMinutes(row.minutes)}</td>
          <td class="data-table__num">${formatDecimalHours(row.minutes)} h</td>
        </tr>
      `
    )
    .join('');

  elements.recapContainer.innerHTML = `
    <div class="card">
      <h2 class="card__title">Quinzaines de ${escapeHtml(monthName)} ${year}</h2>
      <div class="summary-grid">
        <div class="summary-box">
          <p class="summary-box__label">Du 1 au 15</p>
          <p class="summary-box__value">${formatHoursMinutes(monthly.firstHalfMinutes)}</p>
          <p class="summary-box__sub">${formatDecimalHours(monthly.firstHalfMinutes)} h · ${monthly.firstHalfCount} visite(s)</p>
        </div>
        <div class="summary-box">
          <p class="summary-box__label">Du 16 à la fin du mois</p>
          <p class="summary-box__value">${formatHoursMinutes(monthly.secondHalfMinutes)}</p>
          <p class="summary-box__sub">${formatDecimalHours(monthly.secondHalfMinutes)} h · ${monthly.secondHalfCount} visite(s)</p>
        </div>
      </div>
    </div>

    <div class="card">
      <h2 class="card__title">Total du mois (${escapeHtml(monthName)} ${year})</h2>
      <div class="summary-box summary-box--hero">
        <p class="summary-box__value">${formatHoursMinutes(monthly.totalMinutes)}</p>
        <p class="summary-box__sub">${formatDecimalHours(monthly.totalMinutes)} h · ${monthly.totalCount} visite(s)</p>
      </div>
      <div class="table-wrap" style="margin-top: 16px;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Type d’aide</th>
              <th class="data-table__num">Visites</th>
              <th class="data-table__num">Heures</th>
              <th class="data-table__num">Décimal</th>
            </tr>
          </thead>
          <tbody>
            ${typeRows}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <h2 class="card__title">Total de l’année ${year}</h2>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Mois</th>
              <th class="data-table__num">Visites</th>
              <th class="data-table__num">Heures</th>
              <th class="data-table__num">Décimal</th>
            </tr>
          </thead>
          <tbody>
            ${yearRows}
            <tr class="data-table__total">
              <td>Total ${year}</td>
              <td class="data-table__num">${yearly.totalCount}</td>
              <td class="data-table__num">${formatHoursMinutes(yearly.totalMinutes)}</td>
              <td class="data-table__num">${formatDecimalHours(yearly.totalMinutes)} h</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderHistory() {
  const years = computeLastFiveYears(allPassages);
  const cutoff = getFiveYearsAgoISO();
  const olderCount = allPassages.filter((p) => p.date < cutoff).length;

  const rows = years
    .map(
      (y) => `
        <tr>
          <td><strong>${y.year}</strong></td>
          <td class="data-table__num">${y.count}</td>
          <td class="data-table__num">${formatHoursMinutes(y.minutes)}</td>
          <td class="data-table__num">${formatDecimalHours(y.minutes)} h</td>
        </tr>
      `
    )
    .join('');

  elements.historyContainer.innerHTML = `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Année</th>
            <th class="data-table__num">Visites</th>
            <th class="data-table__num">Heures</th>
            <th class="data-table__num">Décimal</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    </div>
  `;

  if (olderCount === 0) {
    elements.purgeInfo.textContent =
      'Aucune visite de plus de 5 ans à effacer pour le moment.';
    elements.purgeBtn.disabled = true;
  } else {
    elements.purgeInfo.textContent =
      `Il y a ${olderCount} visite(s) enregistrée(s) avant le ${formatLongDateFr(cutoff)}. Pensez à sauvegarder avant d’effacer.`;
    elements.purgeBtn.disabled = false;
  }
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function refreshAllData() {
  allPassages = await getAllPassages();
  await renderDayList();
  if (!elements.panels.recap.hidden) renderRecap();
  if (!elements.panels.historique.hidden) renderHistory();
}

function bindEvents() {
  for (const btn of elements.tabButtons) {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  }

  elements.inputDebut.addEventListener('input', updateDurationPreview);
  elements.inputFin.addEventListener('input', updateDurationPreview);
  elements.inputDate.addEventListener('change', () => renderDayList());
  elements.cancelEditBtn.addEventListener('click', () => resetForm(true));

  elements.form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const date = elements.inputDate.value;
    const heureDebut = elements.inputDebut.value;
    const heureFin = elements.inputFin.value;
    const dureeMinutes = calculateDurationMinutes(heureDebut, heureFin);

    if (!date) {
      showFeedback('Merci de choisir une date.', 'error');
      return;
    }

    if (!dureeMinutes || dureeMinutes <= 0) {
      showFeedback('Merci de vérifier les heures d’arrivée et de départ.', 'error');
      return;
    }

    const existingId = elements.inputId.value || undefined;
    const existing = existingId
      ? allPassages.find((p) => p.id === existingId)
      : null;

    await savePassage({
      id: existingId,
      date,
      heureDebut,
      heureFin,
      dureeMinutes,
      type: elements.inputType.value,
      intervenant: elements.inputIntervenant.value,
      note: elements.inputNote.value,
      createdAt: existing ? existing.createdAt : Date.now()
    });

    showFeedback(existingId ? 'Visite modifiée.' : 'Visite enregistrée.');
    resetForm(true);
    await refreshAllData();
  });

  elements.dayListContainer.addEventListener('click', async (event) => {
    const editBtn = event.target.closest('[data-edit-id]');
    if (editBtn) {
      const item = allPassages.find((p) => p.id === editBtn.dataset.editId);
      if (!item) return;

      elements.inputId.value = item.id;
      elements.inputDate.value = item.date;
      elements.inputDebut.value = item.heureDebut;
      elements.inputFin.value = item.heureFin;
      elements.inputType.value = item.type;
      elements.inputIntervenant.value = item.intervenant || '';
      elements.inputNote.value = item.note || '';
      elements.formTitle.textContent = 'Modifier la visite';
      elements.submitBtn.textContent = 'Enregistrer la modification';
      elements.cancelEditBtn.hidden = false;
      updateDurationPreview();
      elements.form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    const deleteBtn = event.target.closest('[data-delete-id]');
    if (deleteBtn) {
      const confirmed = window.confirm('Voulez-vous vraiment supprimer cette visite ?');
      if (!confirmed) return;

      await deletePassage(deleteBtn.dataset.deleteId);
      showFeedback('Visite supprimée.');
      await refreshAllData();
    }
  });

  elements.recapYear.addEventListener('change', renderRecap);
  elements.recapMonth.addEventListener('change', renderRecap);

  elements.exportCsvBtn.addEventListener('click', () => {
    if (allPassages.length === 0) {
      showFeedback('Aucune visite à télécharger pour le moment.', 'error');
      return;
    }
    const csv = buildCsvContent(allPassages);
    downloadFile(
      csv,
      `visites-aide-domicile-${getLocalTodayISO()}.csv`,
      'text/csv;charset=utf-8;'
    );
    showFeedback('Le fichier pour Excel a été téléchargé.');
  });

  elements.exportJsonBtn.addEventListener('click', () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      passages: allPassages
    };
    downloadFile(
      JSON.stringify(payload, null, 2),
      `sauvegarde-visites-${getLocalTodayISO()}.json`,
      'application/json'
    );
    showFeedback('La sauvegarde complète a été enregistrée.');
  });

  elements.importJsonInput.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed.passages;

      if (!Array.isArray(list)) {
        throw new Error('Format de fichier non reconnu.');
      }

      const valid = list.filter(isValidPassageRecord);
      if (valid.length === 0) {
        throw new Error('Aucune visite valide trouvée dans ce fichier.');
      }

      const replaceAll = window.confirm(
        `Ce fichier contient ${valid.length} visite(s).\n\nCliquez sur OK pour les ajouter à votre carnet (sans tout effacer).`
      );
      if (!replaceAll) return;

      await importPassages(valid, { replaceAll: false });
      showFeedback(`${valid.length} visite(s) remise(s) dans votre carnet.`);
      await refreshAllData();
    } catch (error) {
      showFeedback(`Impossible d’ouvrir ce fichier : ${error.message}`, 'error');
    } finally {
      elements.importJsonInput.value = '';
    }
  });

  elements.purgeBtn.addEventListener('click', async () => {
    const cutoff = getFiveYearsAgoISO();
    const olderCount = allPassages.filter((p) => p.date < cutoff).length;
    if (olderCount === 0) return;

    const confirmed = window.confirm(
      `Attention : vous allez effacer ${olderCount} visite(s) de plus de 5 ans (avant le ${formatLongDateFr(cutoff)}).\n\nAvez-vous bien enregistré une sauvegarde ?`
    );
    if (!confirmed) return;

    const deleted = await purgeOlderThan(cutoff);
    showFeedback(`${deleted} ancienne(s) visite(s) effacée(s).`);
    await refreshAllData();
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    const swUrl = new URL('./sw.js', window.location.href);
    navigator.serviceWorker.register(swUrl.pathname).catch(() => {
      // Silencieux en dev ou navigateur non compatible
    });
  });
}

async function init() {
  const today = getLocalTodayISO();
  elements.headerDate.textContent = formatLongDateFr(today);
  elements.inputDate.value = today;
  updateDurationPreview();
  bindEvents();
  await refreshAllData();
  registerServiceWorker();
}

init();
