export default (() => {
  class MicProcessor extends AudioWorkletProcessor {
    constructor() {
      super()
      this.ratio = sampleRate / 16000
      this.cursor = 0
      this.prior = 0
      this.carry = 0
      this.output = []
    }
    process(inputs) {
      const channel = inputs[0][0]
      if (!channel) {
        return true
      }
      const ratio = this.ratio, length = channel.length, samples = new Float32Array(length)
      for (let index = 0; index < length; index++) {
        const before = index > 0 ? channel[index - 1] : this.prior
        const value = channel[index]
        const after = index + 1 < length ? channel[index + 1] : value
        samples[index] = ratio >= 2 ? (before + value + after) / 3 : value
      }
      let cursor = this.cursor
      while (cursor < length - 1) {
        const index = Math.floor(cursor)
        const before = index < 0 ? this.carry : samples[index]
        this.output.push(before + (samples[index + 1] - before) * (cursor - index))
        cursor += ratio
      }
      this.cursor = cursor - length
      this.prior = channel[length - 1]
      this.carry = samples[length - 1]
      if (this.output.length >= 640) {
        const chunk = Float32Array.from(this.output)
        this.output = []
        this.port.postMessage(chunk, [chunk.buffer])
      }
      return true
    }
  }
  return {
    start() {
      registerProcessor('mic', MicProcessor)
      return this
    }
  }
})().start()
