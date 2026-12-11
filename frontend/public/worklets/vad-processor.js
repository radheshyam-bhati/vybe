// AudioWorklet VAD Processor
// Ported from Synthetix Engine - Voice Activity Detection for Groq Whisper chunking
// Detects speech segments and emits 8-12s chunks for STT

class VADProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    
    // VAD Parameters (tuned for Groq Whisper 20 RPM, min 10s billable)
    this.sampleRate = sampleRate; // 48000 from LiveKit
    this.frameSize = 960; // 20ms frames at 48kHz
    this.frameCount = 0;
    
    // Energy-based VAD thresholds
    this.noiseFloor = 0.0001;
    this.speechThreshold = 0.001;
    this.silenceThreshold = 0.0005;
    
    // State machine
    this.state = 'silence'; // 'silence' | 'speech' | 'pending_silence'
    this.speechFrames = 0;
    this.silenceFrames = 0;
    this.chunkBuffer = [];
    this.chunkStartTime = 0;
    
    // Timing constraints (Groq free tier)
    this.minChunkFrames = Math.floor(6 * 1000 / 20); // 6s minimum (300 frames)
    this.maxChunkFrames = Math.floor(12 * 1000 / 20); // 12s maximum (600 frames)
    this.minSpeechFrames = Math.floor(1 * 1000 / 20); // 1s minimum speech (50 frames)
    
    // Level meter (RMS)
    this.rms = 0;
    this.rmsAlpha = 0.3;
    
    // Port for sending chunks to main thread
    this.port.onmessage = (e) => {
      if (e.data === 'getConfig') {
        this.port.postMessage({
          sampleRate: this.sampleRate,
          frameSize: this.frameSize,
        });
      }
    };
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    
    const channelData = input[0]; // Mono audio from LiveKit
    if (!channelData || channelData.length === 0) return true;
    
    // Process in 20ms frames
    for (let i = 0; i < channelData.length; i += this.frameSize) {
      const frame = channelData.subarray(i, i + this.frameSize);
      if (frame.length < this.frameSize) break;
      
      this.processFrame(frame);
    }
    
    // Send RMS level to main thread (throttled)
    this.frameCount++;
    if (this.frameCount % 5 === 0) { // ~100ms updates
      this.port.postMessage({ type: 'level', rms: this.rms });
    }
    
    return true;
  }

  processFrame(frame) {
    // Calculate RMS energy
    let sum = 0;
    for (let i = 0; i < frame.length; i++) {
      sum += frame[i] * frame[i];
    }
    const rms = Math.sqrt(sum / frame.length);
    
    // Smooth RMS
    this.rms = this.rms * (1 - this.rmsAlpha) + rms * this.rmsAlpha;
    
    // Update noise floor (slowly track minimum)
    if (rms < this.noiseFloor * 1.5) {
      this.noiseFloor = this.noiseFloor * 0.999 + rms * 0.001;
    }
    
    // Dynamic thresholds based on noise floor
    const speechThresh = Math.max(this.speechThreshold, this.noiseFloor * 10);
    const silenceThresh = Math.max(this.silenceThreshold, this.noiseFloor * 5);
    
    const isSpeech = rms > speechThresh;
    const isSilence = rms < silenceThresh;
    
    // State machine
    switch (this.state) {
      case 'silence':
        if (isSpeech) {
          this.state = 'speech';
          this.speechFrames = 1;
          this.chunkBuffer = [frame];
          this.chunkStartTime = Date.now();
        }
        break;
        
      case 'speech':
        this.chunkBuffer.push(frame);
        this.speechFrames++;
        
        if (isSilence) {
          this.state = 'pending_silence';
          this.silenceFrames = 1;
        }
        
        // Force chunk if max duration reached
        if (this.chunkBuffer.length >= this.maxChunkFrames) {
          this.emitChunk();
        }
        break;
        
      case 'pending_silence':
        this.chunkBuffer.push(frame);
        
        if (isSpeech) {
          this.state = 'speech';
          this.silenceFrames = 0;
        } else {
          this.silenceFrames++;
          
          // End chunk after 500ms silence
          if (this.silenceFrames >= 25) { // 500ms / 20ms
            this.emitChunk();
          }
          
          // Force chunk if max duration reached
          if (this.chunkBuffer.length >= this.maxChunkFrames) {
            this.emitChunk();
          }
        }
        break;
    }
  }

  emitChunk() {
    // Only emit if we have enough speech
    if (this.speechFrames >= this.minSpeechFrames && this.chunkBuffer.length >= this.minChunkFrames) {
      // Combine frames into single Float32Array
      const totalLength = this.chunkBuffer.reduce((sum, f) => sum + f.length, 0);
      const combined = new Float32Array(totalLength);
      let offset = 0;
      for (const frame of this.chunkBuffer) {
        combined.set(frame, offset);
        offset += frame.length;
      }
      
      // Convert to 16-bit PCM WAV
      const wav = this.float32ToWav(combined);
      
      this.port.postMessage({
        type: 'chunk',
        audioData: wav,
        durationMs: this.chunkBuffer.length * 20,
        timestamp: Date.now(),
        startTime: this.chunkStartTime,
      });
    }
    
    // Reset state
    this.state = 'silence';
    this.speechFrames = 0;
    this.silenceFrames = 0;
    this.chunkBuffer = [];
    this.chunkStartTime = 0;
  }

  float32ToWav(float32Array) {
    const numChannels = 1;
    const sampleRate = this.sampleRate;
    const bitsPerSample = 16;
    const blockAlign = numChannels * bitsPerSample / 8;
    const byteRate = sampleRate * blockAlign;
    const dataSize = float32Array.length * 2;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);
    
    // RIFF header
    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(view, 8, 'WAVE');
    
    // fmt chunk
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);
    
    // data chunk
    writeString(view, 36, 'data');
    view.setUint32(40, dataSize, true);
    
    // PCM data
    let offset = 44;
    for (let i = 0; i < float32Array.length; i++) {
      const sample = Math.max(-1, Math.min(1, float32Array[i]));
      view.setInt16(offset, sample * 0x7FFF, true);
      offset += 2;
    }
    
    return buffer;
  }
}

function writeString(view, offset, string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

registerProcessor('vad-processor', VADProcessor);