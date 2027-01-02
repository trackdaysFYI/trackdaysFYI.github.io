import {selectableDateBounds} from "./calendar.js";
import {
  addDays, dayOfMonth, dayOfWeek, endOfMonth, formatDayHeading, nextMonthKey,
  formatMonthDay, formatMonthDayYear, formatMonthYear, monthKeyOf, startOfMonth, WEEKDAYS_SHORT,
} from "./dates.js";
import {state} from "./filters.js";

const trigger = document.getElementById("dateRangeToggle");
const dialog = document.getElementById("dateRangeDialog");
const months = dialog.querySelector("[data-date-months]");
const status = dialog.querySelector("[data-date-status]");
const clear = document.getElementById("dateRangeClear");
let anchor;

export function renderDateRangeFilter() {
  const {dateFilterStart: start, dateFilterEnd: end} = state;
  clear.hidden = !start && !end;
  if (!start) trigger.textContent = "Any date";
  else if (!end) trigger.textContent = `From ${formatMonthDayYear(start)}`;
  else if (start === end) trigger.textContent = formatMonthDayYear(start);
  else trigger.textContent = `${start.slice(0, 4) === end.slice(0, 4) ? formatMonthDay(start) : formatMonthDayYear(start)} – ${formatMonthDayYear(end)}`;
}

function monthHtml(month, {min, max}) {
  const {dateFilterStart: start, dateFilterEnd: end} = state;
  const cells = WEEKDAYS_SHORT.map(day => `<span class="date-picker-weekday">${day}</span>`);
  const last = endOfMonth(month);
  for (let date = month; date <= last; date = addDays(date, 1)) {
    const selected = Boolean(start && date >= start && date <= (end ?? start));
    const column = dayOfWeek(date) + 1;
    cells.push(`<button type="button" class="date-picker-day" style="grid-column:${column}"
      data-picker-date="${date}" aria-label="${formatDayHeading(date)}" aria-pressed="${selected}"
      ${date < min || date > max ? "disabled" : ""}>${dayOfMonth(date)}</button>`);
  }
  return `<section data-picker-month="${month}"><h3>${formatMonthYear(monthKeyOf(month))}</h3>
    <div class="date-picker-grid">${cells.join("")}</div></section>`;
}

export function wireDateRangePicker(applyRange) {
  function previewRange(endpoint) {
    const [start, end] = endpoint ? [anchor, endpoint].sort() : [];
    for (const day of months.querySelectorAll(".date-picker-day:not(:disabled)")) {
      const date = day.dataset.pickerDate;
      day.classList.toggle("is-previewed", date >= start && date <= end);
    }
  }

  months.addEventListener("pointerover", event => {
    if (!anchor || event.pointerType === "touch") return;
    const day = event.target.closest(".date-picker-day:not(:disabled)");
    previewRange(day?.dataset.pickerDate);
  });
  months.addEventListener("pointerleave", () => {
    if (anchor) previewRange();
  });

  clear.addEventListener("click", () => {
    applyRange(null, null);
    trigger.focus({preventScroll: true});
  });
  trigger.addEventListener("click", () => {
    anchor = null;
    const bounds = selectableDateBounds({includeFilter: false});
    const first = startOfMonth(bounds.min);
    const sections = [];
    for (let month = first; month <= bounds.max; month = startOfMonth(nextMonthKey(monthKeyOf(month)))) {
      sections.push(monthHtml(month, bounds));
    }
    months.innerHTML = sections.join("");
    status.textContent = "Choose the start date.";
    dialog.showModal();
    const selectedMonth = startOfMonth(state.dateFilterStart ?? bounds.min);
    const section = months.querySelector(`[data-picker-month="${selectedMonth}"]`);
    months.scrollTop = section ? section.getBoundingClientRect().top - months.getBoundingClientRect().top + months.scrollTop : 0;
  });

  function outside(event) {
    if (event.target !== dialog) return false;
    const {left, right, top, bottom} = dialog.getBoundingClientRect();
    return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
  }
  let startedOutside = false;
  dialog.addEventListener("pointerdown", event => { startedOutside = outside(event); });
  dialog.addEventListener("click", event => {
    if (startedOutside && outside(event)) {
      dialog.close();
      return;
    }
    const button = event.target.closest(".date-picker-day:not(:disabled)");
    if (!button) return;
    const date = button.dataset.pickerDate;
    if (!anchor) {
      anchor = date;
      status.textContent = `Start ${formatMonthDay(date)}. Choose the end date.`;
      for (const day of months.querySelectorAll('[aria-pressed="true"]')) day.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
    } else {
      applyRange(...[anchor, date].sort());
      dialog.close();
    }
  });
}
