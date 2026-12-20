/**
 * Privacy-first local funnel analytics logger for the Desk Telemetry Portal.
 * Tracks session progression without sending data to any external server.
 */

const events = [];
const subscribers = new Set();

export function trackEvent(name, metadata = {}) {
  const entry = {
    id: events.length + 1,
    name,
    timestamp: new Date().toISOString(),
    timeLabel: new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    metadata
  };
  events.push(entry);
  if (events.length > 60) events.shift();
  for (const fn of subscribers) {
    try {
      fn(entry, events);
    } catch {
      // Ignore subscriber errors so telemetry never breaks rendering.
    }
  }
  return entry;
}

export function getEvents() {
  return [...events];
}

export function onAnalyticsEvent(callback) {
  subscribers.add(callback);
  return () => subscribers.delete(callback);
}
