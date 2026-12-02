const port = Number(process.argv[2] || 9333)
const reducedMotion = process.argv.includes('--reduced')
const targets = await fetch(`http://127.0.0.1:${port}/json`).then((response) => response.json())

async function evaluate(target, expression, awaitPromise = false) {
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  const payload = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CDP evaluate timed out')), 10_000)
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.id !== 1) return
      clearTimeout(timer)
      resolve(message)
    })
    socket.send(JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: { expression, awaitPromise, returnByValue: true },
    }))
  })
  socket.close()
  if (payload.error) throw new Error(payload.error.message)
  if (payload.result.exceptionDetails) {
    const details = payload.result.exceptionDetails
    throw new Error(details.exception?.description ?? details.text)
  }
  return payload.result.result.value
}

const pages = targets.filter((target) => target.type === 'page' && ['localhost', '127.0.0.1', 'tauri.localhost'].includes(new URL(target.url).hostname))
const classified = await Promise.all(pages.map(async (target) => ({
  target,
  overlay: await evaluate(target, `Boolean(document.querySelector('.island-root'))`),
})))
const overlay = classified.find((entry) => entry.overlay)?.target
if (!overlay) throw new Error('Overlay target was not found')

const result = await evaluate(overlay, `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const original = await window.__TAURI_INTERNALS__.invoke('get_config');
  const collapsed = {
    ...original,
    appearance: { ...original.appearance, reducedMotion: ${reducedMotion} },
    behavior: { ...original.behavior, pinExpanded: false },
  };
  try {
    await window.__TAURI_INTERNALS__.invoke('save_config', { config: collapsed });
    await sleep(Math.max(450, collapsed.behavior.autoCollapseMs + 350));
    const initialHeight = innerHeight;
    const mounted = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        observer.disconnect();
        reject(new Error('expanded layer did not mount'));
      }, 4000);
      const observer = new MutationObserver(() => {
        const layer = document.querySelector('.island-expanded-layer');
        if (!layer) return;
        clearTimeout(timeout);
        observer.disconnect();
        const sampleMotion = () => {
          const hoverZone = document.querySelector('.island-hover-zone');
          const style = hoverZone ? getComputedStyle(hoverZone) : null;
          const matrix = style?.transform && style.transform !== 'none'
            ? new DOMMatrixReadOnly(style.transform)
            : null;
          return {
            opacity: Number(style?.opacity ?? 0),
            translateY: matrix?.m42 ?? 0,
          };
        };
        const initialMotion = sampleMotion();
        const card = layer.querySelector('.island-card');
        const zone = layer.querySelector('.island-hover-zone');
        let firstPaint, mid, openedAt, tick;
        const frames = [];
        const deadline = setTimeout(() => {
          cancelAnimationFrame(tick);
          reject(new Error('expanded island did not finish its reveal'));
        }, 4000);
        function sample(time) {
          const motion = sampleMotion();
          firstPaint ??= motion;
          const open = document.querySelector('.island-root--open') !== null;
          if (open || openedAt !== undefined) {
            openedAt ??= time;
            if (time - openedAt >= 80) mid ??= motion;
            frames.push({ ms: Math.round(time - openedAt), opacity: motion.opacity,
              visible: open && card?.isConnected && zone?.isConnected && getComputedStyle(zone).visibility === 'visible' });
            if (time - openedAt >= 650) {
              clearTimeout(deadline);
              const rect = card?.getBoundingClientRect();
              resolve({ mountedHeight: innerHeight, rootClass: document.querySelector('.island-root')?.className,
                cardBottom: rect?.bottom || 0, clipped: Boolean(rect && rect.bottom > innerHeight),
                motion: { initial: initialMotion, firstPaint, mid, end: motion }, frames });
              return;
            }
          }
          tick = requestAnimationFrame(sample);
        }
        tick = requestAnimationFrame(sample);
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    await window.__TAURI_INTERNALS__.invoke('save_config', {
      config: { ...collapsed, behavior: { ...collapsed.behavior, pinExpanded: true } },
    });
    const expanded = await mounted;
    return { initialHeight, ...expanded };
  } finally {
    await window.__TAURI_INTERNALS__.invoke('save_config', { config: original });
  }
})()`, true)

console.log(JSON.stringify(result, null, 2))
if (result.frames.length < 2 || result.frames.some((frame, i, frames) =>
  !frame.visible || (i > 0 && frame.opacity < frames[i - 1].opacity - 0.001)
) || result.motion.end.opacity < 0.999) {
  throw new Error('The island disappeared, remounted or reversed opacity after input became ready')
}
