import { useCallback, useEffect, useRef, useState } from 'react';

export type VoiceStatus = 'idle' | 'recording' | 'transcribing';

const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/aac',
  'audio/ogg',
];

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  for (const mime of PREFERRED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function formatMicError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err);
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone access was blocked. Allow microphone permission in your browser settings and try again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was found on this device.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your microphone is busy in another app. Close it and try again.';
  }
  if (name === 'SecurityError' || msg.toLowerCase().includes('secure')) {
    return 'Microphone access requires a secure HTTPS connection with permission enabled.';
  }
  return msg || 'Could not access the microphone.';
}

export function useVoiceDictation(onTranscript: (text: string) => void) {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const mimeRef = useRef<string>('audio/webm');
  const timerRef = useRef<number | null>(null);
  const maxTimeoutRef = useRef<number | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  const cancelledRef = useRef(false);

  onTranscriptRef.current = onTranscript;

  const cleanupMedia = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (maxTimeoutRef.current !== null) {
      window.clearTimeout(maxTimeoutRef.current);
      maxTimeoutRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      cleanupMedia();
    };
  }, [cleanupMedia]);

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        cleanupMedia();
        setStatus('idle');
      }
    } else {
      cleanupMedia();
      setStatus('idle');
    }
  }, [cleanupMedia]);

  const startRecording = useCallback(async () => {
    setError(null);
    cancelledRef.current = false;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setError('Microphone recording is unavailable in this browser or requires HTTPS.');
      return;
    }

    if (typeof MediaRecorder === 'undefined') {
      setError('Audio recording is not supported on this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });

      streamRef.current = stream;
      chunksRef.current = [];

      const chosenMime = pickSupportedMimeType();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      mimeRef.current = recorder.mimeType || chosenMime || 'audio/webm';
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        cleanupMedia();
        setStatus('idle');
        setError('Recording failed unexpectedly. Please try again.');
      };

      recorder.onstop = async () => {
        cleanupMedia();
        if (cancelledRef.current) {
          chunksRef.current = [];
          return;
        }

        const recordedChunks = chunksRef.current;
        chunksRef.current = [];
        const blob = new Blob(recordedChunks, { type: mimeRef.current });

        if (blob.size < 256) {
          setStatus('idle');
          setError('No audio was captured. Speak clearly and try again.');
          return;
        }

        setStatus('transcribing');
        try {
          const base64 = await blobToBase64(blob);
          const response = await fetch('/api/studio/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: mimeRef.current,
            }),
          });

          const data = (await response.json()) as { text?: string; error?: string };
          if (!response.ok) {
            throw new Error(data.error || 'Voice transcription failed.');
          }

          const transcript = (data.text || '').trim();
          if (transcript) {
            onTranscriptRef.current(transcript);
          } else {
            setError('No speech detected. Try speaking closer to the microphone.');
          }
        } catch (transcribeErr) {
          setError(
            transcribeErr instanceof Error
              ? transcribeErr.message
              : 'Could not transcribe voice input.',
          );
        } finally {
          setStatus('idle');
        }
      };

      recorder.start(250);
      setElapsedSeconds(0);
      setStatus('recording');

      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((s) => s + 1);
      }, 1000);

      maxTimeoutRef.current = window.setTimeout(() => {
        stopRecording();
      }, 60_000);
    } catch (err) {
      cleanupMedia();
      setStatus('idle');
      setError(formatMicError(err));
    }
  }, [cleanupMedia, stopRecording]);

  const toggleRecording = useCallback(() => {
    if (status === 'recording') {
      stopRecording();
    } else if (status === 'idle') {
      void startRecording();
    }
  }, [status, startRecording, stopRecording]);

  const clearError = useCallback(() => setError(null), []);

  return {
    status,
    error,
    elapsedSeconds,
    toggleRecording,
    stopRecording,
    clearError,
  };
}
