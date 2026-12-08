/* TE-Terminbuchung: PLZ + Warenkorb -> passender Calendly-Link
 *
 * Alle fachlichen Daten stehen in TE_CONFIG. Neue Standorte, Produkte oder
 * PLZ-Gebiete werden hier ergänzt, ohne dass HTML oder Logik angefasst werden muss.
 */

const TE_CONFIG = {
  // Ansprechperson für PLZ außerhalb von Kern- und Randgebiet.
  contact: { name: 'Lukas Höring' },

  // Produkte, für die aktuell keine TE gebucht werden kann (kein Kalender, nur Hinweis).
  unavailableNotice: {
    contact: 'Lukas Heidrich',
    disclaimer: 'Informiere den Kunden darüber. Buche für die Klimaanlage keine technische Erfassung über die Wärmepumpe, da dieser Termin sonst wieder abgesagt werden muss.',
  },

  // Hochrechnung der Installations-KW.
  // Basis = frühester TE-Termin (heute + teWaitDays, Platzhalter: bitte an den echten Vorlauf anpassen)
  // plus Wochen bis zur Installation je Produkt (leadWeeks: [von, bis]).
  installationEstimate: {
    teWaitDays: 7,
    disclaimer: 'Unverbindliche Schätzung. Der tatsächliche Installationstermin hängt von Planung, Materialverfügbarkeit und Netzbetreiber ab.',
  },

  // Standorte. Welche PLZ zu welchem Standort gehört, steht in te-plz-gebiete.js.
  regions: {
    muenster: { label: 'Münster' },
    moehnesee: { label: 'Möhnesee' },
  },

  // Produkte aus dem Warenkorb und der TE-Link je Standort.
  // `null` = für diesen Standort ist (noch) kein Link hinterlegt.
  products: {
    pv: {
      label: 'Photovoltaik',
      title: 'Technische Erfassung PV',
      leadWeeks: [4, 6],
      description: 'Aufnahme von Dach, Zählerplatz und Leitungswegen für die Solaranlage.',
      links: {
        muenster: 'https://calendly.com/d/dvsh-d7q-jzx/1komma5-munster-technische-erfassung-pv',
        moehnesee: 'https://calendly.com/d/dz7c-typ-sg8/1komma5-mohnesee-technische-erfassung-pv',
      },
    },
    wp: {
      label: 'Wärmepumpe',
      title: 'Technische Erfassung Wärmepumpe',
      leadWeeks: [8, 10],
      description: 'Aufnahme von Heizraum, Hydraulik und Aufstellort für die Wärmepumpe.',
      // Rückfrage nach der Auswahl. Bei "Ja" wird statt des Produkts die Variante gebucht.
      // `regions`: nur dort ist die Frage relevant (Möhnesee bietet keine Dachzentrale an).
      followUp: {
        id: 'dachzentrale',
        question: 'Handelt es sich um eine Dachzentrale?',
        hint: 'Die Heizzentrale sitzt im Dachgeschoss statt im Keller. Gilt nur für den Standort Münster.',
        regions: ['muenster'],
        yesVariant: 'wp_dach',
      },
      links: {
        muenster: 'https://calendly.com/d/d2hy-7ty-d3d/1komma5-munster-technische-erfassung-warmepumpe',
        moehnesee: 'https://calendly.com/d/d3rn-8kp-fgx/1komma5-mohnesee-technische-erfassung-warmepumpe',
      },
    },
    klima: {
      label: 'Klimaanlage',
      title: 'Technische Erfassung Klimaanlage',
      unavailable: { availableFrom: 'März 2027' },
    },
    // Weitere Produkte (z. B. Speicher, Wallbox) hier ergänzen – erscheinen automatisch im Warenkorb.
  },

  // Varianten, die nur über eine Rückfrage erreichbar sind (nicht im Warenkorb sichtbar).
  variants: {
    wp_dach: {
      label: 'Wärmepumpe',
      title: 'Technische Erfassung Wärmepumpe (Dachzentrale)',
      leadWeeks: [8, 10],
      description: 'Aufnahme von Dachzentrale, Hydraulik und Aufstellort für die Wärmepumpe.',
      links: {
        muenster: 'https://calendly.com/d/dtxj-87z-p43/1komma5-munster-technische-erfassung-dachzentrale',
      },
    },
  },
};

(function () {
const pinIcon = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>';

const calendarIcon = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';

const form = document.getElementById('te-form');
const zipInput = document.getElementById('te-zip');
const zipError = document.getElementById('te-zip-error');
const cartError = document.getElementById('te-cart-error');
const cartList = document.getElementById('te-cart');
const followUps = document.getElementById('te-followups');
const resultBox = document.getElementById('te-result');

function findArea(zip) {
  const core = (window.TE_PLZ_AREAS || {})[zip];
  if (core) return { type: 'core', ort: core[0], region: core[1] };
  const outer = (window.TE_PLZ_OUTER || {})[zip];
  if (outer) return { type: 'outer', ort: outer[0], region: outer[1], km: outer[2] };
  return null;
}

function renderCart() {
  cartList.innerHTML = Object.entries(TE_CONFIG.products).map(([key, product]) => `
    <label class="choice-tile">
      <input type="checkbox" name="product" value="${key}">
      <span class="choice-tile__box" aria-hidden="true"></span>
      <span class="choice-tile__text"><strong>${product.label}</strong><small>${product.title}</small></span>
    </label>
  `).join('');
}

function renderFollowUps() {
  followUps.innerHTML = Object.entries(TE_CONFIG.products).filter(([, p]) => p.followUp).map(([key, product]) => {
    const f = product.followUp;
    return `
      <fieldset class="field te-followup" data-product="${key}" hidden>
        <legend>${f.question}</legend>
        <p class="field-hint">${f.hint}</p>
        <div class="te-cart">
          <label class="choice-tile choice-tile--radio"><input type="radio" name="${f.id}" value="yes"><span class="choice-tile__box" aria-hidden="true"></span><span class="choice-tile__text"><strong>Ja</strong></span></label>
          <label class="choice-tile choice-tile--radio"><input type="radio" name="${f.id}" value="no"><span class="choice-tile__box" aria-hidden="true"></span><span class="choice-tile__text"><strong>Nein</strong></span></label>
        </div>
        <p class="field-error" data-error="${f.id}" role="alert"></p>
      </fieldset>`;
  }).join('');
}

function syncFollowUps() {
  followUps.querySelectorAll('.te-followup').forEach((box) => {
    const checked = form.querySelector(`input[name="product"][value="${box.dataset.product}"]`).checked;
    box.hidden = !checked;
  });
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Liefert das Produkt bzw. die Variante, die für Standort und Rückfrage gebucht wird.
function resolveProduct(key, regionKey) {
  const base = TE_CONFIG.products[key];
  const f = base.followUp;
  if (f && f.regions.includes(regionKey)) {
    const answer = form.querySelector(`input[name="${f.id}"]:checked`);
    if (answer && answer.value === 'yes') return TE_CONFIG.variants[f.yesVariant];
  }
  return base;
}

// Rückfragen, die für diesen Standort relevant sind, aber noch nicht beantwortet wurden.
function missingFollowUps(regionKey, productKeys) {
  return productKeys.map((k) => TE_CONFIG.products[k].followUp)
    .filter((f) => f && f.regions.includes(regionKey) && !form.querySelector(`input[name="${f.id}"]:checked`));
}

// Hinweis für Produkte, die aktuell nicht terminiert werden können (z. B. Klimaanlage).
function unavailableHtml(keys) {
  if (!keys.length) return '';
  const n = TE_CONFIG.unavailableNotice;
  const cards = keys.map((key) => {
    const product = TE_CONFIG.products[key];
    return `
      <article class="card card--quiet">
        <span class="badge badge--internal">${product.label}</span>
        <h3>Aktuell keine Terminbuchung möglich</h3>
        <p>Für die ${product.title} können aktuell noch keine Termine vereinbart werden. Die Möglichkeit wird voraussichtlich ab ${product.unavailable.availableFrom} bestehen.</p>
        <p>Bei Rückfragen wende dich an ${escapeHtml(n.contact)}.</p>
      </article>`;
  }).join('');
  return `
    <div class="te-unavailable">
      <div class="grid ${keys.length > 1 ? 'grid--2' : ''}">${cards}</div>
      <div class="notice" role="alert">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3 2 21h20L12 3Z"/><path d="M12 10v5M12 18h.01"/></svg>
        <div>
          <strong>Wichtig</strong>
          <p>${escapeHtml(n.disclaimer)}</p>
        </div>
      </div>
    </div>`;
}

// ISO-Kalenderwoche eines Datums.
function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

function estimateHtml(product) {
  if (!product.leadWeeks) return '';
  const cfg = TE_CONFIG.installationEstimate;
  const base = new Date();
  base.setDate(base.getDate() + cfg.teWaitDays);
  const kw = (weeks) => {
    const d = new Date(base);
    d.setDate(d.getDate() + weeks * 7);
    return isoWeek(d);
  };
  const from = kw(product.leadWeeks[0]);
  const to = kw(product.leadWeeks[1]);
  const text = from === to ? `KW ${from}` : `KW ${from} bis ${to}`;
  return `<p class="te-estimate"><strong>Deine Installation kann in ${text} stattfinden.</strong></p>`;
}

function showResult(area, productKeys, extraHtml) {
  const regionKey = area.region;
  const region = TE_CONFIG.regions[regionKey];
  const cards = productKeys.map((key) => {
    const product = resolveProduct(key, regionKey);
    const link = product.links[regionKey];
    const action = link
      ? `<button class="button internal-booking-button" type="button" data-embed="${escapeHtml(link)}" data-title="${escapeHtml(product.title)}">Kalender hier öffnen ${calendarIcon}</button>
         <a class="te-newtab" href="${escapeHtml(link)}" target="_blank" rel="noopener">In neuem Tab öffnen</a>`
      : '<p class="field-error">Für diesen Standort ist noch kein Link hinterlegt.</p>';
    return `
      <article class="card card--quiet">
        <span class="badge">${product.label}</span>
        <h3>${product.title}</h3>
        <p>${product.description}</p>
        ${estimateHtml(product)}
        <div class="booking-links booking-links--single">${action}</div>
      </article>`;
  }).join('');

  const outerNotice = area.type === 'outer' ? `
    <div class="notice" role="status">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>
      <div>
        <strong>Außerhalb unseres Gebiets</strong>
        <p>Die PLZ ${escapeHtml(zipInput.value)} (${escapeHtml(area.ort)}) liegt nicht in unserem Gebiet, aber im Randgebiet (ca. 1 Std. Fahrzeit, rund ${area.km} km Luftlinie). Der Termin wird über den nächsten Standort gebucht: ${region.label}.</p>
      </div>
    </div>` : '';
  const head = area.type === 'outer'
    ? `<p class="eyebrow">Nächster Standort</p><h2>${region.label}</h2>`
    : `<p class="eyebrow">Zuständiger Standort</p><h2>${region.label}</h2><p>PLZ ${escapeHtml(zipInput.value)} (${escapeHtml(area.ort)}) gehört zum Gebiet ${region.label}.</p>`;

  resultBox.innerHTML = `
    ${extraHtml || ''}
    ${outerNotice}
    <div class="te-result__head">${head}</div>
    <div class="grid ${productKeys.length > 1 ? 'grid--2' : ''}">${cards}</div>
    ${productKeys.some((k) => resolveProduct(k, regionKey).leadWeeks) ? `<p class="field-hint te-estimate-note">${escapeHtml(TE_CONFIG.installationEstimate.disclaimer)}</p>` : ''}
    <div class="te-embed" id="te-embed" hidden></div>`;
  resultBox.hidden = false;
  resultBox.focus({ preventScroll: true });
  resultBox.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
}

function showOutOfArea(extraHtml) {
  resultBox.innerHTML = `
    ${extraHtml || ''}
    <div class="notice" role="status">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>
      <div>
        <strong>PLZ außerhalb unseres Einsatzgebiets</strong>
        <p>Die PLZ ${escapeHtml(zipInput.value)} liegt weder in unserem Gebiet noch im Randgebiet. Bitte sprich den Termin mit ${escapeHtml(TE_CONFIG.contact.name)} ab.</p>
      </div>
    </div>`;
  resultBox.hidden = false;
}

// Kalender direkt auf der Seite einbetten (Calendly-Inline-Embed per iframe).
resultBox.addEventListener('click', (event) => {
  const button = event.target.closest('[data-embed]');
  if (!button) return;
  const embed = document.getElementById('te-embed');
  const url = new URL(button.dataset.embed);
  url.searchParams.set('embed_type', 'Inline');
  url.searchParams.set('hide_gdpr_banner', '1');
  if (location.hostname) url.searchParams.set('embed_domain', location.hostname);
  embed.innerHTML = `
    <div class="te-embed__bar"><strong>${button.dataset.title}</strong><button class="button button--secondary" type="button" data-embed-close>Schließen</button></div>
    <iframe class="te-embed__frame" src="${escapeHtml(url.href)}" title="Terminkalender: ${button.dataset.title}" loading="lazy"></iframe>`;
  embed.hidden = false;
  embed.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
});
resultBox.addEventListener('click', (event) => {
  if (!event.target.closest('[data-embed-close]')) return;
  const embed = document.getElementById('te-embed');
  embed.hidden = true;
  embed.innerHTML = '';
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const zip = zipInput.value.trim();
  const selected = [...form.querySelectorAll('input[name="product"]:checked')].map((el) => el.value);

  const zipValid = /^\d{5}$/.test(zip);
  zipError.textContent = zipValid ? '' : 'Bitte eine fünfstellige Postleitzahl eingeben.';
  zipInput.setAttribute('aria-invalid', String(!zipValid));
  cartError.textContent = selected.length ? '' : 'Bitte mindestens ein Produkt auswählen.';

  if (!zipValid || !selected.length) {
    resultBox.hidden = true;
    return;
  }

  const unavailable = selected.filter((k) => TE_CONFIG.products[k].unavailable);
  const bookable = selected.filter((k) => !TE_CONFIG.products[k].unavailable);
  const extra = unavailableHtml(unavailable);

  // Nur nicht buchbare Produkte (z. B. nur Klimaanlage): kein Standort nötig.
  if (!bookable.length) {
    resultBox.innerHTML = extra;
    resultBox.hidden = false;
    resultBox.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
    return;
  }

  const area = findArea(zip);
  followUps.querySelectorAll('[data-error]').forEach((el) => { el.textContent = ''; });
  const missing = area ? missingFollowUps(area.region, bookable) : [];
  if (missing.length) {
    missing.forEach((f) => { followUps.querySelector(`[data-error="${f.id}"]`).textContent = 'Bitte eine Antwort auswählen.'; });
    resultBox.hidden = true;
    return;
  }
  if (area) showResult(area, bookable, extra);
  else showOutOfArea(extra);
});

zipInput.addEventListener('input', () => {
  zipInput.value = zipInput.value.replace(/\D/g, '').slice(0, 5);
  resultBox.hidden = true;
});
followUps.addEventListener('change', () => { resultBox.hidden = true; });
cartList.addEventListener('change', () => { syncFollowUps(); resultBox.hidden = true; });

renderCart();
renderFollowUps();
})();
