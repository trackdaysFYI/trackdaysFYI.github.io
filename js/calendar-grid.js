import {
  addDays, dayOfWeek, formatDayHeading, formatMonthDay, todayIso, WEEKDAYS, WEEKDAYS_SHORT,
} from "./dates.js";
import {escapeHtml} from "./lap-record-shared.js";
import {getEventKey, state} from "./filters.js";
import {calendarHeatByDay, eventRowHtml, selectableDateBounds} from "./calendar.js";

const root = document.getElementById("calendar-dates");
const compactMedia = document.body.hasAttribute("data-compact-calendar") && matchMedia("(max-width: 700px)");
let expandedDate;
let scroll;
let days;
let weeks;
let emptyMessage;
let eventsByDay;

export function resetCalendarMonth() {
  expandedDate = undefined;
  if (scroll) scroll.scrollTop = 0;
}

function mount(bounds) {
  const headings = WEEKDAYS.map((name, index) =>
    `<button class="cal-weekday" type="button" data-cal-weekday="${WEEKDAYS_SHORT[index]}" aria-label="${name}">${compactMedia?.matches ? name.slice(0, 3) : name}</button>`
  ).join("");
  const rows = [];
  let cells = [];
  let weekStart = bounds.min;
  for (let key = bounds.min; key <= bounds.max; key = addDays(key, 1)) {
    const weekday = dayOfWeek(key);
    cells.push(`<div class="date-cell" style="grid-column:${weekday + 1}">
      <button type="button" class="date-select" data-cal-day="${key}"></button>
    </div>`);
    if (weekday === 6 || key === bounds.max) {
      rows.push(`<div class="week" data-start="${weekStart}" data-end="${key}">${cells.join("")}</div>`);
      cells = [];
      weekStart = addDays(key, 1);
    }
  }
  root.innerHTML = `<div class="weekday-headings">${headings}</div>
    <div class="month-scroll">${rows.join("")}</div>
    <p class="calendar-empty" role="status" hidden>No events match your filters.</p>`;
  scroll = root.querySelector(".month-scroll");
  days = [...scroll.querySelectorAll("[data-cal-day]")];
  weeks = [...scroll.querySelectorAll(".week")];
  emptyMessage = root.querySelector(".calendar-empty");
}

function trimEmptyWeeks() {
  const first = days.find(day => eventsByDay.has(day.dataset.calDay))?.dataset.calDay;
  const last = days.findLast(day => eventsByDay.has(day.dataset.calDay))?.dataset.calDay;
  for (const week of weeks) {
    week.hidden = !first || week.dataset.end < first || week.dataset.start > last;
  }
  emptyMessage.hidden = Boolean(first);
}

function compactEvent(event) {
  const track = state.tracks[event.trackId];
  const name = track.nickname || track.name;
  const host = name === event.org ? "" : escapeHtml(event.org);
  const saved = state.savedEventsSet.has(getEventKey(event));
  return `<span class="short-event${saved ? " saved" : ""}">
    <b>${saved ? "★ " : ""}${escapeHtml(name)}</b><span>${host}</span>
  </span>`;
}

function updateDay(button) {
  const key = button.dataset.calDay;
  const items = eventsByDay.get(key) || [];
  const cell = button.parentElement;
  const label = formatDayHeading(key);
  const count = items.length;
  cell.classList.toggle("excluded", !state.selectedWeekdays.has(WEEKDAYS_SHORT[dayOfWeek(key)]));
  cell.classList.toggle("today", key === todayIso());
  button.setAttribute("aria-label", `${label}, ${count} events`);
  const events = compactMedia?.matches
    ? `<span class="compact-count">${count || "·"}</span>`
    : items.map(compactEvent).join("");
  button.innerHTML = `<span class="number">${formatMonthDay(key)}</span>${events}`;
  if (count || compactMedia?.matches) button.setAttribute("aria-expanded", "false");
  else button.removeAttribute("aria-expanded");
}

function showDetails(expanded) {
  const previousDetails = scroll.querySelector(".day-details");
  const previousDate = previousDetails?.dataset.detailDate;
  if (previousDetails) {
    const week = previousDetails.closest(".week");
    week.classList.remove("expanded");
    week.querySelector('[aria-expanded="true"]')?.setAttribute("aria-expanded", "false");
    previousDetails.remove();
  }
  const items = eventsByDay.get(expanded);
  const compact = compactMedia?.matches;
  if (!expanded || (!compact && !items?.length)) {
    root.style.removeProperty("--weekday-columns");
    return;
  }
  const button = scroll.querySelector(`[data-cal-day="${expanded}"]`);
  if (!button || button.closest(".week").hidden) return;
  const week = button.closest(".week");
  week.classList.add("expanded");
  if (!compact) {
    root.style.setProperty("--weekday-columns", WEEKDAYS.map((_, index) =>
      index === dayOfWeek(expanded) ? "minmax(0, 3fr)" : "minmax(0, 1fr)"
    ).join(" "));
  }
  button.setAttribute("aria-expanded", "true");
  const heading = compact ? `<h3>${formatDayHeading(expanded)}</h3>` : "";
  const rows = items?.length
    ? items.map(item => eventRowHtml(item, {separateLink: true})).join("")
    : '<p class="calendar-empty">No events on this date.</p>';
  const opening = previousDate === expanded ? "" : " is-opening";
  const details = `<div class="day-details cal-list${opening}" data-detail-date="${expanded}">${heading}${rows}</div>`;
  if (compact) week.insertAdjacentHTML("beforeend", details);
  else button.insertAdjacentHTML("afterend", details);
}

export function renderCalendarView() {
  const bounds = selectableDateBounds();
  if (!days?.length || !root.contains(days[0]) || days[0].dataset.calDay !== bounds.min || days.at(-1).dataset.calDay !== bounds.max) mount(bounds);
  eventsByDay = calendarHeatByDay(bounds);
  for (const heading of root.querySelectorAll("[data-cal-weekday]")) {
    heading.setAttribute("aria-pressed", String(state.selectedWeekdays.has(heading.dataset.calWeekday)));
  }
  days.forEach(updateDay);
  trimEmptyWeeks();
  showDetails(expandedDate);
}

function toggleDate(date) {
  expandedDate = expandedDate === date ? undefined : date;
  showDetails(expandedDate);
  if (expandedDate) {
    if (compactMedia?.matches) {
      scroll.querySelector(".day-details h3")?.scrollIntoView({block: "nearest"});
      return;
    }
    const week = scroll.querySelector(".week.expanded");
    if (week) {
      const bounds = scroll.getBoundingClientRect();
      const rect = week.getBoundingClientRect();
      scroll.scrollTop += Math.min(rect.top - bounds.top - 40, Math.max(0, rect.bottom - bounds.bottom));
    }
  }
}

root.addEventListener("click", event => {
  if (event.target.closest("a, .event-save-star")) return;
  const date = event.target.closest("[data-cal-day]");
  if (date) {
    toggleDate(date.dataset.calDay);
    return;
  }
  const previewDate = event.target.closest(".day-details")?.dataset.detailDate;
  const expanded = compactMedia?.matches && previewDate
    ? root.querySelector(`[data-cal-day="${previewDate}"]`)
    : event.target.closest(".date-cell")?.querySelector('[data-cal-day][aria-expanded="true"]');
  if (expanded) {
    toggleDate(expanded.dataset.calDay);
    expanded.focus({preventScroll: true});
  }
});

compactMedia?.addEventListener?.("change", () => {
  root.style.removeProperty("--weekday-columns");
  days = undefined;
  if (state.trackdays) renderCalendarView();
});
