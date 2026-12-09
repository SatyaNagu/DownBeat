import { analyzeMono } from "./analyze";

self.onmessage = (e: MessageEvent<{ mono: Float32Array; sampleRate: number }>) => {
  const result = analyzeMono(e.data.mono, e.data.sampleRate);
  (self as unknown as Worker).postMessage(result, [result.rms.buffer]);
};
