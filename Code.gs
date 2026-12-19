/**
 * Japan Auto Parts - Internal Parts Catalog
 * Google Apps Script JSON API (container-bound to a Google Sheet).
 * The website (GitHub Pages etc.) talks to this via fetch().
 * Free: uses only Google Sheets + Apps Script. No external APIs.
 */

// ===================== SETTINGS (edit these) =====================
const STORE_NAME = 'Japan Auto Parts';   // shown in the header
const STAFF_PIN = '2468';                // !!! CHANGE THIS before deploying !!!
const LOW_STOCK_THRESHOLD = 2;           // qty at or below this shows red
const SHEET_NAME = 'Parts';
const MAX_PIN_FAILS = 15;                // wrong-PIN attempts allowed per 15 min
// =================================================================

const HEADERS = [
  'OEM_Code', 'Aftermarket_Codes', 'Part_Name', 'Category', 'Chassis_Code',
  'Engine_Code', 'Shelf_Bin', 'Stock_Qty', 'Blueprint_Image_URL'
];

const SEED_ROWS = [
  ['04495-52040', 'MK K2342 / Akebono NN1079', 'Rear Brake Shoe Set', 'Brake Shoes',
   'NCP91 / NCP131 / NZE141', '1NZ-FE / 2NZ-FE', 'Aisle 1 - Bin B04', 6, ''],
  ['04465-47070', 'Akebono AN-742WK / Advics SN135', 'Front Brake Pad Set', 'Brake Pads',
   'ZVW30 / ZVW50', '2ZR-FXE', 'Aisle 1 - Bin A12', 10, ''],
  ['90915-YZZF2', 'Denso 150-2002 / VIC C-110', 'Engine Oil Filter', 'Filters',
   'NCP91 / NZE121 / ZZE122', '1NZ-FE / 1ZZ-FE', 'Aisle 2 - Bin C01', 25, ''],
  ['11115-21091', 'Stone JB-1244 / KP Gasket', 'Cylinder Head Gasket', 'Engine & Gaskets',
   'NCP91 / NCP100 / NZE141', '1NZ-FE', 'Aisle 3 - Bin E02', 1, '']
];

/* ------------------------------ Web API ------------------------------ */

function doGet() {
  return json_({ ok: true, app: STORE_NAME, message: 'Parts API is running. Open your website to use it.' });
}

/** All website calls arrive here as POST text/plain JSON: {fn, args:[pin, ...]} */
function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e.postData.contents);
    const a = req.args || [];
    switch (req.fn) {
      case 'api_getParts':    out = api_getParts(a[0]); break;
      case 'api_savePart':    out = api_savePart(a[0], a[1], a[2]); break;
      case 'api_adjustStock': out = api_adjustStock(a[0], a[1], a[2]); break;
      case 'api_deletePart':  out = api_deletePart(a[0], a[1]); break;
      default: out = { ok: false, error: 'Unknown action' };
    }
  } catch (err) {
    out = { ok: false, error: 'Bad request' };
  }
  return json_(out);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Parts Store')
    .addItem('Set up / check Parts sheet', 'setup')
    .addToUi();
}

/** Run once from the editor to authorize and create the sheet. */
function setup() {
  getSheet_();
  SpreadsheetApp.getActive().toast('Parts sheet is ready.', 'Parts Store', 5);
}

/* ------------------------------ Public API ------------------------------ */
/* Every function takes the staff PIN first. Functions ending in "_" are private. */

function api_getParts(pin) {
  return guard_(pin, function () {
    const sh = getSheet_();
    return { ok: true, parts: readAll_(sh), config: { lowStock: LOW_STOCK_THRESHOLD } };
  });
}

function api_savePart(pin, part, originalOem) {
  return guard_(pin, function () {
    const p = cleanPart_(part);
    if (p.error) return { ok: false, error: p.error };

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const sh = getSheet_();
      const last = sh.getLastRow();
      const oems = last >= 2
        ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); })
        : [];
      const n = normOem_(p.oem);
      let row = -1;

      if (originalOem) {
        const k = oems.indexOf(String(originalOem).trim());
        if (k < 0) return { ok: false, error: 'This part no longer exists (someone may have deleted it). Refresh and try again.' };
        row = k + 2;
      }
      for (let i = 0; i < oems.length; i++) {
        if (i + 2 === row) continue;
        if (normOem_(oems[i]) === n) return { ok: false, error: 'OEM code ' + oems[i] + ' already exists.' };
      }
      if (row < 0) row = Math.max(last, 1) + 1;

      writeRow_(sh, row, p);
      return { ok: true, part: p, created: !originalOem };
    } finally {
      lock.releaseLock();
    }
  });
}

function api_adjustStock(pin, oem, delta) {
  return guard_(pin, function () {
    let d = parseInt(delta, 10);
    if (isNaN(d) || d === 0) return { ok: false, error: 'Invalid change.' };
    d = Math.max(-1000, Math.min(1000, d));

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const sh = getSheet_();
      const row = findRow_(sh, oem);
      if (row < 0) return { ok: false, error: 'Part not found. Refresh and try again.' };
      const cell = sh.getRange(row, 8);
      const cur = parseInt(cell.getValue(), 10) || 0;
      const next = Math.max(0, cur + d);
      cell.setValue(next);
      return { ok: true, qty: next };
    } finally {
      lock.releaseLock();
    }
  });
}

function api_deletePart(pin, oem) {
  return guard_(pin, function () {
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const sh = getSheet_();
      const row = findRow_(sh, oem);
      if (row < 0) return { ok: true }; // already gone
      sh.deleteRow(row);
      return { ok: true };
    } finally {
      lock.releaseLock();
    }
  });
}

/* ------------------------------ Security ------------------------------ */

function guard_(pin, fn) {
  const e = checkPin_(pin);
  if (e) return { ok: false, error: e };
  try {
    return fn();
  } catch (err) {
    return { ok: false, error: 'Server error: ' + (err && err.message ? err.message : err) };
  }
}

function checkPin_(pin) {
  if (!pin) return 'AUTH';
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('pin_fails') || 0);
  if (fails >= MAX_PIN_FAILS) return 'LOCKED';
  if (String(pin) !== String(STAFF_PIN)) {
    cache.put('pin_fails', String(fails + 1), 900);
    return 'AUTH';
  }
  if (fails) cache.remove('pin_fails');
  return null;
}

/* ------------------------------ Sheet helpers ------------------------------ */

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) initSheet_(sh);
  return sh;
}

function initSheet_(sh) {
  // Text format keeps leading zeros and dashes exactly as typed (e.g. 04495-52040).
  sh.getRange('A:G').setNumberFormat('@');
  sh.getRange('I:I').setNumberFormat('@');
  sh.getRange('H:H').setNumberFormat('0');

  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
    .setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
  sh.setFrozenRows(1);

  const widths = [130, 220, 220, 140, 220, 170, 150, 90, 320];
  widths.forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });

  sh.getRange(2, 1, SEED_ROWS.length, HEADERS.length).setValues(SEED_ROWS);
}

function readAll_(sh) {
  const last = sh.getLastRow();
  if (last < 2) return [];
  const vals = sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
  const out = [];
  vals.forEach(function (r) {
    const oem = String(r[0]).trim();
    if (!oem) return;
    out.push({
      oem: oem,
      aftermarket: String(r[1]).trim(),
      name: String(r[2]).trim(),
      category: String(r[3]).trim() || 'Other',
      chassis: String(r[4]).trim(),
      engine: String(r[5]).trim(),
      bin: String(r[6]).trim(),
      qty: Math.max(0, parseInt(r[7], 10) || 0),
      image: String(r[8]).trim()
    });
  });
  return out;
}

function writeRow_(sh, row, p) {
  const rng = sh.getRange(row, 1, 1, HEADERS.length);
  rng.setNumberFormat('@');
  sh.getRange(row, 8).setNumberFormat('0');
  rng.setValues([[p.oem, p.aftermarket, p.name, p.category, p.chassis, p.engine, p.bin, p.qty, p.image]]);
}

function findRow_(sh, oem) {
  const last = sh.getLastRow();
  if (last < 2) return -1;
  const target = String(oem || '').trim();
  const col = sh.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < col.length; i++) {
    if (String(col[i][0]).trim() === target) return i + 2;
  }
  return -1;
}

function normOem_(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function clean_(v, max) {
  return String(v == null ? '' : v)
    .replace(/[\r\n]+/g, ' / ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max || 300);
}

function cleanPart_(p) {
  p = p || {};
  const out = {
    oem: clean_(p.oem, 60),
    aftermarket: clean_(p.aftermarket, 400),
    name: clean_(p.name, 150),
    category: clean_(p.category, 60) || 'Other',
    chassis: clean_(p.chassis, 300),
    engine: clean_(p.engine, 300),
    bin: clean_(p.bin, 60),
    qty: 0,
    image: clean_(p.image, 600)
  };
  const q = parseInt(p.qty, 10);
  out.qty = isNaN(q) ? 0 : Math.max(0, Math.min(q, 1000000));

  if (!normOem_(out.oem)) return { error: 'OEM part number is required.' };
  if (!out.name) return { error: 'Part name is required.' };
  if (out.image && !/^https?:\/\//i.test(out.image) && !/^[\w-]{20,}$/.test(out.image)) {
    return { error: 'Blueprint link must be a web address (paste the Google Drive share link).' };
  }
  return out;
}
