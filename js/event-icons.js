import {eventFullLabel, vehicleFullLabel} from "./config.js";

const wheels = '<circle cx="5" cy="16" r="3.5"/><circle cx="19" cy="16" r="3.5"/>';
export const extraVehicles = {I: "Minibike", K: "Kart"};
const vehicles = {
  C: '<path d="M3 17v-5l2-2 2-5h10l2 5 2 2v5H3Zm2-7h14M6 13.5h2m8 0h2M5 17v2m14-2v2"/>',
  M: wheels + '<path d="m5 16 5-5h6l-4 5H5Zm14 0L15 6h-3M3 8l7 3 2-3h4l3 2"/>',
  S: wheels + '<path d="m19 16-4-12h-3m4 5 6-1M2 6l8 3 6-2-5 7H8l-3 2"/>',
  I: '<circle cx="6" cy="17" r="2.5"/><circle cx="18" cy="17" r="2.5"/><path d="M4 10h7m-5 7 3-7 3 6 4-6m2 7L15 6h-3"/>',
  K: '<circle cx="5" cy="16" r="3"/><circle cx="19" cy="16" r="3"/><path d="M8 16h8M5 7l3 6h5l4-5m-2-1 4 3M2 10h3"/>',
};

const events = {
  T: '<path stroke-width="2.5" d="M6 20a4 4 0 0 1-3.5-6L8 5a3 3 0 0 1 5 0l2 3c1.5 2 7-1 7 3a3 3 0 0 1-3 3h-5c-4 0-3 6-8 6Z"/>',
  S: '<path d="M12 7Q8 4 2 5v13q6-1 10 2 4-3 10-2V5q-6-1-10 2v13"/>',
  R: '<path d="M4 21V3h16v12H4"/><path fill="currentColor" stroke="none" d="M4 3h4v4H4zm8 0h4v4h-4zM8 7h4v4H8zm8 0h4v4h-4zM4 11h4v4H4zm8 0h4v4h-4z"/>',
};

function icon(shape, label) {
  return shape ? `<svg viewBox="0 0 24 24" role="img" aria-label="${label}"><title>${label}</title>${shape}</svg>` : "";
}

export function eventIconsHtml({vehicleType, eventType}) {
  const vehicle = [...new Set(vehicleType)].map(code =>
    icon(vehicles[code], extraVehicles[code] || vehicleFullLabel(code)));
  const event = [...new Set(eventType)].map(code => icon(events[code], eventFullLabel(code)));
  const icons = vehicle.concat(event).join("");
  return icons ? `<span class="event-icons">${icons}</span>` : "";
}
