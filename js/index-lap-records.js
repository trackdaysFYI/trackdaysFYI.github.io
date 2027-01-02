import {LAP_RECORDS_URL, fetchJson, vehicleFullLabel} from "./config.js";
import {
  escapeHtml,
  safeHttpUrl,
  timeToMs,
  formatLapTime,
  suggestedClasses,
  raceTag,
  fillTrackSelectOptions,
  createLapRecordDialog,
} from "./lap-record-shared.js";
import {state} from "./filters.js";

let lapRecords = {tracks: {}};
export let recordsUi = {open: false, submitting: false, submitId: 0};
// Toggle: true = preload all tracks' lap records in the background.
// false = per-track fetch in loadTrackRecords on popup/form open (use when volume grows).
const PRELOAD_ALL_LAP_RECORDS = true;
let lapRecordsPreload;
let onPopupUpdate = null;
let recordDialogCtrl = null;

function catalogTrackId(trackKey) {
  let track = state.tracks && state.tracks[trackKey];
  return track && track.trackId ? String(track.trackId) : "";
}

function trackRecords(trackKey) {
  let id = catalogTrackId(trackKey) || trackKey;
  let entry = lapRecords.tracks && lapRecords.tracks[id];
  return entry && entry.records ? entry.records : [];
}

function recordClassName(record) {
  return record.vehicleClass || "";
}

export function preloadLapRecords() {
  if (PRELOAD_ALL_LAP_RECORDS) lapRecordsPreload = fetchAllLapRecords();
}

async function fetchAllLapRecords() {
  try {
    let records = await fetchJson(LAP_RECORDS_URL + "?maxPerClass=3");
    if (!Array.isArray(records)) throw new Error("Unable to load lap records.");
    let byTrack = new Map();
    records.forEach((record) => {
      let key = String(record.trackId || "");
      if (!key) return;
      if (!byTrack.has(key)) byTrack.set(key, []);
      byTrack.get(key).push(record);
    });
    return byTrack;
  } catch {
    return null;
  }
}

export async function loadTrackRecords(trackKey) {
  if (!trackKey) {
    onPopupUpdate?.();
    return;
  }
  let id = catalogTrackId(trackKey) || trackKey;
  let entry = lapRecords.tracks[id];
  if (entry && (entry.loaded || entry.loading)) {
    onPopupUpdate?.();
    return;
  }
  lapRecords.tracks[id] = {records: [], loading: true, loaded: false, error: ""};
  if (state.lastOpenedTrack === trackKey) onPopupUpdate?.();
  try {
    let preloaded = await lapRecordsPreload;
    let records = preloaded
      ? preloaded.get(id) || []
      : await fetchJson(LAP_RECORDS_URL + "?trackId=" + encodeURIComponent(id) + "&maxPerClass=3");
    if (!Array.isArray(records)) throw new Error("Unable to load lap records.");
    lapRecords.tracks[id] = {records, loading: false, loaded: true, error: ""};
  } catch (err) {
    lapRecords.tracks[id] = {
      records: [],
      loading: false,
      loaded: false,
      error: err && err.status ? "HTTP " + err.status : "Unable to load lap records.",
    };
  }
  if (state.lastOpenedTrack === trackKey && recordsUi.open) onPopupUpdate?.();
  if (recordDialogCtrl && recordDialogCtrl.currentTrack() === trackKey) recordDialogCtrl.sync();
}

function preferredRecordType() {
  let types = ["C", "M"].filter(code => suggestedClasses(code).length);
  let preferred = ["C", "M", "S"].find(code => state.selectedVehicleTypes.has(code) && types.includes(code));
  return preferred || types[0] || "C";
}

export function setRecordsOpen(open) {
  recordsUi.open = open;
  if (open) {
    loadTrackRecords(state.lastOpenedTrack);
  } else {
    onPopupUpdate?.();
  }
}

function trackOptionLabel(track, key) {
  let name = (track && (track.name || track.nickname)) || key;
  if (track && track.showNickname && track.nickname && track.nickname !== track.name) name += ` (${track.nickname})`;
  return name;
}

function trackEntries() {
  if (!state.tracks) return [];
  return Object.keys(state.tracks).map(key => ({key, label: trackOptionLabel(state.tracks[key], key)}));
}

export function fillTrackSelect(select, selectedKey, placeholder) {
  fillTrackSelectOptions(select, trackEntries(), selectedKey, placeholder);
}

function trackSubtracks(trackKey) {
  let track = state.tracks ? state.tracks[trackKey] : null;
  if (!track || !Array.isArray(track.subtracks)) return [];
  return track.subtracks.map(name => String(name).trim()).filter(Boolean);
}

export function resetRecordForm() {
  recordDialogCtrl?.reset();
}

export function openRecordForm() {
  recordDialogCtrl?.open();
}

export function recordsListHtml(trackKey, wrapList) {
  let add = `<button type="button" class="rec-add" data-popup-action="add-record">Add a Lap Record</button>`;
  let id = catalogTrackId(trackKey) || trackKey;
  let entry = lapRecords.tracks && lapRecords.tracks[id];
  let records = trackRecords(trackKey);
  let allRecords = records.length ? `<a class="rec-all" href="records.html?trackId=${encodeURIComponent(id)}" target="_blank" rel="noopener">All records</a>` : "";
  let footer = `<div class="rec-footer">${allRecords}${add}</div>`;
  let body = (inner) => wrapList(inner, footer);
  if (entry && entry.loading && !records.length) return body(`<div class="empty">Loading lap records...</div>`);
  if (entry && entry.error && !records.length) return body(`<div class="empty">${escapeHtml(entry.error)}</div>`);
  let shown = records.filter(r => state.selectedVehicleTypes.has(r.vehicleType));
  let emptyMessage = records.length ? "No lap records for the selected vehicles" : "No Lap Records";
  if (!shown.length) return body(`<div class="empty">${emptyMessage}</div>`);
  function groupsHtml(typeRows) {
    let bySub = new Map();
    typeRows.forEach(r => {
      let sub = r.subtrack || "";
      if (!bySub.has(sub)) bySub.set(sub, []);
      bySub.get(sub).push(r);
    });
    return [...bySub.entries()].map(([sub, rows]) => {
      let bestByClass = new Map();
      rows.forEach(r => {
        let vehicleClass = recordClassName(r);
        let ms = timeToMs(r.time);
        if (!bestByClass.has(vehicleClass) || ms < bestByClass.get(vehicleClass)) bestByClass.set(vehicleClass, ms);
      });
      rows.sort((a, b) => {
        let classA = recordClassName(a);
        let classB = recordClassName(b);
        if (classA !== classB) {
          let d = bestByClass.get(classA) - bestByClass.get(classB);
          if (d !== 0) return d;
          return classA.localeCompare(classB);
        }
        return timeToMs(a.time) - timeToMs(b.time);
      });
      let heading = sub ? `<div class="rec-subhead">${escapeHtml(sub)}</div>` : "";
      let lastClass = null;
      let rank = 0;
      let body = rows.map(r => {
        let vehicleClass = recordClassName(r);
        let vehicleModel = [r.vehicleMake, r.vehicleModel].filter(v => v != null && v !== "").join(" ");
        if (vehicleClass !== lastClass) {
          lastClass = vehicleClass;
          rank = 1;
        } else {
          rank += 1;
        }
        let evidenceUrl = safeHttpUrl(r.evidence);
        let evidence = evidenceUrl ? `<a class="rec-evidence" href="${escapeHtml(evidenceUrl)}" target="_blank" rel="noopener" title="Evidence">▶</a>` : `<span class="rec-evidence"></span>`;
        let holder = r.holder ? `<span class="rec-holder">${escapeHtml(r.holder)}</span>` : `<span class="rec-holder"></span>`;
        let number = raceTag(r) ? `<span class="rec-number">${escapeHtml(raceTag(r))}</span>` : "";
        let vehicle = vehicleModel ? `<span class="rec-vehicle">${escapeHtml(vehicleModel)}</span>` : `<span class="rec-vehicle"></span>`;
        let classLabel = rank === 1 ? escapeHtml(vehicleClass) : "";
        let follow = rank > 1 ? " rec-follow" : "";
        return `<div class="rec-row${follow}"><span class="rec-class">${classLabel}</span><span class="rec-copy"><span class="rec-rank">${rank}</span>${holder}${number}${vehicle}<span class="rec-time">${escapeHtml(formatLapTime(r.time))}</span>${evidence}</span></div>`;
      }).join("");
      return heading + body;
    }).join("");
  }
  let typeSections = ["C", "M", "S"].filter(code => shown.some(r => r.vehicleType === code));
  let groups = typeSections.map((code, index) => {
    let heading = typeSections.length > 1 ? `<div class="rec-typehead${index ? "" : " first"}">${escapeHtml(vehicleFullLabel(code))}</div>` : "";
    return heading + groupsHtml(shown.filter(r => r.vehicleType === code));
  }).join("");
  return body(groups);
}

export function initIndexLapRecords({updateTrackPopup}) {
  onPopupUpdate = updateTrackPopup;
  recordDialogCtrl = createLapRecordDialog({
    dialog: document.getElementById("recordDialog"),
    state: recordsUi,
    getTrackEntries: trackEntries,
    getSubtracks: trackSubtracks,
    getRecordsForTrack: trackRecords,
    getDefaultTrack: () => state.lastOpenedTrack,
    getDefaultVehicleType: preferredRecordType,
    onTrackChange: (trackKey) => { if (trackKey) loadTrackRecords(trackKey); },
    mapSubmitTrack: (nicknameKey) => catalogTrackId(nicknameKey) || nicknameKey,
  });
}
