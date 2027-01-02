import {eventIconsHtml, extraVehicles} from "./event-icons.js";
import {eventFullLabel, vehicleShortLabel} from "./config.js";
import {addYears, todayIso, WEEKDAYS, WEEKDAYS_SHORT} from "./dates.js";
import {escapeHtml, safeHttpUrl} from "./lap-record-shared.js";
import {getEventKey, passesFilters, state} from "./filters.js";

export function weekdayButtonsHtml() {
  return WEEKDAYS_SHORT.map((short, index) => {
    const name = WEEKDAYS[index];
    return `<button class="cal-weekday" type="button" role="checkbox" aria-label="${name}"
      aria-checked="${state.selectedWeekdays.has(short)}" data-cal-weekday="${short}">
      <span>${short}</span>
    </button>`;
  }).join("");
}

export function calendarHeatByDay(bounds) {
  let byDay = new Map();
  if (!state.trackdays) return byDay;
  let selectedDays = state.selectedWeekdays;
  state.trackdays.forEach((td) => {
    if (td.dateKey < bounds.min || td.dateKey > bounds.max) return;
    let saved = state.savedEventsSet.has(getEventKey(td));
    let passes = passesFilters(td, {radius: true, day: true, org: true, track: true, vehicle: true, event: true, selectedDays});
    if (!saved && !passes) return;
    if (!byDay.has(td.dateKey)) byDay.set(td.dateKey, []);
    byDay.get(td.dateKey).push(td);
  });
  return byDay;
}

export function selectableDateBounds({includeFilter = true} = {}) {
  let min = todayIso();
  let max = addYears(min, 1);
  if (includeFilter && state.dateFilterStart > min) min = state.dateFilterStart;
  if (includeFilter && state.dateFilterEnd && state.dateFilterEnd < max) max = state.dateFilterEnd;
  return {min, max};
}

export function eventRowHtml(td, {separateLink = false} = {}) {
  let track = state.tracks[td.trackId];
  let eventKey = getEventKey(td);
  let saved = state.savedEventsSet.has(eventKey);
  let org = state.orgs[td.org];
  let showOrg = track.nickname !== td.org;
  let price = td.price >= 0 ? "$" + td.price : "";
  let vehicle = state.selectedVehicleTypes.size > 1 ? [...td.vehicleType].map(code => extraVehicles[code] || vehicleShortLabel(code)).filter(Boolean).join("/") : "";
  let event = state.selectedEventTypes.size > 1 ? [...td.eventType].map(eventFullLabel).filter(Boolean).join("/") : "";
  let meta = [vehicle, event, td.subtrack, td.note].filter(Boolean).join(" · ");
  let dist = formatMiles(track.dist);
  let fullTrack = track.showNickname && track.nickname ? `${track.name} (${track.nickname})` : track.name;
  let shortTrack = track.nickname || track.name;
  let fullHost = org ? org.org : td.org;
  let shortHost = (org && org.orgNickname) || td.org;
  let titleInner = (trackLabel, hostLabel) => {
    let host = showOrg ? ` <span class="cal-event-org">${escapeHtml(hostLabel)}</span>` : "";
    return `${escapeHtml(trackLabel)}${host}`;
  };
  let metaHtml = meta ? `<span class="cal-event-meta">${escapeHtml(meta)}</span>` : "";
  let priceHtml = price ? `<span class="cal-event-price">${escapeHtml(price)}</span>` : "";
  let distHtml = dist ? `<span class="cal-event-dist">${escapeHtml(dist)}</span>` : "";
  let side = (priceHtml || distHtml) ? `<span class="cal-event-side">${priceHtml}${distHtml}</span>` : "";
  let fullTitleText = showOrg ? `${fullTrack} ${fullHost}` : fullTrack;
  let titleAttr = fullTitleText !== (showOrg ? `${shortTrack} ${shortHost}` : shortTrack) ? ` title="${escapeHtml(fullTitleText)}"` : "";
  let inner = `<span class="cal-event-heading"><span class="cal-event-title allowSelect"${titleAttr}><span class="cal-event-full">${titleInner(fullTrack, fullHost)}</span><span class="cal-event-short">${titleInner(shortTrack, shortHost)}</span></span>${eventIconsHtml(td)}</span>${side}${metaHtml}`;
  let url = safeHttpUrl(td.url);
  let main = url && !separateLink
    ? `<a class="cal-event-main" href="${escapeHtml(url)}" target="_blank" rel="noopener">${inner}</a>`
    : `<div class="cal-event-main">${inner}</div>`;
  let open = url && separateLink
    ? `<a class="cal-event-open btn-action" href="${escapeHtml(url)}" target="_blank" rel="noopener" aria-label="Open event for ${escapeHtml(fullTitleText)}">Open <span aria-hidden="true">↗</span></a>`
    : "";
  return `<div class="cal-event event-item${saved ? " is-saved" : ""}">${main}${open}${saveStarHtml(eventKey, saved)}</div>`;
}

export function saveStarHtml(key, saved, {popupAction = false} = {}) {
  let label = saved ? "Unsave Event" : "Save Event";
  let action = popupAction ? ` data-popup-action="save-event"` : "";
  return `<button type="button" class="event-save-star" title="${label}" aria-label="${label}" aria-pressed="${saved ? "true" : "false"}" data-event-key="${encodeURIComponent(key)}"${action}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6l2.5 5.1 5.6.8-4 3.9.9 5.6L12 16.8 7 19l.9-5.6-4-3.9 5.6-.8z"/></svg></button>`;
}

export function formatMiles(dist) {
  if (typeof dist !== "number" || !isFinite(dist)) return "";
  if (dist < 1) return "<1 mi";
  return Math.round(dist) + " mi";
}
