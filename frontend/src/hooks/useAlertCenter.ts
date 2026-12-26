import { useCallback, useRef, useState } from 'react';
import type { RiskLevel } from '../types/veloguard';

export interface ActiveAlertItem {
  id: string;
  timestamp: string;
  hazardLabel: string;
  riskLevel: RiskLevel;
  riskScore: number;
  currentSpeedKmh: number;
  safeSpeedKmh: number;
  message: string;
  source: 'gps' | 'demo' | 'manual';
}

export type NotificationStatus = 'unsupported' | 'default' | 'granted' | 'denied';

export interface AlertCenterState {
  alerts: ActiveAlertItem[];
  notificationStatus: NotificationStatus;
  requestNotifications: () => Promise<void>;
  pushAlert: (item: Omit<ActiveAlertItem, 'id' | 'timestamp'>, dedupeKey?: string) => void;
  clearAlerts: () => void;
}

function getInitialPermission(): NotificationStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission as NotificationStatus;
}

export function useAlertCenter(): AlertCenterState {
  const [alerts, setAlerts] = useState<ActiveAlertItem[]>([]);
  const [notificationStatus, setNotificationStatus] = useState<NotificationStatus>(
    getInitialPermission
  );
  const lastAlertAtRef = useRef<Map<string, number>>(new Map());

  const requestNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setNotificationStatus(result as NotificationStatus);
    } catch {
      setNotificationStatus('denied');
    }
  }, []);

  const pushAlert = useCallback(
    (item: Omit<ActiveAlertItem, 'id' | 'timestamp'>, dedupeKey?: string) => {
      if (item.riskLevel === 'SAFE') return;

      const key = dedupeKey || `${item.source}-${item.hazardLabel}-${item.riskLevel}`;
      const now = Date.now();
      const cooldown = item.riskLevel === 'CRITICAL' ? 8000 : 12000;
      const last = lastAlertAtRef.current.get(key) || 0;
      if (now - last < cooldown) return;
      lastAlertAtRef.current.set(key, now);

      const entry: ActiveAlertItem = {
        ...item,
        id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date(now).toISOString(),
      };

      setAlerts((prev) => [entry, ...prev].slice(0, 10));

      // Optional native browser popup notification when granted
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        (item.riskLevel === 'HIGH' || item.riskLevel === 'CRITICAL')
      ) {
        try {
          new Notification(
            `${item.riskLevel === 'CRITICAL' ? 'Critical speed alert' : 'High-risk speed alert'}: ${item.hazardLabel}`,
            {
              body: `${Math.round(item.currentSpeedKmh)} km/h vs ${item.safeSpeedKmh} km/h safe. ${item.message}`,
              tag: key,
            }
          );
        } catch {
          // ignore notification quota/platform quirks
        }
      }
    },
    []
  );

  const clearAlerts = useCallback(() => {
    setAlerts([]);
    lastAlertAtRef.current.clear();
  }, []);

  return {
    alerts,
    notificationStatus,
    requestNotifications,
    pushAlert,
    clearAlerts,
  };
}
