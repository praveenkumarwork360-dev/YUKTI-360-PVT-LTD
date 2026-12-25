import { useCallback, useEffect, useRef, useState } from 'react';

/* SpeechRecognition types are incomplete in many TS libs — these minimal
   interfaces cover only what this file uses. */
interface SRResult { readonly transcript: string }
interface SRResultList { readonly length: number; readonly isFinal: boolean; [index: number]: SRResult }
interface SREvent { readonly resultIndex: number; readonly results: { readonly length: number; [index: number]: SRResultList } }
interface SRErrorEvent { readonly error: string }
interface SRInstance {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: SRErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void; abort(): void;
}

/** Browser SpeechRecognition constructor (Chrome / Edge / Safari). */
const SRCtor: (new () => SRInstance) | null =
  typeof window !== 'undefined'
    ? ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null)
    : null;

export interface VoiceSessionApi {
  supported: boolean;
  active: boolean;
  listening: boolean;
  interim: string;
  start: () => void;
  stop: () => void;
  relisten: () => void;
}

/**
 * Persistent voice-input session via browser SpeechRecognition.
 * Each pass captures one utterance; call relisten() after the bot finishes.
 * Swappable for faster-whisper later — only this file touches the recognition API.
 */
export function useVoiceSession(onFinal: (text: string) => void): VoiceSessionApi {
  const [active, setActive] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const recRef = useRef<SRInstance | null>(null);
  const activeRef = useRef(false);
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  const kill = useCallback(() => {
    const r = recRef.current;
    if (r) {
      try { r.abort(); } catch { /* already dead */ }
      recRef.current = null;
    }
    setListening(false);
    setInterim('');
  }, []);

  const beginPass = useCallback(() => {
    if (!SRCtor || !activeRef.current) return;
    kill();

    const rec = new SRCtor();
    rec.lang = 'en-IN';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onresult = (e: SREvent) => {
      let partial = '';
      let done = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) done += t;
        else partial += t;
      }
      if (partial) setInterim(partial);
      if (done.trim()) {
        setInterim('');
        setListening(false);
        onFinalRef.current(done.trim());
      }
    };

    rec.onerror = (e: SRErrorEvent) => {
      if (e.error === 'aborted') return;
      if (e.error === 'no-speech' && activeRef.current) {
        setTimeout(() => { if (activeRef.current) beginPass(); }, 400);
        return;
      }
      console.warn('[voice]', e.error);
      setListening(false);
      setInterim('');
    };

    rec.onend = () => {
      setListening(false);
      setInterim('');
    };

    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }, [kill]);

  const start = useCallback(() => {
    if (!SRCtor) return;
    activeRef.current = true;
    setActive(true);
    beginPass();
  }, [beginPass]);

  const stop = useCallback(() => {
    activeRef.current = false;
    setActive(false);
    kill();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }, [kill]);

  const relisten = useCallback(() => {
    if (activeRef.current) beginPass();
  }, [beginPass]);

  useEffect(() => () => { activeRef.current = false; kill(); }, [kill]);

  return { supported: !!SRCtor, active, listening, interim, start, stop, relisten };
}
