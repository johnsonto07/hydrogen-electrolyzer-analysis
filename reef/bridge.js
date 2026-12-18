// Inside the embedded version only. A same-origin host listens on its own iframe.
if (window.frameElement?.hasAttribute('data-reef-overlay')) {
  const dispatch = (type, data = {}) => window.frameElement?.dispatchEvent(
    new CustomEvent(type, { detail: data })
  )
  const $ = id => document.getElementById(id)
  // (reef.js sees window.hydrogenIntro.onExperiment and marks the page
  // data-embedded, which hides the standalone end panel.)
  // If the lab needs a moment once the film is over, say so. Not once the
  // overlay has started to fade: the frame goes as soon as the lab is on screen.
  const opening = () => setTimeout(() => {
    const status = $('status'), text = $('statusText')
    if (!status || !text || !window.frameElement || window.frameElement.style.opacity === '0') return
    text.textContent = 'Opening the experiment…'
    $('resume').hidden = true
    status.hidden = false
  }, 400)

  // Ask for the lab once: { sound, reason: 'complete' | 'skip' }. From then on
  // the reef takes no input (it is fading out).
  let handing = false
  function handOver(data) {
    if (handing) return
    handing = true
    const root = $('experience')
    if (root) root.inert = true
    dispatch('reef-lab', data)
  }
  window.addEventListener('keydown', e => { if (handing) e.stopImmediatePropagation() }, true)

  // The film (assets/dive.mp4: the 7 s dive, then from 7 s the chemistry, the
  // reef's 'film' state) is still pulling back from the beaker on its last frame.
  // Ask for the lab LEAD seconds before that, so the overlay's 520 ms fade runs
  // while the film is still moving and the lab's camera (following the film's
  // clock) carries the motion on. timeupdate only fires every quarter second or
  // so; the last stretch is watched frame by frame.
  const LEAD = 0.7
  document.addEventListener('DOMContentLoaded', () => {
    const film = $('film'), root = $('experience')
    if (!film || !root) return
    let watching = false
    const remaining = () => film.duration - film.currentTime
    function watch() {
      if (handing || root.dataset.state !== 'film' || film.paused) { watching = false; return }
      if (remaining() <= LEAD) {
        handOver({ sound: $('sound')?.getAttribute('aria-pressed') === 'true', reason: 'complete' })
        film.addEventListener('ended', opening, { once: true })
        return
      }
      requestAnimationFrame(watch)
    }
    film.addEventListener('timeupdate', () => {
      if (watching || handing || !(film.duration > 0) || remaining() > LEAD + 0.6) return
      watching = true
      requestAnimationFrame(watch)
    })
  })

  window.hydrogenIntro = {
    onDive: () => dispatch('reef-dive'),
    onReef: () => dispatch('reef-back'),
    // the end of the film (if the early handoff didn't happen) or Skip intro
    onExperiment: data => {
      if (handing) return
      opening()
      handOver(data)
    }
  }
}
