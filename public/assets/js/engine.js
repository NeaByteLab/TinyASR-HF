export default (() => {
  const state = {
    spin: 2000,
    stack: 1 << 20,
    timeout: 10000
  }

  function parallelFor(target, count, task, context) {
    const ctl = target.ctl
    const runTask = target.task
    ctl[1] = count
    ctl[4] = task
    ctl[5] = context
    Atomics.store(ctl, 2, 0)
    Atomics.store(ctl, 3, 0)
    Atomics.add(ctl, 0, 1)
    Atomics.notify(ctl, 0)
    for (;;) {
      const index = Atomics.add(ctl, 2, 1)
      if (index >= count) {
        break
      }
      runTask(task, context, index)
    }
    for (let spins = 0, done; (done = Atomics.load(ctl, 3)) < target.helpers; spins++) {
      if (spins > state.spin) {
        Atomics.wait(ctl, 3, done, 1)
      }
    }
  }

  async function wasm(name) {
    for (const file of [name + '-relaxed.wasm', name + '.wasm']) {
      const response = await fetch(new URL('/assets/wasm/' + file, self.location.href))
        .catch(() => null)
      const data = response && response.ok ? await response.arrayBuffer() : null
      if (data && WebAssembly.validate(data)) {
        return data
      }
    }
    throw new TypeError("This browser can't run the model because it needs WebAssembly SIMD")
  }

  return {
    async load(target, threads) {
      const now = () => performance.now() / 1000
      if (threads > 1 && self.crossOriginIsolated && typeof SharedArrayBuffer === 'function') {
        const helperWorkers = []
        let timer = 0
        try {
          const coreModule = new WebAssembly.Module(await wasm('tinyasr-mt'))
          target.mem = new WebAssembly.Memory({ initial: 1024, maximum: 16384, shared: true })
          target.ctl = new Int32Array(new SharedArrayBuffer(64))
          target.core = new WebAssembly.Instance(coreModule, {
            env: {
              memory: target.mem,
              now,
              parallel_for: (count, task, context) => parallelFor(target, count, task, context)
            }
          }).exports
          target.task = target.core.tinyasr_web_task
          const failure = new DOMException('Threads did not start', 'OperationError')
          const startup = Array.from({ length: threads - 1 }, () => {
            const helper = new Worker('/assets/js/helper.js', { type: 'module' })
            helperWorkers.push(helper)
            return new Promise((resolve, reject) => {
              helper.onerror = helper.onmessageerror = (event) => {
                event.preventDefault?.()
                reject(failure)
              }
              helper.onmessage = resolve
              helper.postMessage({
                mod: coreModule,
                memory: target.mem,
                ctl: target.ctl,
                top: target.core.tinyasr_alloc(state.stack) + state.stack,
                tls: target.core.tinyasr_alloc(target.core.__tls_size.value),
                spin: state.spin
              })
            })
          })
          const timeout = new Promise((_, reject) => {
            timer = setTimeout(reject, state.timeout, failure)
          })
          await Promise.race([Promise.all(startup), timeout])
          target.helpers = helperWorkers.length
          return
        } catch {
          helperWorkers.forEach((helper) => helper.terminate())
          target.helpers = 0
          target.task = null
        } finally {
          clearTimeout(timer)
        }
      }
      target.core = new WebAssembly.Instance(
        new WebAssembly.Module(await wasm('tinyasr')),
        { env: { now } }
      ).exports
      target.mem = target.core.memory
    }
  }
})()
