export default (() => {
  const state = { control: null, spin: 0, task: null }
  function boot(event) {
    const payload = event.data
    const wasm = new WebAssembly.Instance(payload.mod, {
      env: {
        memory: payload.memory,
        now: () => performance.now() / 1000,
        parallel_for: () => {
          throw new TypeError('nested parallel step')
        }
      }
    }).exports
    wasm.__stack_pointer.value = payload.top
    wasm.__wasm_init_tls(payload.tls)
    state.control = payload.ctl
    state.spin = payload.spin
    state.task = wasm.tinyasr_web_task
    postMessage('up')
    work()
  }
  function work() {
    const control = state.control, runTask = state.task, limit = state.spin
    let version = 0
    for (;;) {
      let waits = 0
      while (Atomics.load(control, 0) === version) {
        if (waits++ > limit) {
          Atomics.wait(control, 0, version)
        }
      }
      version = Atomics.load(control, 0)
      const count = control[1], task = control[4], context = control[5]
      for (;;) {
        const index = Atomics.add(control, 2, 1)
        if (index >= count) {
          break
        }
        runTask(task, context, index)
      }
      Atomics.add(control, 3, 1)
      Atomics.notify(control, 3)
    }
  }
  return {
    start() {
      addEventListener('message', boot, { once: true })
      return this
    }
  }
})().start()
