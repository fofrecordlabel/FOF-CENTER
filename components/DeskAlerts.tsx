"use client";

import { useEffect } from "react";
import type { DeskAlert } from "@/lib/alerts";

export function DeskAlerts({ alerts, day }: { alerts: DeskAlert[]; day: string }) {
  useEffect(() => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    void pushAlerts(alerts, day);
  }, [alerts, day]);

  return null;
}

async function pushAlerts(alerts: DeskAlert[], day: string) {
  if (!("serviceWorker" in navigator) || alerts.length === 0) return;
  await navigator.serviceWorker.register("/alerts.js");
  const registration = await navigator.serviceWorker.ready;
  const now = Date.now();
  for (const alert of alerts) {
    const key = `fof-alert:${day}:${alert.id}`;
    if (localStorage.getItem(key)) continue;
    if (alert.at != null && alert.at > now + 15000) {
      const host = globalThis as { TimestampTrigger?: new (when: number) => unknown; fofPostTimers?: Set<string> };
      const armed = `fof-armed:${day}:${alert.id}`;
      if (host.TimestampTrigger && !localStorage.getItem(armed)) {
        try {
          await registration.showNotification(alert.title, {
            body: alert.detail,
            icon: "/apple-touch-icon.png",
            tag: key,
            data: { href: alert.href },
            showTrigger: new host.TimestampTrigger(alert.at),
          } as NotificationOptions);
          localStorage.setItem(armed, "1");
          continue;
        } catch {
          localStorage.removeItem(armed);
        }
      } else if (localStorage.getItem(armed)) {
        continue;
      }
      const timers = host.fofPostTimers ?? new Set<string>();
      host.fofPostTimers = timers;
      if (timers.has(key)) continue;
      timers.add(key);
      window.setTimeout(() => {
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, "1");
        void registration.showNotification(alert.title, {
          body: alert.detail,
          icon: "/apple-touch-icon.png",
          tag: key,
          data: { href: alert.href },
        });
      }, alert.at - Date.now());
      continue;
    }
    if (alert.at != null && now - alert.at > 30 * 60 * 1000) continue;
    localStorage.setItem(key, "1");
    try {
      await registration.showNotification(alert.title, {
        body: alert.detail,
        icon: "/apple-touch-icon.png",
        tag: key,
        data: { href: alert.href },
      });
    } catch {
      registration.active?.postMessage({ type: "alert", title: alert.title, detail: alert.detail, href: alert.href });
    }
  }
}
