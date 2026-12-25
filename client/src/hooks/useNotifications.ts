import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { formatIstDateTime } from '../lib/time';
import type { ReminderItem } from '../types';

export function useNotifications(enabled: boolean, onReminderDue?: (reminder: ReminderItem) => void) {
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    supported ? Notification.permission : 'unsupported'
  );
  const notifiedIdsRef = useRef<Set<string>>(new Set());

  const requestPermission = useCallback(async () => {
    if (!supported) return 'unsupported';
    const result = await Notification.requestPermission();
    setPermission(result);
    return result;
  }, [supported]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;

    const checkDue = async () => {
      try {
        const { dueReminders } = await api.getDueReminders();
        if (!active || dueReminders.length === 0) return;

        for (const rem of dueReminders) {
          if (notifiedIdsRef.current.has(rem.id)) continue;
          notifiedIdsRef.current.add(rem.id);

          if (supported && Notification.permission === 'granted') {
            new Notification(`RamVerse AI Reminder: ${rem.title}`, {
              body: `${rem.notes ? `${rem.notes} • ` : ''}Scheduled for ${formatIstDateTime(rem.remind_at)} IST`,
              tag: `nova-reminder-${rem.id}`,
            });
          }

          onReminderDue?.(rem);
          // Mark notified on the backend so it doesn't spam
          await api.updateReminder(rem.id, { status: 'notified' }).catch(() => {});
        }
      } catch {
        // Silent retry on next interval
      }
    };

    checkDue();
    const timer = window.setInterval(checkDue, 25_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [enabled, supported, onReminderDue]);

  return { supported, permission, requestPermission };
}
