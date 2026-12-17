export interface EventProfile {
  id: string;
  label: string;
}

export const DEFAULT_EVENTS: EventProfile[] = [
  { id: "default", label: "1. Event" },
  { id: "wedding", label: "2. Wedding" },
  { id: "ruangguru", label: "3. Ruangguru" },
];

/**
 * Returns the active event ID from URL query `?event=<id>`.
 * Defaults to "default" so existing Event 1 data & URLs work unchanged.
 */
export function getActiveEventId(): string {
  if (typeof window === "undefined") return "default";
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("event")?.trim().toLowerCase();
  if (!raw || raw === "default" || raw === "event-1") return "default";
  return raw.replace(/[^a-z0-9_-]/g, "") || "default";
}

/**
 * Builds the full shareable URL for a given event ID.
 */
export function getEventUrl(eventId: string): string {
  if (typeof window === "undefined") return "";
  const url = new URL(window.location.href);
  if (!eventId || eventId === "default") {
    url.searchParams.delete("event");
  } else {
    url.searchParams.set("event", eventId);
  }
  return url.toString();
}

/**
 * Opens another event link in a new browser tab so the current event stays untouched.
 */
export function switchToEvent(eventId: string): void {
  if (typeof window === "undefined") return;
  const targetUrl = getEventUrl(eventId);
  window.open(targetUrl, "_blank", "noopener,noreferrer");
}

/**
 * Namespaces localStorage / IndexedDB keys per event so 2+ events
 * never overwrite each other's frames or settings.
 */
export function getEventStorageKey(baseKey: string, eventId?: string): string {
  const activeId = eventId || getActiveEventId();
  if (activeId === "default") return baseKey;
  return `${baseKey}__${activeId}`;
}
