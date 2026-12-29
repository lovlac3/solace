(function (D) {
  var up = function (m) { parent.postMessage(Object.assign({ from: 'preview', run: D.run }, m), '*') }
  var names = {}
  var bytes = function (f) {
    if (f.t !== undefined) return new TextEncoder().encode(f.t)
    var s = atob(f.b), a = new Uint8Array(s.length)
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i)
    return a
  }
  var find = function (u) {
    u = String(u)
    if (/^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(u)) return null
    u = u.split(/[?#]/)[0]
    var out = u[0] === '/' ? [] : D.dir.split('/').filter(Boolean)
    u.split('/').forEach(function (p) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p) })
    var path = out.join('/')
    try { path = D.files[path] ? path : decodeURIComponent(path) } catch (e) {}
    return D.files[path] ? path : null
  }
  var link = function (u) {
    var p = u == null ? null : find(u)
    if (!p) return u
    return names[p] || (names[p] = URL.createObjectURL(new Blob([bytes(D.files[p])], { type: D.files[p].m })))
  }

  var beat = Date.now(), ticks = 0
  setInterval(function () { beat = Date.now() }, 500)
  Object.defineProperty(window, '__tick', { value: function () {
    if (!(++ticks & 1023) && Date.now() - beat > 8000) { beat = Date.now(); var e = new Error('stopped a loop that ran for 8 seconds without a break. settings can turn this off'); e.loop = true; throw e }
  } })

  // ---- console
  var show = function (v, d, seen) {
    if (typeof v === 'string') return d ? JSON.stringify(v) : v
    if (typeof v === 'function') return 'ƒ ' + (v.name || '') + '()'
    if (typeof v === 'bigint') return v + 'n'
    if (v === null || typeof v !== 'object') return Object.is(v, -0) ? '-0' : String(v)
    try {
      if (v instanceof Error) return (v.stack && v.stack.indexOf(v.message) >= 0 ? v.stack : v.name + ': ' + v.message)
      if (v instanceof Element) return '<' + v.tagName.toLowerCase() + (v.id ? '#' + v.id : '') + (typeof v.className === 'string' && v.className ? '.' + v.className.trim().replace(/\s+/g, '.') : '') + '>'
      if (v instanceof Date) return isNaN(v) ? 'Invalid Date' : v.toISOString()
      if (v instanceof RegExp) return String(v)
      if (seen.indexOf(v) >= 0) return '[circular]'
      if (d > 3) return Array.isArray(v) ? '[…]' : '{…}'
      seen = seen.concat([v])
      var it = function (x) { return show(x, d + 1, seen) }
      if (v instanceof Map) return 'Map(' + v.size + ') {' + Array.from(v).slice(0, 50).map(function (e) { return it(e[0]) + ' => ' + it(e[1]) }).join(', ') + '}'
      if (v instanceof Set) return 'Set(' + v.size + ') {' + Array.from(v).slice(0, 50).map(it).join(', ') + '}'
      if (Array.isArray(v) || ArrayBuffer.isView(v) && v.length !== undefined) return (Array.isArray(v) ? '' : v.constructor.name) + '[' + Array.from(v.slice(0, 100)).map(it).join(', ') + (v.length > 100 ? ', … ' + (v.length - 100) + ' more' : '') + ']'
      var k = Object.keys(v), n = v.constructor && v.constructor !== Object ? v.constructor.name + ' ' : ''
      return n + '{' + k.slice(0, 50).map(function (x) { return x + ': ' + it(v[x]) }).join(', ') + (k.length > 50 ? ', …' : '') + '}'
    } catch (e) { return Object.prototype.toString.call(v) }
  }
  var queue = [], sent = 0, at = 0, dropped = 0, counts = {}, timers = {}
  var flush = function () {
    if (dropped) { queue.push({ level: 'warn', text: dropped + ' messages skipped, too many at once' }); dropped = 0 }
    if (queue.length) up({ kind: 'log', items: queue.splice(0) })
  }
  var add = function (level, text, src, line) {
    var now = Date.now()
    if (now - at > 100) { at = now; sent = 0; setTimeout(flush, 0); setTimeout(flush, 110) }
    if (++sent > 200) { dropped++; return false }
    queue.push({ level: level, text: text.length > 10000 ? text.slice(0, 10000) + '…' : text, src: src, line: line })
    return true
  }
  var fmt = function (a) {
    a = Array.from(a)
    if (typeof a[0] === 'string' && /%[sdifoOc]/.test(a[0])) {
      var f = a.shift()
      a.unshift(f.replace(/%([sdifoOc%])/g, function (m, c) { return c === '%' ? '%' : !a.length ? m : c === 'c' ? (a.shift(), '') : c === 'd' || c === 'i' ? parseInt(a.shift()) : c === 'f' ? parseFloat(a.shift()) : show(a.shift(), 0, []) }))
    }
    return a.map(function (v) { return show(v, 0, []) }).join(' ')
  }
  ;['log', 'info', 'warn', 'error', 'debug'].forEach(function (k) {
    var old = console[k]
    console[k] = function () { if (add(k === 'debug' ? 'log' : k, fmt(arguments))) old.apply(console, arguments) }
  })
  console.dir = console.log; console.group = console.log; console.groupCollapsed = console.log
  console.table = function (v) { console.log(v) }
  console.trace = function () { console.log.apply(console, arguments) }
  console.assert = function (ok) { if (!ok) add('error', 'assertion failed: ' + fmt([].slice.call(arguments, 1))) }
  console.count = function (l) { l = l || 'default'; counts[l] = (counts[l] || 0) + 1; console.log(l + ': ' + counts[l]) }
  console.time = function (l) { timers[l || 'default'] = performance.now() }
  console.timeEnd = console.timeLog = function (l) { l = l || 'default'; if (l in timers) console.log(l + ': ' + (performance.now() - timers[l]).toFixed(2) + 'ms') }
  console.clear = function () { queue = []; up({ kind: 'clear' }) }
  var file = function (s) { return !s || s === 'about:srcdoc' ? D.page : s.replace(/^proj:\//, '') }
  addEventListener('error', function (e) {
    var t = e.target
    if (t && t !== window && t.tagName) {
      var u = t.getAttribute('src') || t.getAttribute('href') || ''
      return add('error', "couldn't load " + (t.dataset && t.dataset.was || (u.slice(0, 5) === 'data:' ? t.tagName.toLowerCase() : u)))
    }
    if (e.error && e.error.loop) {
      // thrown by the guard, so point at the loop that called it
      var w = /(?:\(|at )([^()\s]+):(\d+):\d+\)?$/.exec((e.error.stack || '').split('\n')[2] || '')
      if (w) return add('error', e.error.message, file(w[1]), +w[2])
    }
    add('error', e.error ? (e.error.name || 'Error') + ': ' + (e.error.message !== undefined ? e.error.message : show(e.error, 0, [])) : e.message, file(e.filename), e.lineno)
  }, true)
  addEventListener('unhandledrejection', function (e) {
    var r = e.reason, m = r && r.stack && /(?:\(|at )(?:proj:\/)?([^()\s:]+):(\d+):\d+\)?/.exec(r.stack)
    add('error', 'unhandled promise: ' + (r instanceof Error ? r.name + ': ' + r.message : show(r, 0, [])), m ? file(m[1] === 'about' ? '' : m[1]) : undefined, m ? +m[2] : undefined)
  })

  // ---- project files behind the usual apis
  var oldFetch = window.fetch
  window.fetch = function (u, o) {
    var raw = u && u.url !== undefined ? u.url : u, p = find(raw)
    if (p) return Promise.resolve(new Response(new Blob([bytes(D.files[p])], { type: D.files[p].m }), { status: 200 }))
    if (!/^([a-z][a-z\d+.-]*:|\/\/)/i.test(String(raw))) { add('error', "no file called " + raw); return Promise.resolve(new Response('not found', { status: 404, statusText: 'Not Found' })) }
    return oldFetch.call(window, u, o)
  }
  var xo = XMLHttpRequest.prototype.open
  XMLHttpRequest.prototype.open = function (m, u) { var a = [].slice.call(arguments); a[1] = link(u); return xo.apply(this, a) }
  var wrap = function (C, k) {
    var d = C && Object.getOwnPropertyDescriptor(C.prototype, k)
    if (d && d.set) Object.defineProperty(C.prototype, k, { configurable: true, enumerable: true, get: d.get, set: function (v) { this.dataset && (this.dataset.was = v); d.set.call(this, link(v)) } })
  }
  wrap(HTMLImageElement, 'src'); wrap(HTMLMediaElement, 'src'); wrap(HTMLSourceElement, 'src'); wrap(HTMLScriptElement, 'src'); wrap(HTMLLinkElement, 'href'); wrap(HTMLIFrameElement, 'src')
  var sa = Element.prototype.setAttribute
  Element.prototype.setAttribute = function (k, v) { return sa.call(this, k, /^(src|poster)$/i.test(k) || (/^href$/i.test(k) && this.tagName === 'LINK') ? link(v) : v) }
  var A = window.Audio
  window.Audio = function (u) { return u === undefined ? new A() : new A(link(u)) }
  window.Audio.prototype = A.prototype
  if (window.Worker) { var W = window.Worker; window.Worker = function (u, o) { return new W(link(u), o) }; window.Worker.prototype = W.prototype }
  if (window.FontFace) { var F = window.FontFace; window.FontFace = function (n, s, o) { return new F(n, typeof s === 'string' ? s.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/g, function (m, q, u) { return 'url("' + link(u) + '")' }) : s, o) }; window.FontFace.prototype = F.prototype }

  // ---- storage, since a sandboxed page has none of its own
  var box = function (data, save) {
    var api = {
      getItem: function (k) { k = String(k); return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null },
      setItem: function (k, v) { data[String(k)] = String(v); save(data) },
      removeItem: function (k) { delete data[String(k)]; save(data) },
      clear: function () { for (var k in data) delete data[k]; save(data) },
      key: function (i) { var k = Object.keys(data); return i < k.length ? k[i] : null }
    }
    return new Proxy(data, {
      get: function (t, k) { return k === 'length' ? Object.keys(t).length : typeof k === 'string' && Object.prototype.hasOwnProperty.call(api, k) ? api[k] : Object.prototype.hasOwnProperty.call(t, k) ? t[k] : undefined },
      set: function (t, k, v) { api.setItem(k, v); return true },
      deleteProperty: function (t, k) { api.removeItem(k); return true }
    })
  }
  var st, keep = function (d) { clearTimeout(st); st = setTimeout(function () { up({ kind: 'store', data: Object.assign({}, d) }) }, 50) }
  Object.defineProperty(window, 'localStorage', { configurable: true, value: box(Object.assign({}, D.store), keep) })
  Object.defineProperty(window, 'sessionStorage', { configurable: true, value: box({}, function () {}) })

  addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]')
    if (!a || e.defaultPrevented) return
    var u = a.getAttribute('href')
    if (u[0] === '#') { e.preventDefault(); var t = document.getElementById(u.slice(1)); t ? t.scrollIntoView() : u === '#' && scrollTo(0, 0); return }
    var p = find(u) || find(u.replace(/\/?$/, '/index.html'))
    if (p) { e.preventDefault(); up({ kind: 'go', page: p }) } else if (!/^[a-z]+:/i.test(u)) { e.preventDefault(); add('error', 'no page called ' + u) } else if (/^https?:/i.test(u)) a.target = '_blank'
  })
})
