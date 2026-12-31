export default (() => {
  const state = {
    decoder: new TextDecoder(),
    encoder: new TextEncoder()
  }

  return {
    bytes(context) {
      return new Uint8Array(context.mem.buffer)
    },
    checked(context, call, detail) {
      const error = context.core.tinyasr_alloc(512)
      this.bytes(context)[error] = 0
      try {
        const pointer = call(error, 512)
        if (!pointer) {
          throw new TypeError(this.str(context, error) || detail)
        }
        return pointer
      } finally {
        context.core.tinyasr_dealloc(error, 512)
      }
    },
    free(context, block) {
      context.core.tinyasr_dealloc(block[0], block[1])
    },
    join(chunks) {
      const samples = new Float32Array(chunks.reduce((total, chunk) => total + chunk.length, 0))
      let offset = 0
      for (const chunk of chunks) {
        samples.set(chunk, offset)
        offset += chunk.length
      }
      return samples
    },
    named(context, text, call) {
      const block = this.put(context, state.encoder.encode(text + '\0'))
      try {
        return call(block[0])
      } finally {
        this.free(context, block)
      }
    },
    put(context, data) {
      const pointer = context.core.tinyasr_alloc(data.length)
      this.bytes(context).set(data, pointer)
      return [pointer, data.length]
    },
    readJson(context, pointer) {
      const text = this.str(context, pointer)
      return text ? JSON.parse(text) : []
    },
    str(context, pointer) {
      if (!pointer) {
        return null
      }
      const memory = this.bytes(context)
      const end = memory.indexOf(0, pointer)
      return state.decoder.decode(memory.slice(pointer, end < 0 ? memory.length : end))
    },
    withPcm(context, samples, call) {
      const pointer = context.core.tinyasr_alloc(samples.length * 4)
      new Float32Array(context.mem.buffer, pointer, samples.length).set(samples)
      try {
        return call(pointer)
      } finally {
        context.core.tinyasr_dealloc(pointer, samples.length * 4)
      }
    }
  }
})()
