import Text from '/assets/js/text.js'

export default (() => {
  function nearEnd(elements) {
    return elements.transcript.scrollTop + elements.transcript.clientHeight >=
      elements.transcript.scrollHeight - 40
  }

  return {
    append(context, words) {
      const stick = nearEnd(context.elements)
      const text = document.createDocumentFragment()
      const rows = document.createDocumentFragment()
      for (const entry of words) {
        entry.text = entry.text.replace(/([。！？])\.$/, '$1')
        const gapText = Text.spacing(context.state.words[context.state.words.length - 1], entry)
        const index = context.state.words.push(entry) - 1
        if (Text.isBreak(entry)) {
          text.append(entry.text)
          continue
        }
        const wordNode = document.createElement('span')
        const wordRow = document.createElement('div')
        const stamp = document.createElement('time')
        wordNode.className = 'w'
        wordNode.textContent = entry.text
        wordNode.dataset.i = index
        wordNode.title = `${entry.start.toFixed(2)} to ${entry.end.toFixed(2)} s`
        text.append(gapText, wordNode)
        wordRow.dataset.i = index
        stamp.textContent = `${entry.start.toFixed(2)}–${entry.end.toFixed(2)}`
        wordRow.append(stamp, entry.text)
        rows.append(wordRow)
      }
      context.elements.transcript.insertBefore(text, context.openEl)
      context.elements.wordlist.append(rows)
      this.renderOpen(context, stick)
    },
    clear(context) {
      context.state.words = []
      context.state.partial = []
      context.state.tail = []
      context.elements.transcript.classList.remove('empty')
      context.openEl.textContent = context.tailEl.textContent = ''
      context.elements.transcript.replaceChildren(context.openEl, context.tailEl)
      context.elements.wordlist.replaceChildren()
      context.state.current = -1
    },
    placeholder(context, message) {
      context.elements.transcript.classList.add('empty')
      context.openEl.textContent = message
      context.tailEl.textContent = ''
      context.elements.transcript.replaceChildren(context.openEl, context.tailEl)
    },
    renderOpen(context, stick = nearEnd(context.elements)) {
      const last = context.state.words[context.state.words.length - 1]
      context.elements.transcript.classList.remove('empty')
      context.openEl.textContent = Text.plain(context.state.partial, last)
      context.tailEl.textContent = Text.plain(
        context.state.tail,
        context.state.partial[context.state.partial.length - 1] ?? last
      )
      if (stick) {
        context.elements.transcript.scrollTop = context.elements.transcript.scrollHeight
      }
    }
  }
})()
