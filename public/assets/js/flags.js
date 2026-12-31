export default (() => {
  const state = {
    active: -1,
    entries: [],
    flags: Object.fromEntries(
      `
        auto=auto en=gb ru=ru uk=ua es=es it=it pt=pt fr=fr
        de=de nl=nl sv=se no-Bokmål=no no-Nynorsk=no da=dk is=is af=za
        pl=pl cs=cz sk=sk bg=bg sr=rs sr_latn=rs hr=hr bs=ba
        sl=si mk=mk hu=hu fi=fi et=ee ro=ro sq=al lt=lt
        lv=lv el=gr be=by ka=ge hy=am tr=tr az=az ku-Kurmanji=iq
        ku-Sorani=ir fa=ir he=il ar=sa ar-EG=eg ar-Levantine=lb ar-Gulf=ae ar-IQ=iq
        ar-MA=ma ar-DZ=dz ar-TN=tn ar-LY=ly ar-SD=sd ar-YE=ye ar-MR=mr am=et
        kk=kz ky=kg uz-Latn=uz uz-Latin-Russian=uz uz-Cyrl=uz tt=ru ba=ru tg=tj
        tk=tm mn=mn zh-Hans=cn zh-Hant=tw yue=hk ja=jp ja-Hira=jp ja-Kana=jp
        ko=kr vi=vn th=th lo=la km=kh my=mm id=id ms=my
        hi=in hi-Deva=in mr=in mr-Deva=in ur=pk bn=bd gu=in pa=in
        si=lk or=in as=in ta=in te=in kn=in ml=in
      `.trim().split(/\s+/).map((pair) => pair.split('='))
    ),
    menu: null,
    picker: null,
    preview: null,
    select: null,
    trigger: null,
    value: null
  }

  function choose(code) {
    const changed = state.select.value !== code
    state.select.value = code
    refresh()
    close()
    state.trigger.focus()
    if (changed) {
      state.select.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }
  function close() {
    state.menu.hidden = true
    state.trigger.setAttribute('aria-expanded', 'false')
    highlight(-1)
  }
  function encode(text) {
    return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
  }
  function flagFor(code) {
    return `/assets/flags/${state.flags[code] ?? 'auto'}.svg`
  }
  function highlight(index) {
    state.active = index
    state.entries.forEach((entry, position) => entry.classList.toggle('active', position === index))
    if (index >= 0) {
      state.entries[index].scrollIntoView({ block: 'nearest' })
    }
  }
  function move(step) {
    if (state.menu.hidden) {
      open()
      return
    }
    highlight((state.active + step + state.entries.length) % state.entries.length)
  }
  function open() {
    if (state.select.disabled || state.trigger.disabled) {
      return
    }
    state.menu.hidden = false
    state.trigger.setAttribute('aria-expanded', 'true')
    const index = state.entries.findIndex((entry) => entry.dataset.value === state.select.value)
    highlight(index < 0 ? 0 : index)
  }
  function refresh() {
    const option = state.select.options[state.select.selectedIndex] ?? state.select.options[0]
    if (!option) {
      return
    }
    state.preview.src = flagFor(option.value)
    const parts = splitLabel(option.textContent)
    state.value.textContent = parts.own ? `${parts.name} · ${parts.own}` : parts.name
    state.entries.forEach((entry) => {
      const on = entry.dataset.value === option.value
      entry.classList.toggle('on', on)
      entry.setAttribute('aria-selected', String(on))
    })
  }
  function splitLabel(label) {
    const parts = label.split(' · ')
    return { name: parts[0], own: parts[1] ?? '' }
  }
  function sync() {
    const disabled = state.select.disabled
    state.trigger.disabled = disabled
    state.picker.classList.toggle('is-disabled', disabled)
    if (disabled) {
      close()
    }
  }

  return {
    start() {
      state.picker = document.querySelector('#lang-picker')
      state.select = document.getElementById('lang')
      if (!state.picker || !state.select) {
        return this
      }
      state.picker.insertAdjacentHTML(
        'beforeend',
        `<button type="button" class="lang-trigger" id="lang-trigger" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="lang-label lang-value"><span class="lang-flag"><img alt="" width="20" height="15"></span><span class="lang-value" id="lang-value"></span><svg class="lang-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><div class="lang-menu" id="lang-menu" role="listbox" aria-labelledby="lang-label" hidden></div>`
      )
      state.trigger = state.picker.querySelector('#lang-trigger')
      state.preview = state.trigger.querySelector('.lang-flag img')
      state.value = state.trigger.querySelector('.lang-value')
      state.menu = state.picker.querySelector('#lang-menu')
      state.select.classList.add('lang-native')
      state.select.tabIndex = -1
      state.select.setAttribute('aria-hidden', 'true')
      state.menu.innerHTML = Array.from(state.select.options).map((option, index) => {
        const parts = splitLabel(option.textContent)
        const value = encode(option.value), icon = flagFor(option.value), name = encode(parts.name)
        const own = parts.own ? `<span class="lang-option-own">${encode(parts.own)}</span>` : ''
        return `<button type="button" class="lang-option" id="lang-option-${index}" role="option" tabindex="-1" data-value="${value}"><img alt="" width="20" height="15" loading="lazy" src="${icon}"><span class="lang-option-label"><span class="lang-option-name">${name}</span>${own}</span></button>`
      }).join('')
      state.entries = Array.from(state.menu.children)
      state.menu.addEventListener('click', (event) => {
        const button = event.target.closest('.lang-option')
        if (button) {
          choose(button.dataset.value)
        }
      })
      state.trigger.addEventListener('click', () => (state.menu.hidden ? open() : close()))
      state.trigger.addEventListener('keydown', (event) => {
        const key = event.key
        if (key === 'Tab') {
          close()
        } else if (key === 'Escape' && !state.menu.hidden) {
          event.preventDefault()
          close()
        } else if (key === 'ArrowDown' || key === 'ArrowUp') {
          event.preventDefault()
          state.menu.hidden ? open() : move(key === 'ArrowDown' ? 1 : -1)
        } else if (key === 'Home' || key === 'End') {
          if (!state.menu.hidden) {
            event.preventDefault()
            highlight(key === 'Home' ? 0 : state.entries.length - 1)
          }
        } else if (key === 'Enter' || key === ' ') {
          event.preventDefault()
          if (state.menu.hidden) {
            open()
          } else if (state.entries[state.active]) {
            choose(state.entries[state.active].dataset.value)
          }
        }
      })
      document.addEventListener('pointerdown', (event) => {
        if (!state.picker.contains(event.target)) {
          close()
        }
      })
      state.menu.addEventListener('pointerdown', (event) => event.preventDefault())
      state.select.addEventListener('change', refresh)
      new MutationObserver(sync).observe(state.select, {
        attributes: true,
        attributeFilter: ['disabled']
      })
      refresh()
      sync()
      return this
    }
  }
})().start()
