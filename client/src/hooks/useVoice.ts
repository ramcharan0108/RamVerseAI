import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

export function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#*_~>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function useVoice() {
  const recognitionCtor =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : undefined;

  const sttSupported = Boolean(recognitionCtor);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>(
    () => localStorage.getItem('nova_voice_uri') || ''
  );
  const [autoSpeak, setAutoSpeak] = useState<boolean>(
    () => localStorage.getItem('nova_auto_speak') === 'true'
  );
  const [rate, setRate] = useState<number>(() => {
    const saved = Number(localStorage.getItem('nova_voice_rate'));
    return Number.isFinite(saved) && saved >= 0.7 && saved <= 1.5 ? saved : 1.02;
  });
  const [recognitionLang, setRecognitionLang] = useState<string>(
    () => localStorage.getItem('nova_stt_lang') || 'en-IN'
  );

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    if (!ttsSupported) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      if (!selectedVoiceURI && list.length > 0) {
        const preferred =
          list.find((v) => /en-IN|en-GB|en-US/i.test(v.lang) && /natural|google|samantha|daniel|rishi|zira/i.test(v.name)) ||
          list.find((v) => v.lang.startsWith('en')) ||
          list[0];
        if (preferred) setSelectedVoiceURI(preferred.voiceURI);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
  }, [ttsSupported, selectedVoiceURI]);

  useEffect(() => {
    localStorage.setItem('nova_auto_speak', String(autoSpeak));
  }, [autoSpeak]);

  useEffect(() => {
    if (selectedVoiceURI) localStorage.setItem('nova_voice_uri', selectedVoiceURI);
  }, [selectedVoiceURI]);

  useEffect(() => {
    localStorage.setItem('nova_voice_rate', String(rate));
  }, [rate]);

  useEffect(() => {
    localStorage.setItem('nova_stt_lang', recognitionLang);
  }, [recognitionLang]);

  const stopSpeaking = useCallback(() => {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  }, [ttsSupported]);

  const speak = useCallback(
    (rawText: string) => {
      if (!ttsSupported) return;
      const cleaned = stripMarkdownForSpeech(rawText);
      if (!cleaned) return;
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(cleaned);
      const voice = voices.find((v) => v.voiceURI === selectedVoiceURI);
      if (voice) utterance.voice = voice;
      utterance.rate = rate;
      utterance.pitch = 1.0;

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      window.speechSynthesis.speak(utterance);
    },
    [ttsSupported, voices, selectedVoiceURI, rate]
  );

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
    setIsListening(false);
    setInterimTranscript('');
  }, []);

  const startListening = useCallback(
    (onFinalTranscript: (text: string) => void) => {
      if (!recognitionCtor) {
        setVoiceError('Speech recognition is not supported in this browser. Try Chrome or Edge.');
        return;
      }
      setVoiceError(null);
      stopSpeaking();

      try {
        const recognition = new recognitionCtor();
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = recognitionLang;

        let finalBuffer = '';

        recognition.onresult = (event) => {
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const chunk = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              finalBuffer += `${chunk} `;
            } else {
              interim += chunk;
            }
          }
          setInterimTranscript(interim);
        };

        recognition.onerror = (event) => {
          const code = event.error || 'unknown';
          if (code === 'not-allowed') {
            setVoiceError('Microphone access was denied. Enable microphone permission in your browser.');
          } else if (code !== 'no-speech' && code !== 'aborted') {
            setVoiceError(`Voice recognition error: ${code}`);
          }
          setIsListening(false);
          setInterimTranscript('');
        };

        recognition.onend = () => {
          setIsListening(false);
          setInterimTranscript('');
          const result = finalBuffer.trim();
          if (result) {
            onFinalTranscript(result);
          }
        };

        recognitionRef.current = recognition;
        setIsListening(true);
        recognition.start();
      } catch (err) {
        setIsListening(false);
        setVoiceError(err instanceof Error ? err.message : 'Unable to start microphone.');
      }
    },
    [recognitionCtor, stopSpeaking, recognitionLang]
  );

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      if (ttsSupported) window.speechSynthesis.cancel();
    };
  }, [ttsSupported]);

  return {
    sttSupported,
    ttsSupported,
    isListening,
    isSpeaking,
    interimTranscript,
    voiceError,
    voices,
    selectedVoiceURI,
    setSelectedVoiceURI,
    autoSpeak,
    setAutoSpeak,
    rate,
    setRate,
    recognitionLang,
    setRecognitionLang,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
    clearVoiceError: () => setVoiceError(null),
  };
}
