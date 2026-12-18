/**
 * Client-side adapter. The host controls the real electrolysis scene.
 * Pass a showExperiment callback that resolves once the first 3D frame is visible
 * beneath the overlay. Return the cleanup function from your component effect.
 */
export function mountReef({
  url = '/reef/embed.html',
  prepareExperiment,
  showExperiment,
  onReef,
  onError = console.error
}) {
  if (typeof showExperiment !== 'function') throw new TypeError('Provide showExperiment')
  if (new URL(url, location.href).origin !== location.origin) {
    throw new Error('The reef and lab must be served from the same origin')
  }
  const frame = document.createElement('iframe')
  const previousFocus = document.activeElement
  frame.title = 'Splitting water with electricity'
  frame.dataset.reefOverlay = ''
  frame.allow = 'autoplay'
  Object.assign(frame.style, {
    position: 'fixed', inset: '0', width: '100%', height: '100%', border: 'none',
    background: '#051938', zIndex: '2147483640', opacity: '1'
  })
  let closed = false
  let leaving = false
  let preparation
  let timeout
  function release() {
    if (closed) return
    closed = true
    clearTimeout(timeout)
    frame.remove()
    if (document.activeElement === document.body && previousFocus?.isConnected) {
      previousFocus.focus?.({ preventScroll: true })
    }
  }
  function warmUp() {
    if (!preparation && prepareExperiment) {
      preparation = Promise.resolve().then(prepareExperiment).catch(error => {
        preparation = null
        onError(error)
      })
    }
    return preparation
  }
  frame.addEventListener('reef-dive', warmUp)
  frame.addEventListener('reef-back', () => onReef?.())
  frame.addEventListener('reef-lab', async event => {
    if (closed || leaving) return
    leaving = true
    try {
      await warmUp()
      if (closed) return
      const reason = event.detail.reason || 'complete'
      await showExperiment({sound: !!event.detail.sound, reason})
      if (closed) return
      const immediate = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (immediate) return release()
      frame.style.transition = 'opacity 520ms ease-in-out'
      frame.style.opacity = '0'
      frame.addEventListener('transitionend', release, {once:true})
      timeout = setTimeout(release, 650)
    } catch (error) {
      release()
      onError(error)
    }
  })
  frame.src = url
  document.body.appendChild(frame)
  frame.focus()
  return release
}
