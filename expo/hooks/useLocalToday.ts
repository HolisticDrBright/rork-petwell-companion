import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { addCalendarDays, localDateIso, startOfLocalDay } from "@/lib/localDate";

/** How often an open app looks to see whether the day has changed. */
const CHECK_MS = 30_000;

/**
 * Today's date on this phone, kept current.
 *
 * The date changes at midnight where the phone is, and an app left open across
 * midnight, or reopened the next morning, has to notice. Three things cover it:
 * a timer set for midnight itself, so a log made a few seconds into the new day
 * is filed under it; a slower check, in case the phone's clock or time zone is
 * changed; and a check on coming back to the app, because a phone stops an
 * app's timers while it is in the background.
 */
export function useLocalToday(): string {
  const [today, setToday] = useState(() => localDateIso());

  useEffect(() => {
    // Setting the same date again changes nothing and redraws nothing.
    const check = () => setToday(localDateIso());
    const timer = setInterval(check, CHECK_MS);
    // In a browser with no page to watch there is nothing to subscribe to, and nothing comes back.
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") check();
    }) as { remove: () => void } | undefined;
    return () => {
      clearInterval(timer);
      subscription?.remove();
    };
  }, []);

  useEffect(() => {
    const midnight = startOfLocalDay(addCalendarDays(today, 1) ?? today);
    if (!midnight) return;
    const timer = setTimeout(() => setToday(localDateIso()), Math.max(0, midnight.getTime() - Date.now()) + 25);
    return () => clearTimeout(timer);
  }, [today]);

  return today;
}
