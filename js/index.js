import {eventIconsHtml} from "./event-icons.js";
import {EVENT_TYPES, TRACKDAYS_URL, VEHICLE_TYPES, fetchJson} from "./config.js";
import {
  formatIsoUtcDate,
  formatRelativeTime,
  parseIsoDate,
  parseUtcTimestamp,
  todayIso,
  weekdayShort,
  WEEKDAYS_SHORT,
} from "./dates.js";
import {createMultiselect} from "./multiselect-dropdown.js";
import {escapeHtml, safeHttpUrl} from "./lap-record-shared.js";
import {
  STORAGE_KEYS,
  clearSavedEvents,
  clearStoredFilters,
  ensureDefaultToggleCodes,
  isHeaderAdClosed,
  loadShowEmptyTracks,
  markHeaderAdClosed,
  persistSavedEvents,
  persistShowEmptyTracks,
  clearLegacyStoredHosts,
  clearStoredHostsOff,
  readStoredList,
  readToggleCodes,
  writeStoredList,
  writeToggleCodes,
} from "./storage.js";
import {
  TRACK_ID_RE,
  getEventKey,
  migrateSavedEventTrackIds,
  state,
  updatePillCounts,
  updateTrackdaysVisibilityProperty,
} from "./filters.js";
import {downloadEventsICS} from "./ics.js";
import {
  createTrackMarkers,
  focusTrackMarker,
  getGPSLocation,
  resetHome,
  setHomeIcon,
  showAllTrackMarkers,
  unlockHome,
  updateTrackIcons,
  wireHomeAndRadius,
} from "./map.js";
import {openTrackContextMenu, syncOpenPopup, updateTrackPopup, wirePopupActions} from "./popup.js";
import {
  initIndexLapRecords,
  loadTrackRecords,
  openRecordForm,
  preloadLapRecords,
  resetRecordForm,
  setRecordsOpen,
} from "./index-lap-records.js";
import {initIndexSuggest, reportMissingEvent} from "./index-suggest.js";
import {wireDateRangePicker, renderDateRangeFilter} from "./date-range-picker.js";
import {
  renderCalendarView,
  resetCalendarMonth,
} from "./calendar-agenda.js";

const showCarEventsButton = document.getElementById("showCarEvents");
const showMotoEventsButton = document.getElementById("showMotoEvents");
const showSumoEventsButton = document.getElementById("showSumoEvents");
const orgSelectElement = document.getElementById("orgSelect");
const trackSelectElement = document.getElementById("trackSelect");
const showTracksWithoutEventsToggleElement = document.getElementById("showTracksWithoutEvents");
const showTrackdaysToggleElement = document.getElementById("showTrackdays");
const showSchoolsToggleElement = document.getElementById("showSchools");
const showRacesToggleElement = document.getElementById("showRaces");
const exportSavedEventsElement = document.getElementById("exportSavedEvents");
const resetElement = document.getElementById("resetFilters");
const finder = document.querySelector(".finder");
const retryElement = document.getElementById("finderRetry");
const calendarDates = document.getElementById("calendar-dates");

const vehiclePairs = [[showCarEventsButton, "C"], [showMotoEventsButton, "M"], [showSumoEventsButton, "S"]];
const eventPairs = [[showTrackdaysToggleElement, "T"], [showSchoolsToggleElement, "S"], [showRacesToggleElement, "R"]];

for (const [pairs, field] of [[vehiclePairs, "vehicleType"], [eventPairs, "eventType"]]) {
  for (const [button, code] of pairs) {
    button.insertAdjacentHTML("beforeend", eventIconsHtml({[field]: code}));
    button.lastElementChild.setAttribute("aria-hidden", "true");
  }
}

const orgSelectControl = createMultiselect(orgSelectElement);
const trackSelectControl = createMultiselect(trackSelectElement);

function persistWeekdays() {
  writeStoredList(STORAGE_KEYS.weekdays, state.selectedWeekdays);
}

function persistHosts() {
  let deselected = Object.values(state.orgs)
    .filter((org) => org.numEvents > 0 && !org.dropdownSelected)
    .map((org) => org.orgNickname);
  if (!deselected.length) clearStoredHostsOff();
  else writeStoredList(STORAGE_KEYS.hostsOff, deselected);
}

function applyStoredHosts() {
  clearLegacyStoredHosts();  // drop after 2027-03-01
  let stored = readStoredList(STORAGE_KEYS.hostsOff);
  if (!stored) return;
  let hidden = new Set(stored);
  Object.values(state.orgs).forEach((org) => {
    org.dropdownSelected = org.numEvents > 0 && !hidden.has(org.orgNickname);
  });
}

function updateCalendar() {
  // trackdays should be sorted by distance before this
  renderDateRangeFilter();
  renderCalendarView();
  updatePillCounts();
}

function updateHostDropdown() {
  let visibleOrgs = new Set(state.trackdays.filter(td => td.visibilityDropdown).map(td => td.org));
  // delete and recreate options so orgs are alphabetical
  orgSelectElement.options.length = 0;
  Object.values(state.orgs).filter(org => org.numEvents > 0).forEach((org) => {
    if (visibleOrgs.has(org.orgNickname)) {
      org.dropdownOption.selected = org.dropdownSelected;
      orgSelectElement.add(org.dropdownOption);
    }
  });
  orgSelectControl.refresh();
}

function updateTrackDropdown() {
  const trackIds = new Set(state.trackdays
    .filter(td => td.visibilityDropdown && state.orgs[td.org].dropdownSelected)
    .map(td => td.trackId));
  const options = [...trackIds].map(id => {
    const track = state.tracks[id];
    const label = track.showNickname && track.nickname ? `${track.name} (${track.nickname})` : track.name;
    const option = new Option(label, id);
    option.selected = !state.deselectedTrackIds.has(option.value);
    return option;
  }).sort((a, b) => a.text.localeCompare(b.text));
  trackSelectElement.replaceChildren(...options);
  trackSelectControl.refresh();
}

function refresh({trackVisibility = false, popup = false, calendar = false, dropdown = false} = {}) {
  updateTrackdaysVisibilityProperty();
  updateTrackIcons(trackVisibility);
  if (popup) updateTrackPopup();
  if (calendar) updateCalendar();
  if (dropdown) {
    updateHostDropdown();
    updateTrackDropdown();
  }
}

function setTrackSelected(trackId, selected) {
  if (selected) state.deselectedTrackIds.delete(trackId);
  else state.deselectedTrackIds.add(trackId);
}

function applyTrackSelection() {
  writeStoredList(STORAGE_KEYS.tracksOff, state.deselectedTrackIds);
  refresh({trackVisibility: true, popup: true, calendar: true});
}

function resetDateFilters() {
  state.dateFilterStart = null;
  state.dateFilterEnd = null;
}

function updateDateFilter(start, end) {
  state.dateFilterStart = start;
  state.dateFilterEnd = end;
  resetCalendarMonth();
  refresh({trackVisibility: true, popup: true, calendar: true});
}

function onEventSaveToggle(btn) {
  let key = decodeURIComponent(btn.getAttribute("data-event-key"));
  let nowSaved = !state.savedEventsSet.has(key);
  if (nowSaved) state.savedEventsSet.add(key);
  else state.savedEventsSet.delete(key);
  persistSavedEvents(state.savedEventsSet);
  btn.setAttribute("aria-pressed", nowSaved ? "true" : "false");
  btn.title = nowSaved ? "Unsave Event" : "Save Event";
  btn.setAttribute("aria-label", nowSaved ? "Unsave Event" : "Save Event");
  let item = btn.closest(".event-item");
  if (item) item.classList.toggle("is-saved", nowSaved);
  if (state.trackdays) {
    // do not refresh the open popup, so an accidental unsave can be checked again
    refresh({trackVisibility: true, calendar: true});
  }
}

function alertOnMissingSavedEvents() {
  if (!state.trackdays) return;
  let currentEventKeys = new Set(state.trackdays.map(td => getEventKey(td)));
  let unmatchedSavedEvents = [...state.savedEventsSet].filter(key => !currentEventKeys.has(key));
  if (unmatchedSavedEvents.length === 0) return;
  let eventList = unmatchedSavedEvents
    .map((key) => {
      let [date, org, track] = key.split("|");
      return `${date} | ${track} | ${org}`;
    })
    .join("\n");
  alert(`Previously saved events have been cancelled or modified:\n${eventList}`);
  unmatchedSavedEvents.forEach((key) => {state.savedEventsSet.delete(key);});
  persistSavedEvents(state.savedEventsSet);
}

let showSyncInfo = false;
function toggleSyncInfo() {
  if (showSyncInfo) {
    document.getElementById("syncInfo").innerHTML = "";
    showSyncInfo = false;
    return;
  }
  let tbody = Object.values(state.orgs).map(org => {
    let orgUrl = safeHttpUrl(org.url);
    let name = escapeHtml(org.org);
    let nameCell = orgUrl ? `<a href="${escapeHtml(orgUrl)}" target="_blank" rel="noopener">${name}</a>` : name;
    return `
      <tr>
        <td>${nameCell}</td>
        <td>${org.numEvents}</td>
        <td>${formatRelativeTime(org.syncTimeUTC)}</td>
      </tr>
    `;
  }).join("");
  let tbl = `
    <div class="sync-columns">
      <table class="center gray sync-table">
        <thead><tr>
          <th>Host</th>
          <th>Events</th>
          <th>Last Sync</th>
        </tr></thead>
        <tbody>${tbody}</tbody>
      </table>
    </div>`;
  document.getElementById("syncInfo").innerHTML = "<hr>" + tbl;
  showSyncInfo = true;
}

async function fetchAndNormalizeTrackdays() {
  const data = await fetchJson(TRACKDAYS_URL);
  let rawOrgs = data.orgs;
  let rawTracks = data.tracks;

  let tracks = rawTracks.reduce((obj, v) => {
    if (!v.trackId) return obj;
    obj[String(v.trackId)] = v;
    return obj;
  }, {});
  let orgList = rawOrgs.map(org => ({
    ...org,
    numEvents: org.events.length,
    events: org.events.map(e => ({...e, org: org.orgNickname, url: e.url || org.url})),
  }));
  let todayKey = todayIso();
  let trackdays = orgList.flatMap(({events}) => events).map(td => {
    let parsed = parseIsoDate(td.date);
    let dateKey = parsed ? formatIsoUtcDate(parsed) : String(td.date || "");
    return {...td, dateKey, weekday: weekdayShort(dateKey)};
  }).filter((td) => td.dateKey >= todayKey && td.trackId && tracks[td.trackId]);
  trackdays.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  orgList = orgList.map(({events, ...item}) => ({
    ...item,
    syncTimeUTC: parseUtcTimestamp(item.syncTimeUTC),
    dropdownOption: new Option(item.org, item.orgNickname),
    dropdownSelected: (item.numEvents > 0),
  }));
  orgList.sort((a, b) => a.org.localeCompare(b.org));

  let lastSync = orgList.reduce((latest, org) => org.syncTimeUTC > latest ? org.syncTimeUTC : latest, null);
  document.getElementById("lastSyncTime").textContent = lastSync ? formatRelativeTime(lastSync) : "unknown";
  const eventCount = trackdays.reduce((sum, td) => sum + [...td.eventType].filter(t => EVENT_TYPES[t]).length, 0);
  const organizerCount = new Set(trackdays.map(td => td.org)).size;
  document.getElementById("numTrackdays").textContent = eventCount.toLocaleString();
  document.getElementById("numOrgs").textContent = organizerCount.toLocaleString();

  migrateSavedEventTrackIds(tracks);
  state.tracks = tracks;
  state.trackdays = trackdays;
  state.orgs = orgList.reduce((result, org) => {
    result[org.orgNickname] = org;
    return result;
  }, {});
}

function setFilterToggle(buttonElement, enabled) {
  buttonElement.classList.toggle("on", enabled);
  buttonElement.setAttribute("aria-pressed", enabled ? "true" : "false");
}

function bindToggleGroup(pairs, {selectedSet, storageKey, onChange}) {
  let stored = readToggleCodes(storageKey);
  for (const [buttonElement, code] of pairs) {
    let enabled = stored.includes(code);
    setFilterToggle(buttonElement, enabled);
    if (enabled) selectedSet.add(code);
    buttonElement.addEventListener("click", () => {
      let nowEnabled = !selectedSet.has(code);
      if (nowEnabled) selectedSet.add(code);
      else selectedSet.delete(code);
      setFilterToggle(buttonElement, nowEnabled);
      writeToggleCodes(storageKey, selectedSet);
      if (onChange) onChange(nowEnabled, code);
    });
  }
}

function enableAllToggles(pairs, selectedSet, storageKey, allCodes) {
  for (const [buttonElement] of pairs) setFilterToggle(buttonElement, true);
  selectedSet.clear();
  allCodes.forEach(code => selectedSet.add(code));
  writeToggleCodes(storageKey, allCodes);
}

function wireFilterControls() {

  applyStoredHosts();
  state.deselectedTrackIds = new Set(readStoredList(STORAGE_KEYS.tracksOff) ?? []);
  orgSelectElement.addEventListener("change", () => {
    Array.from(orgSelectElement.options).forEach((opt) => {
      state.orgs[opt.value].dropdownSelected = opt.selected;
    });
    persistHosts();
    refresh({trackVisibility: true, popup: true, calendar: true});
    updateTrackDropdown();
  });
  trackSelectElement.addEventListener("change", () => {
    for (const option of trackSelectElement.options) {
      setTrackSelected(option.value, option.selected);
    }
    applyTrackSelection();
  });

  ensureDefaultToggleCodes(STORAGE_KEYS.vehicleTypes, Object.keys(VEHICLE_TYPES));
  ensureDefaultToggleCodes(STORAGE_KEYS.eventTypes, Object.keys(EVENT_TYPES));

  bindToggleGroup(vehiclePairs, {
    selectedSet: state.selectedVehicleTypes,
    storageKey: STORAGE_KEYS.vehicleTypes,
    onChange() {
      if (state.selectedVehicleTypes.size > 0) {
        setHomeIcon(state.selectedVehicleTypes.has("C"));
      }
      refresh({trackVisibility: true, popup: true, calendar: true, dropdown: true});
    },
  });
  if (state.selectedVehicleTypes.size === 0 || state.selectedVehicleTypes.has("C")) {
    setHomeIcon(true);
  }

  bindToggleGroup(eventPairs, {
    selectedSet: state.selectedEventTypes,
    storageKey: STORAGE_KEYS.eventTypes,
    onChange() {
      refresh({trackVisibility: true, popup: true, calendar: true, dropdown: true});
    },
  });

  let storedWeekdays = readStoredList(STORAGE_KEYS.weekdays);
  state.selectedWeekdays = new Set(storedWeekdays ?? WEEKDAYS_SHORT);

  showTracksWithoutEventsToggleElement.addEventListener("click", () => {
    let nowEnabled = !showTracksWithoutEventsToggleElement.classList.contains("on");
    setFilterToggle(showTracksWithoutEventsToggleElement, nowEnabled);
    persistShowEmptyTracks(nowEnabled);
    refresh({trackVisibility: true});
  });
  setFilterToggle(
    showTracksWithoutEventsToggleElement,
    loadShowEmptyTracks(showTracksWithoutEventsToggleElement.classList.contains("on"))
  );

  const exportDialog = document.getElementById("calendarExportDialog");
  exportSavedEventsElement.addEventListener("click", () => {
    if (!state.trackdays?.some(td => state.savedEventsSet.has(getEventKey(td)))) {
      downloadEventsICS({includeMatching: true});
      return;
    }
    exportDialog.returnValue = "";
    exportDialog.showModal();
  });
  exportDialog.addEventListener("close", () => {
    if (exportDialog.returnValue === "matching" || exportDialog.returnValue === "saved") {
      downloadEventsICS({includeMatching: exportDialog.returnValue === "matching"});
    }
  });

  resetElement.addEventListener("click", () => {
    let savedEventsPrompt = [...state.savedEventsSet].sort((a, b) => {
      let [dateA] = a.split("|");
      let [dateB] = b.split("|");
      return dateA.localeCompare(dateB) || a.localeCompare(b);
    }).map((eventKey) => {
      let [date, org, trackId] = eventKey.split("|");
      let track = state.tracks[trackId];
      return `${date} | ${track?.nickname || track?.name || trackId} | ${org}`;
    }).join("\n");
    if (state.savedEventsSet.size > 0 && confirm(`Also clear all saved events?\n\n${savedEventsPrompt}`)) {
      state.savedEventsSet.clear();
      clearSavedEvents();
    }

    clearStoredFilters();

    enableAllToggles(vehiclePairs, state.selectedVehicleTypes, STORAGE_KEYS.vehicleTypes, Object.keys(VEHICLE_TYPES));
    enableAllToggles(eventPairs, state.selectedEventTypes, STORAGE_KEYS.eventTypes, Object.keys(EVENT_TYPES));
    setHomeIcon(true);

    Object.values(state.orgs).forEach(org => org.dropdownSelected = (org.numEvents > 0));
    state.deselectedTrackIds.clear();
    setFilterToggle(showTracksWithoutEventsToggleElement, true);
    showAllTrackMarkers();

    resetDateFilters();
    resetCalendarMonth();
    state.selectedWeekdays = new Set(WEEKDAYS_SHORT);
    unlockHome();
    resetHome(refresh);
  });
}

function wireStaticListeners() {
  wireDateRangePicker(updateDateFilter);

  wirePopupActions({
    onSaveEvent: onEventSaveToggle,
    onMissingEvent: reportMissingEvent,
    onRecordsTab: setRecordsOpen,
    onAddRecord: openRecordForm,
    onClearDateRange: () => {
      resetDateFilters();
      resetCalendarMonth();
      refresh({trackVisibility: true, popup: true, calendar: true});
    },
  });

  document.getElementById("lastSyncMessage").addEventListener("click", (event) => {
    toggleSyncInfo();
    event.currentTarget.setAttribute("aria-expanded", String(showSyncInfo));
  });

  calendarDates.addEventListener("click", (event) => {
    let button = event.target.closest("button[data-cal-weekday]");
    if (!button || button.matches(":disabled")) return;
    let weekday = button.dataset.calWeekday;
    let days = state.selectedWeekdays;
    if (days.has(weekday)) days.delete(weekday);
    else days.add(weekday);
    persistWeekdays();
    refresh({trackVisibility: true, popup: true, calendar: true});
    if (!button.isConnected) {
      calendarDates.querySelector(`[data-cal-weekday="${weekday}"]`)?.focus({preventScroll: true});
    }
  });

  document.getElementById("calendar").addEventListener("click", (event) => {
    let star = event.target.closest(".event-save-star");
    if (!star) return;
    event.preventDefault();
    onEventSaveToggle(star);
  }, true);

  const headerAd = document.getElementById("fotosort-ad");
  if (isHeaderAdClosed()) headerAd.hidden = true;
  document.getElementById("close-ad").addEventListener("click", () => {
    headerAd.hidden = true;
    markHeaderAdClosed();
  });
}

function requestedFinderTrackId() {
  let trackId = (new URLSearchParams(location.search).get("trackId") || "").trim().toLowerCase();
  return TRACK_ID_RE.test(trackId) ? trackId : "";
}

function openTrack(trackKey) {
  if (trackKey !== state.lastOpenedTrack) resetRecordForm();
  state.lastOpenedTrack = trackKey;
  loadTrackRecords(trackKey);
}

function applyFinderTrackDeepLink() {
  let trackId = requestedFinderTrackId();
  if (!trackId || !state.tracks || !state.tracks[trackId]) return;
  openTrack(trackId);
  updateTrackPopup();
  focusTrackMarker(trackId);
}

function showFinderStatus(resultsState, message, hostMessage, trackMessage) {
  finder.dataset.resultsState = resultsState;
  retryElement.hidden = resultsState !== "error";
  document.getElementById("finderResultsMessage").textContent = message;
  finder.querySelector(".finder-mobile-status").textContent = message;
  document.querySelector("#finderHostStatus .optext").textContent = hostMessage;
  document.querySelector("#finderTrackStatus .optext").textContent = trackMessage;
}

async function visualizeData() {
  showFinderStatus("loading", "Loading events...", "Loading hosts…", "Loading tracks…");
  try {
    await fetchAndNormalizeTrackdays();
  } catch {
    showFinderStatus("error", "Couldn’t load events.", "Hosts unavailable", "Tracks unavailable");
    return;
  }

  createTrackMarkers({
    onTrackOpen: openTrack,
    onPopupOpen: syncOpenPopup,
    onTrackContextMenu(track, marker) {
      const trackId = marker.options.trackId;
      const hidden = state.deselectedTrackIds.has(trackId);
      openTrackContextMenu(track, marker, hidden, () => {
        setTrackSelected(trackId, hidden);
        applyTrackSelection();
        updateTrackDropdown();
      });
    },
  });
  wireHomeAndRadius(refresh);
  wireFilterControls();
  resetHome(refresh);
  document.getElementById("eventInfoText").hidden = false;
  document.getElementById("finderHostControl").hidden = false;
  document.getElementById("finderTrackControl").hidden = false;
  finder.querySelector(".filter-bar").disabled = false;
  document.getElementById("map").inert = false;
  document.getElementById("finderEventList").hidden = false;
  finder.dataset.resultsState = "ready";
  applyFinderTrackDeepLink();
  if (Object.keys(state.orgs).length) alertOnMissingSavedEvents();
}

initIndexLapRecords({updateTrackPopup});
initIndexSuggest();
wireStaticListeners();
retryElement.addEventListener("click", visualizeData);
getGPSLocation((opts) => {
  refresh(opts);
  // GPS can arrive after the first resetHome and would otherwise steal the deep-linked view.
  applyFinderTrackDeepLink();
});
visualizeData();
preloadLapRecords();
