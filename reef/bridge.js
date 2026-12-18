// Inside the embedded version only. A same-origin host listens on its own iframe.
if (window.frameElement?.hasAttribute('data-reef-overlay')) {
  const dispatch = (type, data = {}) => window.frameElement?.dispatchEvent(
    new CustomEvent(type, { detail: data })
  )
  // The host's lab takes over in place, so the standalone page's end panel
  // (Open experiment, Back to reef) never shows here. If the lab needs a moment,
  // say so; the frame is removed as soon as the lab is on screen.
  document.documentElement.classList.add('embedded')
  const opening = () => setTimeout(() => {
    const status = document.getElementById('status'), text = document.getElementById('statusText')
    if (!status || !text) return
    text.textContent = 'Opening the experiment…'
    document.getElementById('resume').hidden = true
    status.hidden = false
  }, 400)
  window.hydrogenIntro = {
    onDive: () => dispatch('reef-dive'),
    onReef: () => dispatch('reef-back'),
    onExperiment: data => { opening(); dispatch('reef-lab', data) }
  }
}
