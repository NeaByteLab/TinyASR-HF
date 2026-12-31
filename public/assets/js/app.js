import Audio from '/assets/js/audio.js'
import Models from '/assets/js/models.js'
import Render from '/assets/js/render.js'
import Text from '/assets/js/text.js'

export default (() => {
  const hint = 'Record, drop an audio file here, or pick one to transcribe.'
  const elements = Object.fromEntries(
    'audio copy-btn progress-fill file go-btn lang player progress rec-btn rec-label srt-btn stats status status-text transcript wordlist'
      .split(' ')
      .map((id) => [
        id.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()),
        document.getElementById(id)
      ])
  )
  const state = {
    current: -1,
    depth: 0,
    detected: null,
    jobId: 0,
    opening: 0,
    partial: [],
    clipPcm: null,
    queued: null,
    ready: false,
    recorder: null,
    running: false,
    tail: [],
    words: []
  }
  const openEl = document.createElement('span'), tailEl = document.createElement('span')
  const worker = new Worker('/assets/js/worker.js', { type: 'module' })
  const view = { elements, openEl, state, tailEl }
  tailEl.className = 'tail'

  function begin() {
    state.jobId++
    state.running = true
    state.detected = elements.lang.value === 'auto' ? null : elements.lang.value
    Render.clear(view)
    elements.stats.textContent = ''
    setBar(null)
  }
  function cancelRecording() {
    closeRecording()
    Object.assign(state, { jobId: state.jobId + 1, running: false })
    worker.postMessage({ type: 'cancel', job: state.jobId })
    setBar(null)
    update()
  }
  function closeRecording() {
    const recording = state.recorder
    state.recorder = null
    clearInterval(recording.timer)
    Audio.closeMic(recording.mic)
    elements.recLabel.textContent = 'Record'
    return recording
  }
  function follow() {
    const time = elements.audio.currentTime
    const index = state.words.findIndex((word) =>
      !Text.isBreak(word) && word.start <= time && time < Math.max(word.end, word.start + 0.08)
    )
    if (index !== state.current) {
      document.querySelectorAll('.cur').forEach((target) => target.classList.remove('cur'))
      if (index >= 0) {
        document.querySelectorAll(`[data-i="${index}"]`).forEach((target) =>
          target.classList.add('cur')
        )
      }
      state.current = index
    }
    if (!elements.audio.paused) {
      requestAnimationFrame(follow)
    }
  }
  function langName(code) {
    return Models.langs[code]?.name ?? code
  }
  function listening() {
    return `Listening, ${state.detected ? langName(state.detected) : 'detecting the language…'}`
  }
  function receive(message) {
    if (message.type === 'ready') {
      state.ready = true
      setStatus('Ready', 'ready')
      if (state.queued) {
        const queued = state.queued
        state.queued = null
        queued()
      }
      update()
      return
    }
    if (message.type === 'error' && message.fatal) {
      setStatus(message.message, 'err')
      return
    }
    if (message.job !== state.jobId) {
      return
    }
    switch (message.type) {
      case 'download': {
        setBar(message.total ? message.loaded / message.total : 0)
        const pack = message.pack
        const code = state.detected && Models.langs[state.detected].pack === pack
          ? state.detected
          : elements.lang.value
        const name = langName(Models.langs[code]?.pack === pack ? code : Models.packs[pack][0][0])
        const loaded = (message.loaded / 1e6).toFixed(0), total = (message.total / 1e6).toFixed(0)
        setStatus(`Downloading ${name}, ${loaded} of ${total} MB (only the first time)`, 'busy')
        break
      }
      case 'downloaded':
        setBar(null)
        setStatus(state.recorder ? listening() : 'Loading…', 'busy')
        break
      case 'language':
        state.detected = message.lang
        if (state.recorder) {
          setStatus(listening(), 'busy')
        }
        break
      case 'stage':
        setStatus(message.stage === 'detect' ? 'Detecting the language…' : 'Transcribing…', 'busy')
        break
      case 'progress':
        setBar(message.done)
        break
      case 'words':
        Render.append(view, message.words)
        break
      case 'reset':
        Render.clear(view)
        break
      case 'events':
        for (const event of message.events) {
          if (event.type === 'commit') {
            state.partial = []
            state.tail = []
            Render.append(view, event.words)
          } else if (event.type === 'replace') {
            Render.clear(view)
            Render.append(view, event.words)
          } else if (event.type === 'partial') {
            state.partial = event.open
            state.tail = event.tail
            Render.renderOpen(view)
          }
        }
        break
      case 'done': {
        state.running = false
        setBar(null)
        state.partial = []
        state.tail = []
        Render.renderOpen(view)
        elements.transcript.classList.remove('live')
        setStatus('Ready', 'ready')
        if (!state.words.length) {
          Render.placeholder(view, 'No speech found.')
        }
        const parts = [
          message.lang &&
          (elements.lang.value === 'auto'
            ? `Detected ${langName(message.lang)} (wrong? pick it on the left)`
            : langName(message.lang)),
          message.ms &&
          `${message.seconds.toFixed(1)} s of audio in ${(message.ms / 1000).toFixed(2)} s`
        ].filter(Boolean)
        elements.stats.textContent = parts.join(' · ')
        update()
        break
      }
      case 'error':
        state.running = false
        setBar(null)
        if (state.recorder) {
          closeRecording()
        }
        if (!state.words.length) {
          Render.placeholder(view, hint)
        }
        setStatus(message.message, 'err')
        update()
        break
    }
  }
  function seekTo(event) {
    const target = event.target.closest('[data-i]')
    if (!target || state.recorder || elements.player.hidden) {
      return
    }
    elements.audio.currentTime = state.words[+target.dataset.i].start
    elements.audio.play()
  }
  async function setAudio(audioBlob) {
    if (state.recorder) {
      cancelRecording()
    }
    const opening = ++state.opening
    Object.assign(state, { queued: null, clipPcm: null, jobId: state.jobId + 1, running: false })
    worker.postMessage({ type: 'cancel', job: state.jobId })
    Render.clear(view)
    setBar(null)
    elements.stats.textContent = ''
    setPlayer(audioBlob)
    update()
    Render.placeholder(view, state.ready ? 'Opening the file…' : 'Starting…')
    let samples
    try {
      samples = await Audio.toPcm(await audioBlob.arrayBuffer())
    } catch {
      if (opening === state.opening) {
        elements.player.hidden = true
        Render.placeholder(view, hint)
        setStatus('This file could not be opened as audio.', 'err')
      }
      return
    }
    if (opening !== state.opening) {
      return
    }
    state.clipPcm = samples
    if (state.ready) {
      transcribe()
    } else {
      state.queued = transcribe
    }
  }
  function setBar(fraction) {
    elements.progress.hidden = fraction === null
    elements.progressFill.style.width = fraction === null ? '' : `${(100 * fraction).toFixed(1)}%`
  }
  function setPlayer(audioBlob) {
    URL.revokeObjectURL(elements.audio.src)
    elements.audio.src = URL.createObjectURL(audioBlob)
    elements.player.hidden = false
  }
  function setStatus(text, cls = '') {
    elements.statusText.textContent = text
    elements.status.className = 'status ' + cls
  }
  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('This browser gives the page no microphone.', 'err')
      return
    }
    Object.assign(state, { opening: state.opening + 1, queued: null, clipPcm: null })
    elements.audio.pause()
    elements.player.hidden = true
    begin()
    const recording = state.recorder = {
      chunks: [],
      heard: 0,
      job: state.jobId,
      mic: null,
      peak: 0,
      raw: true,
      timer: 0,
      warned: false
    }
    elements.transcript.classList.add('live')
    Render.placeholder(view, 'Say something…')
    setStatus('Waiting for the microphone…', 'busy')
    update()
    worker.postMessage({ type: 'start', job: state.jobId, lang: elements.lang.value })
    const onChunk = (samples) => {
      if (state.recorder !== recording) {
        return
      }
      for (const value of samples) {
        recording.peak = Math.max(recording.peak, Math.abs(value))
      }
      recording.heard += samples.length
      if (recording.heard > 32000 && recording.peak < 0.001 && !recording.warned) {
        if (recording.raw) {
          recording.raw = false
          recording.heard = 0
          Audio.closeMic(recording.mic)
          recording.mic = null
          Audio.openMic(false, onChunk).then((capture) => {
            if (state.recorder === recording) {
              recording.mic = capture
            } else {
              Audio.closeMic(capture)
            }
          }, micError)
        } else {
          recording.warned = true
          setStatus('No sound from the microphone. It may be muted.', 'err')
        }
      }
      recording.chunks.push(samples)
      worker.postMessage({ type: 'audio', job: recording.job, pcm: samples })
    }
    const micError = (error) => {
      if (state.recorder !== recording) {
        return
      }
      cancelRecording()
      Render.placeholder(view, hint)
      setStatus(
        error.name === 'NotAllowedError'
          ? 'Microphone access was blocked.'
          : 'Microphone unavailable. ' + error.message,
        'err'
      )
    }
    try {
      const capture = await Audio.openMic(true, onChunk)
      if (state.recorder !== recording) {
        Audio.closeMic(capture)
        return
      }
      recording.mic = capture
    } catch (error) {
      micError(error)
      return
    }
    if (elements.progress.hidden) {
      setStatus(listening(), 'busy')
    }
    const started = Date.now()
    const show = () => {
      const seconds = Math.floor((Date.now() - started) / 1000)
      elements.recLabel.textContent = `Stop ${Math.floor(seconds / 60)}:${
        String(seconds % 60).padStart(2, '0')
      }`
    }
    show()
    recording.timer = setInterval(show, 250)
  }
  function stopRecording() {
    const recording = closeRecording()
    if (elements.progress.hidden) {
      setStatus('Finishing…', 'busy')
    }
    worker.postMessage({ type: 'stop', job: recording.job })
    const samples = new Float32Array(recording.chunks.reduce((sum, chunk) => sum + chunk.length, 0))
    let offset = 0
    for (const chunk of recording.chunks) {
      samples.set(chunk, offset)
      offset += chunk.length
    }
    if (samples.length) {
      state.clipPcm = samples
      setPlayer(Audio.encodeWav(samples))
    }
    update()
  }
  function transcribe() {
    if (!state.clipPcm || state.recorder) {
      return
    }
    begin()
    setStatus('Transcribing…', 'busy')
    update()
    worker.postMessage({
      type: 'transcribe',
      job: state.jobId,
      pcm: state.clipPcm,
      lang: elements.lang.value
    })
  }
  function update() {
    elements.recBtn.disabled = !state.ready
    elements.recBtn.classList.toggle('recording', !!state.recorder)
    elements.recBtn.classList.toggle('primary', !state.recorder)
    elements.goBtn.disabled = !state.ready || state.running || !state.clipPcm || !!state.recorder
    elements.lang.disabled = !!state.recorder
    elements.copyBtn.disabled = elements.srtBtn.disabled = !state.words.length || !!state.recorder
  }

  return {
    start() {
      worker.onerror = (event) => {
        setStatus('Could not start. ' + (event.message || 'worker error'), 'err')
      }
      worker.onmessage = (event) => receive(event.data)
      elements.transcript.addEventListener('click', seekTo)
      elements.wordlist.addEventListener('click', seekTo)
      elements.audio.addEventListener('play', () => requestAnimationFrame(follow))
      elements.audio.addEventListener('seeked', follow)
      elements.lang.append(
        new Option('Detect automatically', 'auto'),
        ...Object.values(Models.langs).sort((left, right) => left.name.localeCompare(right.name))
          .map((lang) => new Option(lang.own ? `${lang.name} · ${lang.own}` : lang.name, lang.code))
      )
      elements.lang.addEventListener('change', () => {
        if (state.clipPcm && state.ready && !state.recorder) {
          transcribe()
        }
      })
      elements.recBtn.addEventListener(
        'click',
        () => state.recorder ? stopRecording() : startRecording()
      )
      elements.goBtn.addEventListener('click', transcribe)
      elements.file.addEventListener('change', (event) => {
        const audioFile = event.target.files[0]
        if (audioFile) {
          setAudio(audioFile)
        }
        event.target.value = ''
      })
      addEventListener('dragenter', (event) => {
        event.preventDefault()
        state.depth++
        document.body.classList.add('drag')
      })
      addEventListener('dragleave', () => {
        if (--state.depth <= 0) {
          state.depth = 0
          document.body.classList.remove('drag')
        }
      })
      addEventListener('dragover', (event) => event.preventDefault())
      addEventListener('drop', (event) => {
        event.preventDefault()
        state.depth = 0
        document.body.classList.remove('drag')
        const audioFile = event.dataTransfer.files[0]
        if (audioFile) {
          setAudio(audioFile)
        }
      })
      document.querySelectorAll('#views button').forEach((button) =>
        button.addEventListener('click', () => {
          document.querySelectorAll('#views button').forEach((other) =>
            other.classList.toggle('on', other === button)
          )
          elements.transcript.hidden = button.dataset.view !== 'text'
          elements.wordlist.hidden = button.dataset.view !== 'words'
        })
      )
      elements.copyBtn.addEventListener('click', async (event) => {
        const button = event.currentTarget
        try {
          await navigator.clipboard.writeText(Text.plain(state.words))
          button.textContent = 'Copied'
        } catch {
          button.textContent = 'Copy failed'
        }
        setTimeout(() => {
          button.textContent = 'Copy'
        }, 1200)
      })
      elements.srtBtn.addEventListener('click', () => {
        const anchor = document.createElement('a')
        anchor.href = URL.createObjectURL(
          new Blob([Text.subtitles(state.words)], { type: 'application/x-subrip' })
        )
        anchor.download = 'transcript.srt'
        anchor.click()
        setTimeout(() => URL.revokeObjectURL(anchor.href), 1000)
      })
      Render.placeholder(view, hint)
      update()
      worker.postMessage({ type: 'init', threads: Math.min(4, navigator.hardwareConcurrency || 1) })
      return this
    }
  }
})().start()
