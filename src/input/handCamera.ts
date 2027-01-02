import type { Grip } from './handWheel';

type FrameResult = { type: 'grips'; grips: Grip[]; aspect: number; time: number };
type Message = FrameResult | { type: 'ready' | 'error' };

export function cameraError(e: unknown) {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Camera permission blocked. Allow camera access in your browser and try again.';
  if (name === 'NotFoundError') return 'No front camera found. Connect a camera and retry.';
  if (name === 'NotReadableError') return 'Camera unavailable. Close other camera apps and retry.';
  return 'Hand tracking unavailable. Check your connection or try a newer browser.';
}

// No media stream or model download before the player's explicit opt-in.
export function openHandCamera(
  video: HTMLVideoElement,
  onReady: () => void,
  onFrame: (result: FrameResult) => void,
  onError: (message: string) => void
) {
  const light = (navigator.hardwareConcurrency || 4) <= 4 || matchMedia('(pointer: coarse)').matches;
  const width = light ? 480 : 640;
  let stream: MediaStream | undefined;
  let worker: Worker | undefined;
  let closed = false, busy = false, frameId = 0, watchdog = 0;
  let lastTime = -Infinity, lastVideoTime = -1, interval = light ? 50 : 33;
  const perVideoFrame = typeof video.requestVideoFrameCallback === 'function';
  const stop = () => {
    closed = true;
    clearTimeout(watchdog);
    if (perVideoFrame) video.cancelVideoFrameCallback(frameId);
    else cancelAnimationFrame(frameId);
    worker?.terminate();
    stream?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
  };
  const fail = (message: string) => {
    if (closed) return;
    stop();
    onError(message);
  };
  const guard = (ms: number) => {
    clearTimeout(watchdog);
    watchdog = window.setTimeout(() => fail('Tracking stalled. Check your camera and retry.'), ms);
  };
  const send = async (time: number) => {
    busy = true;
    try {
      // Some webcams ignore ideal resolutions. Bound transfers on those too.
      const bitmap = video.videoWidth > width * 1.25
        ? await createImageBitmap(video, {
            resizeWidth: width, resizeHeight: Math.round(width * video.videoHeight / video.videoWidth),
            resizeQuality: 'low',
          })
        : await createImageBitmap(video);
      if (closed) { bitmap.close(); return; }
      worker!.postMessage({ frame: bitmap, time }, [bitmap]);
    } catch (error) {
      fail(cameraError(error));
    }
  };
  const next = () => {
    if (closed) return;
    frameId = perVideoFrame ? video.requestVideoFrameCallback(next) : requestAnimationFrame(next);
    const now = performance.now();
    // One transferable frame in flight. Skip stale/duplicate frames, never queue.
    if (busy || video.readyState < 2 || video.currentTime === lastVideoTime ||
        now - lastTime < interval - 4) return;
    lastVideoTime = video.currentTime;
    lastTime = now;
    void send(now);
  };
  async function begin() {
    if (!navigator.mediaDevices?.getUserMedia || typeof Worker === 'undefined' ||
        typeof OffscreenCanvas === 'undefined' || !window.createImageBitmap) {
      fail('Use a current browser with camera access on HTTPS or localhost.');
      return;
    }
    const source = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user', width: { ideal: width }, height: { ideal: width * .75 },
        frameRate: { ideal: 30, max: 30 },
      },
    });
    if (closed) { source.getTracks().forEach(track => track.stop()); return; }
    stream = source;
    guard(60000);
    source.getVideoTracks()[0].onended = () => fail('Camera disconnected. Reconnect and retry.');
    video.srcObject = source;
    await video.play();
    if (closed) return;
    worker = new Worker(new URL('./hand.worker.ts', import.meta.url), { type: 'module' });
    worker.onerror = () => fail(cameraError(null));
    worker.onmessage = ({ data }: MessageEvent<Message>) => {
      if (closed) return;
      if (data.type === 'error') return fail(cameraError(null));
      if (data.type === 'ready') {
        guard(8000);
        onReady();
        next();
      } else if (data.type === 'grips') {
        busy = false;
        const latency = performance.now() - data.time;
        const period = Math.max(light ? 48 : 32, Math.min(106, latency * 1.24));
        interval += .16 * (period - interval);
        if (latency < 225) {
          guard(5000);
          onFrame(data);
        }
      }
    };
  }
  void begin().catch(error => fail(cameraError(error)));
  return stop;
}
