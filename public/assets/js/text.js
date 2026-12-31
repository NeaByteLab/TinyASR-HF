export default (() => {
  function pieces(word) {
    if (word.text.length < 24) {
      return [word]
    }
    const parts = word.text.match(/[^、。，！？]+[、。，！？]*|[、。，！？]+/g).flatMap(
      (chunk) => {
        const count = Math.ceil(chunk.length / 42)
        const size = Math.ceil(chunk.length / count)
        return Array.from(
          { length: count },
          (_, index) => chunk.slice(index * size, (index + 1) * size)
        )
      }
    )
    const charTime = (word.end - word.start) / word.text.length
    let time = word.start
    return parts.map((content, index) => ({
      text: content,
      join: index ? true : word.join,
      start: time,
      end: time += charTime * content.length
    }))
  }

  return {
    isBreak(word) {
      return /^\n+$/.test(word.text)
    },
    plain(words, previous) {
      let result = ''
      for (const word of words) {
        result += this.spacing(previous, word) + word.text
        previous = word
      }
      return result
    },
    spacing(previous, word) {
      return !previous || word.join || this.isBreak(word) || this.isBreak(previous) ? '' : ' '
    },
    subtitles(words) {
      const blocks = []
      let block = []
      const flush = () => {
        if (block.length) {
          blocks.push(block)
        }
        block = []
      }
      for (const word of words.flatMap(pieces)) {
        if (this.isBreak(word)) {
          flush()
          continue
        }
        const last = block[block.length - 1]
        const limit = /[\u3040-\u30ff\u4e00-\u9fff]/.test(word.text) ? 42 : 84
        if (
          last &&
          (word.start - last.end > 1 || word.end - block[0].start > 6 ||
            this.plain([...block, word]).length > limit ||
            (/[.!?。？！।۔]["»”]?$/.test(last.text) && last.end - block[0].start > 1.5))
        ) {
          flush()
        }
        block.push(word)
      }
      flush()
      const zeroPad = (value, size = 2) => String(value).padStart(size, '0')
      const timecode = (time) => {
        const millis = Math.round(time * 1000)
        return `${zeroPad(Math.floor(millis / 3600000))}:${
          zeroPad(Math.floor(millis / 60000) % 60)
        }:${zeroPad(Math.floor(millis / 1000) % 60)},${zeroPad(millis % 1000, 3)}`
      }
      return blocks.map((caption, index) => {
        const start = caption[0].start
        const nextStart = blocks[index + 1]?.[0].start ?? Infinity
        const end = Math.max(
          start + 0.1,
          Math.min(nextStart, Math.max(caption[caption.length - 1].end, start + 0.8))
        )
        return `${index + 1}\n${timecode(start)} --> ${timecode(end)}\n${this.plain(caption)}\n`
      }).join('\n')
    }
  }
})()
