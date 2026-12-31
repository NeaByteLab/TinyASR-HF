export default (() => {
  return {
    closeMic(capture) {
      if (!capture) {
        return
      }
      for (const track of capture.stream.getTracks()) {
        track.stop()
      }
      capture.context.close()
    },
    encodeWav(samples) {
      const buffer = new DataView(new ArrayBuffer(44 + 2 * samples.length))
      const write = (offset, text) => {
        for (let index = 0; index < text.length; index++) {
          buffer.setUint8(offset + index, text.charCodeAt(index))
        }
      }
      write(0, 'RIFF')
      buffer.setUint32(4, 36 + 2 * samples.length, true)
      write(8, 'WAVEfmt ')
      buffer.setUint32(16, 16, true)
      buffer.setUint16(20, 1, true)
      buffer.setUint16(22, 1, true)
      buffer.setUint32(24, 16000, true)
      buffer.setUint32(28, 32000, true)
      buffer.setUint16(32, 2, true)
      buffer.setUint16(34, 16, true)
      write(36, 'data')
      buffer.setUint32(40, 2 * samples.length, true)
      for (let index = 0; index < samples.length; index++) {
        buffer.setInt16(44 + 2 * index, Math.max(-1, Math.min(1, samples[index])) * 32767, true)
      }
      return new Blob([buffer], { type: 'audio/wav' })
    },
    async openMic(rawAudio, onChunk) {
      const options = rawAudio
        ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        : true
      const stream = await navigator.mediaDevices.getUserMedia({ audio: options })
      const context = new AudioContext()
      const capture = { stream, context }
      try {
        await context.audioWorklet.addModule('/assets/js/mic.js')
        const node = new AudioWorkletNode(context, 'mic')
        node.port.onmessage = (event) => onChunk(event.data)
        context.createMediaStreamSource(stream).connect(node)
        node.connect(context.destination)
        if (context.state === 'suspended') {
          await context.resume()
        }
      } catch (error) {
        this.closeMic(capture)
        throw error
      }
      return capture
    },
    async toPcm(buffer) {
      const context = new OfflineAudioContext(1, 1, 16000)
      const decoded = await context.decodeAudioData(buffer)
      const channels = decoded.numberOfChannels
      const output = new Float32Array(decoded.length)
      for (let channel = 0; channel < channels; channel++) {
        const data = decoded.getChannelData(channel)
        for (let index = 0; index < data.length; index++) {
          output[index] += data[index] / channels
        }
      }
      return output
    }
  }
})()
