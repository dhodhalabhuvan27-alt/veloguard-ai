import { useCallback, useEffect, useRef, useState } from 'react';
import type { RiskLevel } from '../types/veloguard';

interface VoiceAlertState {
  muted: boolean;
  setMuted: (muted: boolean) => void;
  toggleMute: () => void;
  isSpeaking: boolean;
  supported: boolean;
  lastSpoken: string;
  triggerAlert: (text: string, level: RiskLevel, key: string, force?: boolean) => void;
  cancelSpeech: () => void;
}

function playWarningChime(level: RiskLevel): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones =
      level === 'CRITICAL'
        ? [880, 1174, 880]
        : level === 'HIGH'
          ? [660, 880]
          : [523];

    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = level === 'CRITICAL' ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      const start = now + idx * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(level === 'CRITICAL' ? 0.1 : 0.06, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.12);
    });

    setTimeout(() => {
      void ctx.close();
    }, 650);
  } catch {
    // AudioContext blocked until user gesture; fail silently
  }
}

export function useVoiceAlerts(): VoiceAlertState {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [muted, setMuted] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [lastSpoken, setLastSpoken] = useState('');
  const lastTriggerRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const fallbackTimerRef = useRef<number | null>(null);

  const cancelSpeech = useCallback(() => {
    if (fallbackTimerRef.current) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (supported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore browser quirks
      }
    }
    setIsSpeaking(false);
  }, [supported]);

  useEffect(() => {
    if (muted) {
      cancelSpeech();
    }
  }, [muted, cancelSpeech]);

  useEffect(() => {
    return () => cancelSpeech();
  }, [cancelSpeech]);

  const triggerAlert = useCallback(
    (text: string, level: RiskLevel, key: string, force = false) => {
      const now = Date.now();
      const cooldownMs = level === 'CRITICAL' ? 9500 : 12000;

      if (!force) {
        if (lastTriggerRef.current.key === key && now - lastTriggerRef.current.at < cooldownMs) {
          return;
        }
        if (now - lastTriggerRef.current.at < 4500 && level !== 'CRITICAL') {
          return;
        }
      }

      lastTriggerRef.current = { key, at: now };
      setLastSpoken(text);

      if (muted) return;

      if (level === 'HIGH' || level === 'CRITICAL') {
        playWarningChime(level);
      }

      if (!supported) {
        // Visual speaking indicator even in headless browsers without TTS voices
        setIsSpeaking(true);
        fallbackTimerRef.current = window.setTimeout(() => setIsSpeaking(false), 3200);
        return;
      }

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = level === 'CRITICAL' ? 1.08 : 1.0;
        utterance.pitch = level === 'CRITICAL' ? 1.04 : 0.98;
        utterance.volume = 0.95;

        const voices = window.speechSynthesis.getVoices();
        const preferred = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
        if (preferred) {
          utterance.voice = preferred;
        }

        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => {
          setIsSpeaking(false);
          if (fallbackTimerRef.current) {
            window.clearTimeout(fallbackTimerRef.current);
            fallbackTimerRef.current = null;
          }
        };
        utterance.onerror = () => setIsSpeaking(false);

        setIsSpeaking(true);
        // Ensure badge resets cleanly if browser TTS hangs silently
        fallbackTimerRef.current = window.setTimeout(() => setIsSpeaking(false), 6000);
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
      }
    },
    [muted, supported]
  );

  const toggleMute = useCallback(() => {
    setMuted((prev) => !prev);
  }, []);

  return {
    muted,
    setMuted,
    toggleMute,
    isSpeaking,
    supported,
    lastSpoken,
    triggerAlert,
    cancelSpeech,
  };
}
