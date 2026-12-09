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

// Frame delays in ms: every frame gets the same delay, the whole centisecond nearest
// to 1/fps, as in the original CapJS. Mixing delays to average the exact rate (20, 10,
// 20 for 60 fps) stutters. Never under 20 ms, the fastest a GIF plays: browsers show a
// frame of 10 ms or less for 100 ms. So 60 fps keeps every frame and plays at 50.
const GIF_MIN_DELAY_CS = 2
export function gifDelays(fps, count) {
  return Array(count).fill(Math.max(GIF_MIN_DELAY_CS, Math.round(100 / fps)) * 10)
}

// Bytes of RGBA frame data the capture holds before encoding.
export function estimateCaptureBytes({ width, height, seconds, fps }) {
  return width * height * 4 * frameCount(seconds, fps)
}
