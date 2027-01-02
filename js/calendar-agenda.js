import * as desktop from "./calendar-grid.js";
import {dayOfWeek, formatDayHeading, formatMonthDay, formatMonthDayYear, WEEKDAYS, WEEKDAYS_SHORT} from "./dates.js";
import {calendarHeatByDay, eventRowHtml, selectableDateBounds} from "./calendar.js";
import {state} from "./filters.js";
import {map} from "./map.js";

const mobile = matchMedia("(width < 62rem)");
const root = document.getElementById("calendar-dates");
let expandedDate;
let scrollDate;
let scrollFraction = 0;

export function resetCalendarMonth() {
  desktop.resetCalendarMonth();
  scrollDate = undefined;
  scrollFraction = 0;
  expandedDate = undefined;
}

function bindMouseScroll(scroller) {
  let drag;
  function endDrag() {
    drag = undefined;
    scroller.classList.remove("is-dragging");
  }

  scroller.addEventListener("pointerdown", event => {
    if (event.pointerType !== "mouse" || event.button !== 0 || scroller.scrollWidth <= scroller.clientWidth) return;
    drag = {x: event.clientX, scrollLeft: scroller.scrollLeft};
  });
  scroller.addEventListener("pointermove", event => {
    if (!drag || event.pointerType !== "mouse") return;
    const distance = event.clientX - drag.x;
    if (!scroller.hasPointerCapture(event.pointerId)) {
      if (Math.abs(distance) < 6) return;
      scroller.setPointerCapture(event.pointerId);
      scroller.classList.add("is-dragging");
    }
    scroller.scrollLeft = drag.scrollLeft - distance;
  });
  scroller.addEventListener("pointerleave", event => {
    if (!scroller.hasPointerCapture(event.pointerId)) endDrag();
  });
  scroller.addEventListener("pointerup", endDrag);
  scroller.addEventListener("lostpointercapture", endDrag);
  scroller.addEventListener("pointercancel", endDrag);
}

function renderAgenda() {
  const bounds = selectableDateBounds();
  const byDay = calendarHeatByDay(bounds);
  const dates = [...byDay.keys()].sort();
  const weekdays = WEEKDAYS_SHORT.map((short, index) =>
    `<button type="button" class="cal-weekday" data-cal-weekday="${short}" aria-label="Toggle ${WEEKDAYS[index]} events" aria-pressed="${state.selectedWeekdays.has(short)}">${short}</button>`
  ).join("");
  const strip = dates.map(date => {
    const count = byDay.get(date).length;
    return `<button type="button" class="agenda-date" data-agenda-date="${date}" aria-label="${formatDayHeading(date)}, ${count} ${count === 1 ? "event" : "events"}"
      aria-expanded="${date === expandedDate}">
      <span>${WEEKDAYS_SHORT[dayOfWeek(date)]}</span><strong>${formatMonthDay(date)}</strong><span>${count}</span></button>`;
  }).join("");
  root.innerHTML = `<h2 class="agenda-period"></h2>
  <div class="agenda-strip" role="group" aria-label="Filter by weekday">${weekdays}</div>
  ${dates.length ? `<div class="agenda-scroll" tabindex="0" role="group" aria-label="Scroll and select dates">${strip}</div>
  <div class="agenda-results"></div>` : '<p class="calendar-empty" role="status">No matching events.</p>'}`;
  if (!dates.length) return;

  const scroller = root.querySelector(".agenda-scroll");
  bindMouseScroll(scroller);
  const period = root.querySelector(".agenda-period");
  const results = root.querySelector(".agenda-results");
  const dateStep = () => dates.length > 1
    ? scroller.children[1].getBoundingClientRect().left - scroller.children[0].getBoundingClientRect().left
    : 0;
  let previousFirst;
  let previousEnd;
  function updateVisibleDates(position) {
    // Count edge dates only when roughly a quarter of the cell is visible.
    const edgeAllowance = 0.25;
    const firstIndex = Math.floor(position + edgeAllowance);
    const endIndex = Math.min(dates.length, Math.ceil(position + 7 - edgeAllowance));
    scrollDate = dates[firstIndex];
    scrollFraction = position - firstIndex;
    if (firstIndex === previousFirst && endIndex === previousEnd) return;
    previousFirst = firstIndex;
    previousEnd = endIndex;
    const start = dates[firstIndex];
    const end = dates[endIndex - 1];
    const firstLabel = start.slice(0, 4) === end.slice(0, 4)
      ? formatMonthDay(start) : formatMonthDayYear(start);
    period.textContent = `${firstLabel} – ${formatMonthDayYear(end)}`;
    const agenda = dates.slice(firstIndex, endIndex).map(date => {
      const rows = byDay.get(date).map(event => eventRowHtml(event, {separateLink: true})).join("");
      return `<section class="agenda-day${date === expandedDate ? " is-expanded" : ""}"><h3>${formatDayHeading(date)}</h3><div class="cal-list">${rows}</div></section>`;
    }).join("");
    results.innerHTML = agenda || '<p class="calendar-empty" role="status">No matching events in these dates.</p>';
  }
  const target = scrollDate ?? dates[0];
  const targetIndex = dates.findIndex(date => date >= target);
  const lastPosition = Math.max(0, dates.length - 7);
  const offset = dates[targetIndex] === scrollDate ? scrollFraction : 0;
  const initialPosition = targetIndex < 0 ? lastPosition : Math.max(0, Math.min(lastPosition, targetIndex + offset));
  updateVisibleDates(initialPosition);
  function restorePosition() {
    scroller.scrollLeft = initialPosition * dateStep();
  }
  if (dateStep()) restorePosition();
  else requestAnimationFrame(restorePosition);
  scroller.addEventListener("scroll", () => {
    const step = dateStep();
    if (step) updateVisibleDates(Math.max(0, scroller.scrollLeft) / step);
  }, {passive: true});
}

export function renderCalendarView() {
  if (mobile.matches) renderAgenda();
  else desktop.renderCalendarView();
}

root.addEventListener("click", event => {
  if (!mobile.matches) return;
  const date = event.target.closest("[data-agenda-date]")?.dataset.agendaDate;
  if (!date) return;
  expandedDate = expandedDate === date ? undefined : date;
  renderAgenda();
  root.querySelector(".agenda-day.is-expanded")?.classList.add("is-opening");
  const selected = root.querySelector(`[data-agenda-date="${date}"]`);
  selected?.classList.add("is-opening");
  selected?.focus({preventScroll: true});
});

mobile.addEventListener("change", () => {
  if (state.trackdays) renderCalendarView();
  map.invalidateSize();
});
