import Download from '/assets/js/download.js'
import Engine from '/assets/js/engine.js'
import Memory from '/assets/js/memory.js'
import Models from '/assets/js/models.js'

export default (() => {
  const state = {
    core: null,
    mem: null,
    helpers: 0,
    ctl: null,
    task: null,
    vad: null,
    para: null,
    lid: 0,
    packs: new Map(),
    using: new Map(),
    keep: 4,
    job: 0,
    wanted: null,
    live: null,
    allowed: Models.detectable.join(',')
  }
  const sampleRate = 16000,
    liveBeam = 1,
    fileBeam = 4,
    firm = 0.8,
    checks = [[1.5, 0.7], [3, 0.5], [6, 0]],
    rechecks = [[5, 0.5], [12, 0.5]]

  function better(session, found, confidence) {
    if (!found) {
      return null
    }
    if (found.lang === session.lang) {
      session.sure = Math.max(session.sure, found.p)
      return null
    }
    return found.p >= (session.sure >= firm ? firm : confidence) ? found : null
  }
  function cancel() {
    if (state.live) {
      closeSession(state.live)
      state.live = null
    }
  }
  function closeSession(session) {
    if (!session.ptr) {
      return
    }
    state.core.tinyasr_session_free(session.ptr)
    session.ptr = 0
    release(session.pack)
  }
  function detect(samples) {
    const output = state.core.tinyasr_alloc(48)
    try {
      const status = Memory.named(
        state,
        state.allowed,
        (labels) =>
          Memory.withPcm(state, samples, (pointer) =>
            state.core.tinylid_detect(
              state.lid,
              pointer,
              samples.length,
              labels,
              output,
              32,
              output + 32
            ))
      )
      return status === 1
        ? {
          lang: Memory.str(state, output),
          p: new Float32Array(state.mem.buffer, output + 32, 1)[0]
        }
        : null
    } finally {
      state.core.tinyasr_dealloc(output, 48)
    }
  }
  function drain(source) {
    const words = []
    for (let pointer; (pointer = state.core.tinyasr_file_next(source));) {
      for (const word of Memory.readJson(state, pointer)) {
        words.push(word)
      }
    }
    if (words.length) {
      post('words', { words })
    }
  }
  function hold(model) {
    state.using.set(model, (state.using.get(model) || 0) + 1)
    return model
  }
  async function init(threads) {
    const results = await Promise.all([
      Engine.load(state, threads),
      Download.download(Models.hub, 'silero_vad.onnx'),
      Download.download(Models.hub, 'tinypar.tpar'),
      Download.download(Models.hub, 'tinylid.bin')
    ])
    state.vad = results[1]
    state.para = results[2]
    const block = Memory.put(state, results[3])
    const vadBlock = Memory.put(state, state.vad)
    try {
      state.lid = state.core.tinylid_load(block[0], block[1])
      if (!state.lid) {
        throw new TypeError('Could not load the language detector')
      }
      if (state.core.tinylid_set_vad(state.lid, vadBlock[0], vadBlock[1]) !== 0) {
        throw new TypeError('Could not load the speech detector')
      }
      parallel(state.lid, 'tinylid_set_parallel_for')
    } finally {
      Memory.free(state, block)
      Memory.free(state, vadBlock)
    }
  }
  function loadPack(packId) {
    state.wanted = packId
    const old = state.packs.get(packId)
    if (old) {
      state.packs.delete(packId)
      state.packs.set(packId, old)
      return old
    }
    const task = (async () => {
      const data = await Download.download(Models.hub, packId + '.tzf', (loaded, total) => {
        if (packId === state.wanted) {
          post('download', { pack: packId, loaded, total })
        }
      })
      if (packId === state.wanted) {
        post('downloaded', { pack: packId })
      }
      const block = Memory.put(state, data)
      const vadBlock = Memory.put(state, state.vad)
      const paraBlock = Memory.put(state, state.para)
      try {
        const model = Memory.checked(
          state,
          (error, capacity) =>
            state.core.tinyasr_load(block[0], block[1], vadBlock[0], vadBlock[1], error, capacity),
          'Could not load ' + packId
        )
        Memory.checked(
          state,
          (error, capacity) =>
            state.core.tinyasr_set_para(model, paraBlock[0], paraBlock[1], error, capacity),
          'Could not load the paragraph model'
        )
        parallel(model, 'tinyasr_set_parallel_for')
        return model
      } finally {
        Memory.free(state, block)
        Memory.free(state, vadBlock)
        Memory.free(state, paraBlock)
      }
    })()
    const guarded = task.catch((error) => {
      state.packs.delete(packId)
      throw error
    })
    state.packs.set(packId, guarded)
    return guarded
  }
  async function openSession(session, language, confidence) {
    post('language', { lang: language, p: confidence })
    const model = await loadPack(Models.langs[language].pack)
    if (state.live !== session) {
      return
    }
    closeSession(session)
    session.ptr = Memory.named(state, language, (label) =>
      Memory.checked(
        state,
        (error, capacity) =>
          state.core.tinyasr_session_new(
            model,
            label,
            state.core.tinyasr_clock(),
            liveBeam,
            0,
            error,
            capacity
          ),
        'Could not start the live session'
      ))
    session.pack = hold(model)
    await trim()
    if (state.live !== session) {
      closeSession(session)
      return
    }
    session.lang = language
    session.fed = 0
    post('reset')
  }
  function parallel(target, method) {
    if (state.helpers) {
      state.core[method](target, state.core.tinyasr_web_parallel_for(), 0, state.helpers + 1)
    }
  }
  function post(kind, data = {}) {
    postMessage({ type: kind, job: state.job, ...data })
  }
  async function pump(session) {
    if (session.busy) {
      return
    }
    session.busy = true
    try {
      while (state.live === session) {
        const hadSession = session.ptr !== 0
        const rules = session.ptr ? rechecks : checks
        let found = null
        if (session.auto === true && session.looks < rules.length) {
          const entry = rules[session.looks]
          const required = entry[0]
          const confidence = entry[1]
          const total = session.chunks.reduce((sum, chunk) => sum + chunk.length, 0) / sampleRate
          if (total >= required && total >= session.nextLook) {
            const samples = Memory.join(session.chunks).subarray(0, 60 * sampleRate)
            const speech = Memory.withPcm(state, samples, (pointer) => {
              const output = state.core.tinyasr_alloc(samples.length * 4)
              try {
                return Number(
                  state.core.tinylid_speech(state.lid, pointer, samples.length, output)
                ) / sampleRate
              } finally {
                state.core.tinyasr_dealloc(output, samples.length * 4)
              }
            })
            if (speech < required) {
              session.nextLook = total + Math.max(0.3, required - speech)
            } else {
              session.looks++
              found = better(session, detect(samples), confidence)
            }
          }
        }
        if (
          !found && session.stopping && session.auto && session.chunks.length && !session.looked &&
          !(session.ptr && session.sure >= firm)
        ) {
          session.looked = true
          found = better(
            session,
            detect(Memory.join(session.chunks).subarray(0, 60 * sampleRate)),
            session.ptr ? 0.4 : 0
          )
        }
        if (found) {
          session.sure = found.p
          await openSession(session, found.lang, found.p)
          if (!hadSession) {
            session.looks = 0
          }
          if (state.live !== session) {
            return
          }
        }
        if (session.ptr && session.fed < session.chunks.length) {
          const slice = Memory.join(session.chunks.slice(session.fed, session.fed + 12))
          session.fed = Math.min(session.chunks.length, session.fed + 12)
          const pointer = Memory.withPcm(
            state,
            slice,
            (start) => state.core.tinyasr_session_push(session.ptr, start, slice.length)
          )
          post('events', { events: Memory.readJson(state, pointer) })
          await tick()
          continue
        }
        if (session.stopping) {
          break
        }
        return
      }
      if (state.live !== session) {
        return
      }
      if (session.ptr) {
        post('events', {
          events: Memory.readJson(state, state.core.tinyasr_session_finish(session.ptr))
        })
      }
      closeSession(session)
      state.live = null
      post('done', { lang: session.lang, live: true })
    } finally {
      session.busy = false
    }
  }
  async function receive(event) {
    const message = event.data || {}
    try {
      switch (message.type) {
        case 'init':
          await init(message.threads)
          post('ready', { threads: state.helpers + 1 })
          return
        case 'transcribe':
          cancel()
          state.job = message.job
          await transcribe(message.job, message.pcm, message.lang)
          return
        case 'start': {
          cancel()
          state.job = message.job
          const session = {
            auto: message.lang === 'auto',
            busy: false,
            chunks: [],
            fed: 0,
            lang: null,
            looked: false,
            looks: 0,
            nextLook: 0,
            pack: 0,
            ptr: 0,
            stopping: false,
            sure: 0
          }
          state.live = session
          if (!session.auto) {
            session.busy = true
            try {
              await openSession(session, message.lang)
            } finally {
              session.busy = false
            }
            await pump(session)
          }
          return
        }
        case 'audio':
          if (state.live && message.job === state.job) {
            state.live.chunks.push(message.pcm)
            await pump(state.live)
          }
          return
        case 'stop':
          if (state.live && message.job === state.job) {
            state.live.stopping = true
            await pump(state.live)
          }
          return
        case 'cancel':
          cancel()
          state.job = message.job
          return
      }
    } catch (error) {
      if (message.job !== undefined && message.job !== state.job) {
        return
      }
      cancel()
      post('error', {
        message: String(error && error.message ? error.message : error),
        fatal: message.type === 'init'
      })
    }
  }
  function release(model) {
    const count = (state.using.get(model) || 0) - 1
    if (count > 0) {
      state.using.set(model, count)
    } else {
      state.using.delete(model)
    }
  }
  function tick() {
    return new Promise((resolve) => setTimeout(resolve, 0))
  }
  async function transcribe(id, pcm, language) {
    let found = null
    if (language === 'auto') {
      post('stage', { stage: 'detect' })
      await tick()
      found = detect(pcm.subarray(0, 60 * sampleRate))
      for (let offset = 60 * sampleRate; !found && offset < pcm.length; offset += 60 * sampleRate) {
        await tick()
        if (id !== state.job) {
          return
        }
        found = detect(pcm.subarray(offset, offset + 60 * sampleRate))
      }
      if (!found) {
        post('done', { lang: null, ms: 0 })
        return
      }
      language = found.lang
    }
    post('language', { lang: language, p: found ? found.p : undefined })
    const model = await loadPack(Models.langs[language].pack)
    if (id !== state.job) {
      return
    }
    hold(model)
    post('stage', { stage: 'transcribe' })
    let file = 0
    let elapsed = 0
    try {
      file = Memory.named(state, language, (label) =>
        Memory.checked(
          state,
          (error, capacity) => state.core.tinyasr_file_new(model, label, fileBeam, error, capacity),
          'Could not start transcription'
        ))
      const step = 5 * sampleRate
      for (let offset = 0; offset < pcm.length; offset += step) {
        const started = performance.now()
        const chunk = pcm.subarray(offset, offset + step)
        Memory.withPcm(
          state,
          chunk,
          (pointer) => state.core.tinyasr_file_push(file, pointer, chunk.length)
        )
        drain(file)
        elapsed += performance.now() - started
        post('progress', { done: Math.min(1, (offset + step) / pcm.length) })
        await tick()
        if (id !== state.job) {
          return
        }
      }
      const started = performance.now()
      state.core.tinyasr_file_finish(file)
      drain(file)
      elapsed += performance.now() - started
      post('done', { lang: language, ms: elapsed, seconds: pcm.length / sampleRate })
    } finally {
      if (file) {
        state.core.tinyasr_file_free(file)
      }
      release(model)
      await trim()
    }
  }
  async function trim() {
    for (const packId of Array.from(state.packs.keys()).slice(0, -state.keep)) {
      const task = state.packs.get(packId)
      const model = await task.catch(() => 0)
      if (model && state.packs.get(packId) === task && !state.using.has(model)) {
        state.packs.delete(packId)
        state.core.tinyasr_free(model)
      }
    }
  }

  return {
    start() {
      self.onmessage = receive
      return this
    }
  }
})().start()
