/**
 * Speech-to-Text Service with VAD
 * Ported from Synthetix Engine - uses AudioWorklet VAD + Groq Whisper proxy
 * 
 * Flow:
 * 1. Create AudioWorkletNode with VAD processor
 * 2. Connect local microphone track to worklet
 * 3. VAD emits 8-12s speech chunks
 * 4. Send chunks to /api/stt/transcribe (server proxy to Groq)
 * 5. Broadcast transcripts via LiveKit DataChannel
 */

import { apiPost } from './api.js';
import { mediaService } from './media.service.js';
import { useUiStore } from '../store/uiStore.js';

let audioContext = null;
let vadNode = null;
let mediaStreamSource = null;
let workletLoaded = false;
let isActive = false;
let currentRoom = null;
let onTranscriptCallback = null;
let retryQueue = [];
let isProcessing = false;

// Groq free tier limits: 20 RPM, 2000 req/day, min 10s billable
const RATE_LIMIT_DELAY = 3000; // 3s between requests = 20 RPM

/**
 * Initialize the STT pipeline
 * @param {Object} opts
 * @param {Function} opts.onTranscript - Callback when transcript received
 */
export async function initSTT({ onTranscript }) {
  if (isActive) return;
  
  onTranscriptCallback = onTranscript;
  currentRoom = mediaService.getRoom();
  
  if (!currentRoom) {
    throw new Error('No active LiveKit room');
  }

  try {
    // Load AudioWorklet
    if (!workletLoaded) {
      audioContext = new AudioContext({ sampleRate: 48000 });
      await audioContext.audioWorklet.addModule('/worklets/vad-processor.js');
      workletLoaded = true;
    }

    // Create VAD node
    vadNode = new AudioWorkletNode(audioContext, 'vad-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    });

    // Get local microphone track
    const micPub = currentRoom.localParticipant.getTrackPublication('microphone');
    if (!micPub || !micPub.track) {
      throw new Error('No microphone track published');
    }

    // Create media stream from track
    const stream = new MediaStream([micPub.track.mediaStreamTrack]);
    mediaStreamSource = audioContext.createMediaStreamSource(stream);
    
    // Connect: mic -> VAD -> destination (silent)
    mediaStreamSource.connect(vadNode);
    vadNode.connect(audioContext.destination);

    // Handle VAD messages
    vadNode.port.onmessage = handleVADMessage;

    isActive = true;
    console.log('[STT] Pipeline initialized');

  } catch (e) {
    console.error('[STT] Init failed:', e);
    throw e;
  }
}

/**
 * Handle messages from VAD worklet
 */
function handleVADMessage(event) {
  const { type, audioData, durationMs, timestamp, rms } = event.data;

  if (type === 'level') {
    // Update UI level meter if needed
    return;
  }

  if (type === 'chunk') {
    // Queue chunk for transcription
    queueChunk(audioData, durationMs, timestamp);
  }
}

/**
 * Queue a chunk for transcription with rate limiting
 */
function queueChunk(audioData, durationMs, timestamp) {
  retryQueue.push({ audioData, durationMs, timestamp, retries: 0 });
  processQueue();
}

/**
 * Process the transcription queue with rate limiting
 */
async function processQueue() {
  if (isProcessing || retryQueue.length === 0) return;
  
  isProcessing = true;
  
  while (retryQueue.length > 0) {
    const chunk = retryQueue[0];
    
    try {
      await transcribeChunk(chunk);
      retryQueue.shift(); // Success, remove from queue
    } catch (e) {
      chunk.retries++;
      if (chunk.retries >= 3) {
        console.error('[STT] Chunk failed after 3 retries:', e);
        retryQueue.shift();
      } else {
        // Exponential backoff
        await new Promise(r => setTimeout(r, RATE_LIMIT_DELAY * chunk.retries));
      }
    }
    
    // Rate limit: wait between requests
    if (retryQueue.length > 0) {
      await new Promise(r => setTimeout(r, RATE_LIMIT_DELAY));
    }
  }
  
  isProcessing = false;
}

/**
 * Transcribe a single audio chunk via server proxy
 */
async function transcribeChunk({ audioData, durationMs, timestamp }) {
  // Convert ArrayBuffer to Blob
  const blob = new Blob([audioData], { type: 'audio/wav' });
  
  // Create form data
  const formData = new FormData();
  formData.append('file', blob, `chunk-${timestamp}.wav`);
  formData.append('model', 'whisper-large-v3-turbo');
  formData.append('response_format', 'verbose_json');
  formData.append('timestamp_granularities[]', 'segment');
  
  // Call server proxy (never expose Groq key to client)
  const response = await fetch('/api/stt/transcribe', {
    method: 'POST',
    body: formData,
    credentials: 'include',
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: 'Transcription failed' }));
    throw new Error(error.message || `HTTP ${response.status}`);
  }

  const result = await response.json();
  
  // Parse segments from verbose_json
  const segments = result.segments || [];
  const fullText = result.text || '';
  
  if (fullText.trim()) {
    // Emit transcript with speaker attribution (local user)
    const transcript = {
      id: crypto.randomUUID(),
      text: fullText.trim(),
      timestamp,
      durationMs,
      speaker: 'local', // Will be mapped to actual identity by receiver
      segments: segments.map(s => ({
        start: s.start,
        end: s.end,
        text: s.text,
      })),
    };
    
    // Broadcast via LiveKit DataChannel
    broadcastTranscript(transcript);
    
    // Call local callback
    if (onTranscriptCallback) {
      onTranscriptCallback(transcript);
    }
  }
}

/**
 * Broadcast transcript to all participants via LiveKit DataChannel
 */
function broadcastTranscript(transcript) {
  if (!currentRoom?.localParticipant) return;
  
  try {
    const payload = JSON.stringify({
      type: 'transcript',
      ...transcript,
      speakerId: currentRoom.localParticipant.identity,
      speakerName: currentRoom.localParticipant.name,
    });
    
    currentRoom.localParticipant.publishData(new TextEncoder().encode(payload), {
      reliable: true,
      topic: 'transcripts',
    });
  } catch (e) {
    console.warn('[STT] Failed to broadcast transcript:', e);
  }
}

/**
 * Handle incoming transcript from remote participants
 */
export function onRemoteTranscript(callback) {
  if (!currentRoom) return () => {};
  
  const handler = (payload, participant) => {
    try {
      const data = JSON.parse(new TextDecoder().decode(payload));
      if (data.type === 'transcript') {
        callback({
          ...data,
          speakerId: participant.identity,
          speakerName: participant.name,
        });
      }
    } catch (e) {
      // Ignore non-transcript data
    }
  };
  
  currentRoom.on('dataReceived', handler);
  return () => currentRoom.off('dataReceived', handler);
}

/**
 * Stop the STT pipeline
 */
export function stopSTT() {
  if (!isActive) return;
  
  isActive = false;
  
  if (vadNode) {
    vadNode.port.onmessage = null;
    vadNode.disconnect();
    vadNode = null;
  }
  
  if (mediaStreamSource) {
    mediaStreamSource.disconnect();
    mediaStreamSource = null;
  }
  
  if (audioContext && audioContext.state !== 'closed') {
    audioContext.close().catch(() => {});
    audioContext = null;
  }
  
  retryQueue = [];
  isProcessing = false;
  onTranscriptCallback = null;
  currentRoom = null;
  
  console.log('[STT] Pipeline stopped');
}

/**
 * Check if STT is active
 */
export function isSTTActive() {
  return isActive;
}

export const sttService = {
  initSTT,
  stopSTT,
  isSTTActive,
  onRemoteTranscript,
};

export default sttService;