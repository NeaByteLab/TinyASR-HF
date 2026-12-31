export default (() => {
  const state = {
    hostname: Deno.env.get('HOST') ?? '127.0.0.1',
    pending: new Map<string, Promise<number>>(),
    port: Number(Deno.env.get('PORT') ?? 8080),
    remote:
      'https://huggingface.co/TelegramMessenger/TinyASR/resolve/7a22af6ecb5b28aab96afb92be6b528b079a4d7d/models/',
    root: `${Deno.cwd()}/public`,
    types: new Map<string, string>(
      Object.entries({
        css: 'text/css',
        gz: 'application/gzip',
        html: 'text/html; charset=utf-8',
        js: 'text/javascript; charset=utf-8',
        json: 'application/json',
        png: 'image/png',
        svg: 'image/svg+xml',
        tsv: 'text/tab-separated-values',
        wasm: 'application/wasm'
      })
    )
  }

  if (!Number.isInteger(state.port) || state.port < 0 || state.port > 65535) {
    throw new RangeError('PORT must be an integer from 0 to 65535')
  }

  function ensure(name: string): Promise<number> {
    const pending = state.pending.get(name)
    if (pending) {
      return pending
    }
    const task = (async () => {
      const target = `${state.root}/models/${name}`
      const info = await Deno.stat(target).catch((error) => {
        if (error instanceof Deno.errors.NotFound) {
          return null
        }
        throw error
      })
      if (info?.isFile) {
        return info.size
      }
      const part = `${target}.part`
      await Deno.mkdir(`${state.root}/models`, { recursive: true })
      const response = await fetch(state.remote + name)
      if (!response.ok || !response.body) {
        throw new TypeError(`Hugging Face returned HTTP ${response.status} for ${name}`)
      }
      const file = await Deno.open(part, { create: true, write: true, truncate: true })
      try {
        await response.body.pipeTo(file.writable)
        const stat = await Deno.stat(part)
        await Deno.rename(part, target)
        console.log(`-> Downloaded ${name} (${stat.size} bytes)`)
        return stat.size
      } catch (error) {
        try {
          file.close()
        } catch {
          void 0
        }
        await Deno.remove(part).catch(() => {})
        throw error
      }
    })()
    state.pending.set(name, task)
    void task.finally(() => state.pending.delete(name)).catch(() => {})
    return task
  }

  async function handle(request: Request): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, HEAD' } })
    }
    let pathname: string
    try {
      pathname = decodeURIComponent(new URL(request.url).pathname)
    } catch {
      return new Response('Bad Request', { status: 400 })
    }
    const name = pathname === '/' ? 'index.html' : pathname.slice(1)
    if (
      !name ||
      name.includes('\0') ||
      name.split('/').some((part) => !part || part === '.' || part === '..' || part.includes('\\'))
    ) {
      return new Response('Not Found', { status: 404 })
    }
    if (name.startsWith('models/')) {
      const model = name.slice('models/'.length)
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.gz$/.test(model)) {
        return new Response('Not Found', { status: 404 })
      }
      let size: number
      try {
        size = await ensure(model)
      } catch (error) {
        console.error(`could not fetch ${model}`, error)
        return new Response('Model Download Failed', { status: 502 })
      }
      return send(request, `${state.root}/models/${model}`, model, size)
    }
    const target = `${state.root}/${name}`
    let info: Deno.FileInfo
    try {
      info = await Deno.stat(target)
    } catch {
      return new Response('Not Found', { status: 404 })
    }
    if (!info.isFile) {
      return new Response('Not Found', { status: 404 })
    }
    return send(request, target, name, info.size)
  }

  async function send(
    request: Request,
    path: string,
    name: string,
    size: number
  ): Promise<Response> {
    const dot = name.lastIndexOf('.')
    const headers = {
      'cache-control': 'no-store',
      'content-length': String(size),
      'content-type': state.types.get(dot === -1 ? '' : name.slice(dot + 1).toLowerCase()) ??
        'application/octet-stream',
      'cross-origin-embedder-policy': 'require-corp',
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-resource-policy': 'same-origin'
    }
    if (request.method === 'HEAD') {
      return new Response(null, { headers })
    }
    const file = await Deno.open(path)
    return new Response(file.readable, { headers })
  }

  function serve() {
    Deno.serve({ hostname: state.hostname, port: state.port }, handle)
  }

  if (import.meta.main) {
    serve()
  }

  return {
    start() {
      serve()
      return this
    }
  }
})() as { start(): unknown }
