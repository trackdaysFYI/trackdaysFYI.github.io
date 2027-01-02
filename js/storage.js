export const STORAGE_KEYS = {
  savedEvents: "trackdaysFYI:userSavedEvents",
  vehicleTypes: "trackdaysFYI:userVehicleTypes",
  eventTypes: "trackdaysFYI:userEventTypes",
  emptyTracks: "trackdaysFYI:showEmptyTracks",
  weekdays: "trackdaysFYI:userWeekdays",
  hosts: "trackdaysFYI:userHosts",  // legacy selected-host list; drop after 2027-03-01
  hostsOff: "trackdaysFYI:userHostsOff",
  tracksOff: "trackdaysFYI:userTracksOff",
  travelRadius: "trackdaysFYI:travelRadius",
  homeLocation: "trackdaysFYI:homeLocation",
  gpsLocation: "trackdaysFYI:gpsLocation",
  headerAdClosed: "headerAdClosed",
};

export function readStoredList(key) {
  try {
    let raw = localStorage.getItem(key);
    if (raw === null) return null;
    let arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : null;
  } catch (e) {
    return null;
  }
}

export function writeStoredList(key, items) {
  localStorage.setItem(key, JSON.stringify([...items]));
}

export function clearStoredHostsOff() {
  localStorage.removeItem(STORAGE_KEYS.hostsOff);
}

// Drop this cleanup after 2027-03-01, once old userHosts saves no longer matter.
export function clearLegacyStoredHosts() {
  localStorage.removeItem(STORAGE_KEYS.hosts);
}

export function loadSavedEvents() {
  return new Set(readStoredList(STORAGE_KEYS.savedEvents) || []);
}

export function persistSavedEvents(savedSet) {
  writeStoredList(STORAGE_KEYS.savedEvents, savedSet);
}

export function clearSavedEvents() {
  localStorage.removeItem(STORAGE_KEYS.savedEvents);
}

function loadLocation(key) {
  let stored = readStoredList(key);
  if (!stored || stored.length !== 2) return null;
  let lat = Number(stored[0]);
  let lng = Number(stored[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return [lat, lng];
}

export function loadHomeLocation() {
  return loadLocation(STORAGE_KEYS.homeLocation);
}

export function loadGPSLocation() {
  return loadLocation(STORAGE_KEYS.gpsLocation);
}

export function persistGPSLocation(location) {
  try {
    writeStoredList(STORAGE_KEYS.gpsLocation, location);
  } catch {
    // The current page can still use the GPS fix if storage is unavailable.
  }
}

export function persistHomeLocation(latlng) {
  writeStoredList(STORAGE_KEYS.homeLocation, [latlng.lat, latlng.lng]);
}

export function loadRadiusIndex(radiusValues) {
  let raw = localStorage.getItem(STORAGE_KEYS.travelRadius);
  if (raw === null) return null;
  let index = radiusValues.indexOf(Number(raw));
  return index === -1 ? null : index;
}

export function persistRadius(radius) {
  localStorage.setItem(STORAGE_KEYS.travelRadius, String(radius));
}

export function ensureDefaultToggleCodes(key, allCodes) {
  if (!localStorage.getItem(key)) {
    localStorage.setItem(key, allCodes.join(""));
  }
}

export function readToggleCodes(key) {
  return localStorage.getItem(key) || "";
}

export function writeToggleCodes(key, codes) {
  localStorage.setItem(key, [...codes].join(""));
}

export function loadShowEmptyTracks(defaultOn) {
  let stored = localStorage.getItem(STORAGE_KEYS.emptyTracks);
  return stored === null ? defaultOn : stored === "1";
}

export function persistShowEmptyTracks(enabled) {
  localStorage.setItem(STORAGE_KEYS.emptyTracks, enabled ? "1" : "0");
}

export function clearStoredFilters() {
  localStorage.removeItem(STORAGE_KEYS.emptyTracks);
  localStorage.removeItem(STORAGE_KEYS.weekdays);
  localStorage.removeItem(STORAGE_KEYS.hosts);  // legacy; drop after 2027-03-01
  localStorage.removeItem(STORAGE_KEYS.hostsOff);
  localStorage.removeItem(STORAGE_KEYS.travelRadius);
  localStorage.removeItem(STORAGE_KEYS.tracksOff);
  localStorage.removeItem(STORAGE_KEYS.homeLocation);
}

export function isHeaderAdClosed() {
  return Boolean(localStorage.getItem(STORAGE_KEYS.headerAdClosed));
}

export function markHeaderAdClosed() {
  localStorage.setItem(STORAGE_KEYS.headerAdClosed, "true");
}
