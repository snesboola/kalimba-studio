// Copies microphone samples off the audio thread in small batches.
// Analysis runs on the main thread (it is ~70x faster than real time), so
// this processor only has to be cheap and never allocate per frame.
class FrameTap extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const size = (options && options.processorOptions && options.processorOptions.batch) || 512;
    this.buffer = new Float32Array(size);
    this.filled = 0;
  }

  process(inputs) {
    const input = inputs[0];
    const channel = input && input[0];
    if (!channel) return true;
    let read = 0;
    while (read < channel.length) {
      const n = Math.min(channel.length - read, this.buffer.length - this.filled);
      this.buffer.set(channel.subarray(read, read + n), this.filled);
      this.filled += n;
      read += n;
      if (this.filled === this.buffer.length) {
        this.port.postMessage({ samples: this.buffer, time: currentTime }, [this.buffer.buffer]);
        this.buffer = new Float32Array(this.buffer.length);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("frame-tap", FrameTap);
