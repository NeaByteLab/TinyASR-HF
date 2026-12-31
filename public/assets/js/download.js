export default (() => {
  const state = {
    cache: 'tinyasr-7a22af6',
    quiet: 12000,
    tries: 5
  }

  return {
    async download(hub, name, onBytes) {
      const url = hub + name + '.gz'
      const cache = await globalThis.caches?.open(state.cache).catch(() => null)
      let gzipped =
        (await cache?.match(url).then((cached) => cached?.arrayBuffer()).catch(() => null)) ?? null
      if (!gzipped) {
        let parts = []
        let received = 0
        let total = 0
        let resume = true
        for (let tries = 0;;) {
          const controller = new AbortController()
          let timer = 0
          const alive = () => {
            clearTimeout(timer)
            timer = setTimeout(() => controller.abort(), state.quiet)
          }
          const before = received
          let answered = false
          try {
            alive()
            const response = await fetch(url, {
              signal: controller.signal,
              headers: received ? { Range: `bytes=${received}-` } : {}
            })
            if (!response.ok) {
              throw new TypeError(`Download returned HTTP ${response.status}`)
            }
            if (!response.body) {
              throw new TypeError('Download returned no body')
            }
            answered = true
            if (received && response.status !== 206) {
              parts = []
              received = 0
            }
            if (!received) {
              total = Number(response.headers.get('content-length')) || 0
            }
            for await (const chunk of response.body) {
              alive()
              parts.push(chunk)
              received += chunk.length
              onBytes?.(received, total)
            }
            if (received >= total) {
              break
            }
          } catch {
            if (before && !answered) {
              if (!resume) {
                parts = []
                received = 0
              }
              resume = !resume
            }
          } finally {
            clearTimeout(timer)
          }
          tries = received > before ? 1 : tries + 1
          if (tries >= state.tries) {
            throw new TypeError('The download failed. Check your connection and try again.')
          }
          await new Promise((resolve) => setTimeout(resolve, 500 * tries))
        }
        const body = new Blob(parts)
        gzipped = await body.arrayBuffer()
        await cache?.put(url, new Response(body)).catch(() => null)
      }
      const payload = new Uint8Array(gzipped)
      if (payload[0] !== 0x1f || payload[1] !== 0x8b) {
        return payload
      }
      try {
        return new Uint8Array(
          await new Response(
            new Blob([gzipped]).stream().pipeThrough(new DecompressionStream('gzip'))
          ).arrayBuffer()
        )
      } catch {
        await cache?.delete(url)
        throw new TypeError('The download was damaged. Please try again.')
      }
    }
  }
})()
