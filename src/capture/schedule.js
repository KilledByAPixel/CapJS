// Capture timing and limits: which program steps each captured frame shows, GIF
// frame delays, and the memory estimate that refuses oversized captures up front.

export const MAX_CAPTURE_BYTES = 1.5e9
export const GIF_SIZE_LIMIT = 15_000_000

export const frameCount = (seconds, fps) => Math.round(seconds * fps)

// Captured frame k shows the program after step floor(k*60*speed/fps). The epsilon
// keeps float error (e.g. speed 0.1) from landing one step early.
export function captureTargets({ seconds, fps, speed }) {
  return Array.from({ length: frameCount(seconds, fps) }, (_, k) => Math.floor(k * 60 * speed / fps + 1e-9))
}

// Frame delays in ms, in whole centiseconds, accumulated so the total stays exact
// (30 fps gives 30, 40, 30, ...). Never under 20 ms: browsers show a frame of 10 ms
// or less for 100 ms. So above 50 fps every frame is kept and the GIF plays at 50
// (60 fps plays at 5/6 speed, as in the original CapJS).
const GIF_MIN_DELAY_CS = 2
export function gifDelays(fps, count) {
  const cs = k => Math.round(k * 100 / fps)
  return Array.from({ length: count }, (_, k) => Math.max(GIF_MIN_DELAY_CS, cs(k + 1) - cs(k)) * 10)
}

// Bytes of RGBA frame data the capture holds before encoding.
export function estimateCaptureBytes({ width, height, seconds, fps }) {
  return width * height * 4 * frameCount(seconds, fps)
}
