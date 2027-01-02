import { HandLandmarker } from '@mediapipe/tasks-vision';
import loader from '@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js?url';
import binary from '@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.wasm?url';
import { palmCenter } from './handWheel';

async function boot() {
  // Self-host everything. CPU WASM leaves WebGL available for the game.
  const absolute = (path: string) => new URL(path, self.location.href).href;
  const detector = await HandLandmarker.createFromOptions({
    wasmLoaderPath: absolute(loader), wasmBinaryPath: absolute(binary),
  }, {
    baseOptions: { modelAssetPath: absolute(import.meta.env.BASE_URL + 'steering/hand_landmarker.task'), delegate: 'CPU' },
    runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .47,
    minHandPresenceConfidence: .46, minTrackingConfidence: .48,
  });
  self.onmessage = ({ data }: MessageEvent<{ frame: ImageBitmap; time: number }>) => {
    const { frame, time } = data;
    try {
      const grips = detector.detectForVideo(frame, time).landmarks.map(palmCenter);
      self.postMessage({ type: 'grips', grips, aspect: frame.width / frame.height, time });
    } catch {
      self.postMessage({ type: 'error' });
    } finally {
      frame.close();
    }
  };
  self.postMessage({ type: 'ready' });
}
void boot().catch(() => self.postMessage({ type: 'error' }));
