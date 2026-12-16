import { useCallback, useEffect, useRef, useState } from 'react';
import { HEARTBEAT_INTERVAL_MS, IDLE_TIMEOUT_MS } from '../config';
import { sendTrackingHeartbeat } from '../services/sheetsApi';
import type { TrackingPayload } from '../types';

interface UseSessionTrackerArgs {
  apiUrl: string;
  sessionId: string | null;
  sessionName: string;
  userName: string;
}

export function useSessionTracker({
  apiUrl,
  sessionId,
  sessionName,
  userName,
}: UseSessionTrackerArgs) {
  const [status, setStatus] = useState<'active' | 'idle'>('active');
  const [activeSeconds, setActiveSeconds] = useState(0);
  const [idleSeconds, setIdleSeconds] = useState(0);

  const trackingIdRef = useRef<string>('');
  const startedAtRef = useRef<string>('');
  const lastActivityRef = useRef<number>(Date.now());
  const statusRef = useRef<'active' | 'idle'>('active');
  const activeSecRef = useRef(0);
  const idleSecRef = useRef(0);

  const buildPayload = useCallback(
    (finalStatus: 'active' | 'idle' | 'ended'): TrackingPayload => {
      const nowIso = new Date().toISOString();
      return {
        trackingId: trackingIdRef.current,
        sessionId: sessionId || '',
        sessionName,
        userName: userName || 'Anonymous',
        startedAt: startedAtRef.current,
        lastHeartbeatAt: nowIso,
        endedAt: finalStatus === 'ended' ? nowIso : '',
        activeSeconds: activeSecRef.current,
        idleSeconds: idleSecRef.current,
        status: finalStatus,
        deviceInfo:
          typeof navigator !== 'undefined'
            ? `${navigator.platform || 'Web'} · ${window.innerWidth}x${window.innerHeight}`
            : 'Web',
      };
    },
    [sessionId, sessionName, userName]
  );

  const notifyActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
    if (statusRef.current === 'idle') {
      statusRef.current = 'active';
      setStatus('active');
      if (trackingIdRef.current) {
        void sendTrackingHeartbeat(apiUrl, buildPayload('active'));
      }
    }
  }, [apiUrl, buildPayload]);

  useEffect(() => {
    if (!sessionId) {
      trackingIdRef.current = '';
      return;
    }

    trackingIdRef.current = `trk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    startedAtRef.current = new Date().toISOString();
    lastActivityRef.current = Date.now();
    statusRef.current = 'active';
    activeSecRef.current = 0;
    idleSecRef.current = 0;
    setStatus('active');
    setActiveSeconds(0);
    setIdleSeconds(0);

    // Initial heartbeat on session entry
    void sendTrackingHeartbeat(apiUrl, buildPayload('active'));

    let lastPointerTick = 0;
    const handlePassiveActivity = () => {
      const now = Date.now();
      if (now - lastPointerTick < 800) return;
      lastPointerTick = now;
      notifyActivity();
    };

    const events: (keyof WindowEventMap)[] = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
      'pointerdown',
    ];
    for (const ev of events) {
      window.addEventListener(ev, handlePassiveActivity, { passive: true });
    }

    const secTimer = window.setInterval(() => {
      const elapsedIdle = Date.now() - lastActivityRef.current;
      if (elapsedIdle >= IDLE_TIMEOUT_MS) {
        if (statusRef.current !== 'idle') {
          statusRef.current = 'idle';
          setStatus('idle');
          void sendTrackingHeartbeat(apiUrl, buildPayload('idle'));
        }
        idleSecRef.current += 1;
        setIdleSeconds(idleSecRef.current);
      } else {
        if (statusRef.current !== 'active') {
          statusRef.current = 'active';
          setStatus('active');
        }
        activeSecRef.current += 1;
        setActiveSeconds(activeSecRef.current);
      }
    }, 1000);

    const syncTimer = window.setInterval(() => {
      if (trackingIdRef.current) {
        void sendTrackingHeartbeat(apiUrl, buildPayload(statusRef.current));
      }
    }, HEARTBEAT_INTERVAL_MS);

    const handleBeforeUnload = () => {
      if (trackingIdRef.current) {
        void sendTrackingHeartbeat(apiUrl, buildPayload('ended'), true);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && trackingIdRef.current) {
        void sendTrackingHeartbeat(apiUrl, buildPayload(statusRef.current), true);
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(secTimer);
      window.clearInterval(syncTimer);
      for (const ev of events) {
        window.removeEventListener(ev, handlePassiveActivity);
      }
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (trackingIdRef.current) {
        void sendTrackingHeartbeat(apiUrl, buildPayload('ended'), true);
      }
    };
  }, [sessionId, apiUrl, buildPayload, notifyActivity]);

  return {
    status,
    activeSeconds,
    idleSeconds,
    notifyActivity,
  };
}

export function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
