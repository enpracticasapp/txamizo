// Une la app con Supabase: entrada con código, datos compartidos, datos privados y fotos.
(() => {
  const cfg = window.TXA || {}, url = String(cfg.url || '').trim().replace(/\/+$/, ''), clave = String(cfg.clave || '').trim();
  let sb = null, yo = null, listo = false, tablas = { pub: new Map(), pri: new Map() }, oyentes = new Set(), ultima = 0, cargando = null;
  const error = (code, message) => Object.assign(new Error(message || code), { code });
  const cop = v => JSON.parse(JSON.stringify(v));
  const fallo = e => error(e?.code === '42501' || e?.code === '22023' || e?.code === '23514' ? 'invalid_argument' : 'unavailable', e?.message);

  // ---------- pantalla del código
  const caja = document.createElement('div');
  caja.innerHTML = `<style>#txa{position:fixed;inset:0;z-index:8;background:#07535c;color:#fff;display:grid;place-items:center;padding:24px;overflow:auto}#txa form{width:min(340px,100%);text-align:center}#txa img{width:220px;height:auto}#txa input{color:#273034;background:#fff;text-align:center;font-size:26px;letter-spacing:3px;text-transform:uppercase;min-height:60px;margin:12px 0}#txa button{width:100%;background:#c8401f;color:#fff;font-weight:600;min-height:54px;font-size:18px}#txa p{margin:12px 0 0}#txa h2{margin:14px 0 0}</style>
    <div id="txa" hidden><form><img src="logo.png" alt="El Txamizo"><h2 id="txat"></h2><div id="txac"><label for="txai">Tu código personal</label><input id="txai" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="XXXX-XXXX"><button>Entrar</button></div><p id="txam" role="alert"></p></form></div>`;
  document.body.append(caja);
  const q = i => document.getElementById(i), pinta = (t, m, campo) => { q('txa').hidden = false; q('txat').textContent = t; q('txam').textContent = m || ''; q('txac').hidden = !campo; };
  let entra; const dentro = new Promise(r => entra = r);
  const adelante = p => { yo = p; try { localStorage.setItem('txamizo-me', p.id); } catch {} q('txa').hidden = true; entra(); };

  q('txa').firstElementChild.onsubmit = async e => {
    e.preventDefault(); const b = e.target.querySelector('button'), c = q('txai').value.trim(); if (!c || b.disabled) return;
    b.disabled = true; q('txam').textContent = 'Comprobando…';
    try {
      const { data: s } = await sb.auth.getSession();
      if (!s?.session) { const { error: x } = await sb.auth.signInAnonymously(); if (x) throw x; }
      const { data, error: x } = await sb.rpc('entrar', { codigo: c }); if (x) throw x;
      if (data?.espera) q('txam').textContent = 'Demasiados intentos. Espera una hora y prueba otra vez.';
      else if (!data) q('txam').textContent = 'Ese código no vale. Revísalo o pídele uno nuevo a Raúl.';
      else { q('txai').value = ''; adelante(data); }
    } catch (x) { q('txam').textContent = /anonymous/i.test(x?.message || '') ? 'Falta activar las entradas anónimas en Supabase (paso 3 de la guía).' : 'No hay conexión con la base de datos. Prueba otra vez.'; }
    b.disabled = false;
  };

  async function arranca() {
    if (!url || !clave) return pinta('Falta un paso', 'Abre config.js y pega la URL y la clave de Supabase.');
    let secreta = clave.startsWith('sb_secret_'); try { secreta = secreta || JSON.parse(atob(clave.split('.')[1])).role === 'service_role'; } catch {}
    if (secreta) return pinta('¡Clave equivocada!', 'Has puesto la clave secreta. Quítala de config.js, cámbiala en Supabase y usa la que empieza por sb_publishable_.');
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) && !window.TXA_PRUEBA) return pinta('Revisa config.js', 'La URL tiene que ser como https://xxxx.supabase.co');
    sb = supabase.createClient(url, clave);
    const { data: s } = await sb.auth.getSession(); if (!s?.session) return pinta('Triatletas por el mundo', '', true);
    for (let i = 0; ; i++) {
      const { data, error: x } = await sb.rpc('quien');
      if (!x) return data ? adelante(data) : pinta('Triatletas por el mundo', 'Tu código ya no vale. Pídele uno nuevo a Raúl.', true);
      if (i === 2) { pinta('Sin conexión', 'Comprueba internet y vuelve a abrir la app.'); return; }
      await new Promise(r => setTimeout(r, 1500));
    }
  }

  // ---------- datos: se cargan enteros y luego llegan los cambios en directo
  const priv = p => p.startsWith('data/users/'), clavePri = p => p.split('/').slice(3).join('/');
  const col = p => p.split('/').slice(0, -1).join('/');
  async function todo(hacer) { const l = []; for (let d = 0; ; d += 500) { const { data, error: x } = await hacer().range(d, d + 499); if (x) throw x; l.push(...data); if (data.length < 500) return l; } }
  function carga() {
    return cargando ??= (async () => {
      const desde = (new Date().getFullYear() - 1) + '-01-01', t = Date.now();
      const [a, b, c] = await Promise.all([todo(() => sb.from('docs').select('path,data').neq('coll', 'acts').order('path')), todo(() => sb.from('docs').select('path,data').eq('coll', 'acts').gte('data->>date', desde).order('path')), todo(() => sb.from('privado').select('id,data').order('id'))]);
      tablas = { pub: new Map([...a, ...b].map(x => [x.path, x.data])), pri: new Map(c.map(x => ['data/users/' + yo.id + '/' + x.id, x.data])) }; ultima = t; listo = true; avisa();
    })().finally(() => cargando = null);
  }
  const refresca = () => { if (yo && Date.now() - ultima > 15000) carga().catch(() => {}); };
  let pend = 0; function avisa() { if (pend || !listo) return; pend = 1; queueMicrotask(() => { pend = 0; for (const o of [...oyentes]) o.pinta(); }); }
  const mapa = p => priv(p) ? tablas.pri : tablas.pub;
  const pon = (p, d) => { d === undefined ? mapa(p).delete(p) : mapa(p).set(p, d); avisa(); };
  function directo() {
    sb.channel('txamizo').on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, m => m.eventType === 'DELETE' ? m.old?.path && pon(m.old.path) : m.new?.path && pon(m.new.path, m.new.data)).subscribe(e => { if (e === 'SUBSCRIBED') refresca(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresca(); }); addEventListener('online', refresca); setInterval(() => { if (!document.hidden && Date.now() - ultima > 3e5) refresca(); }, 6e4);
  }
  async function escribe(p, d, orden) { const m = mapa(p), habia = m.has(p), antes = m.get(p); pon(p, d); try { const { data, error: x } = await orden(); if (x) throw x; return data; } catch (x) { pon(p, habia ? antes : undefined); throw fallo(x); } }
  const foto = (p, d) => ({ id: p.split('/').pop(), exists: d !== undefined, data: () => d, metadata: { fromCache: false, hasPendingWrites: false } });
  function oye(pinta1) { const o = { pinta: pinta1 }; oyentes.add(o); if (listo) queueMicrotask(pinta1); return () => oyentes.delete(o); }
  const doc = p => ({
    id: p.split('/').pop(), path: p,
    set(d) { d = cop(d); return escribe(p, d, () => priv(p) ? sb.from('privado').upsert({ persona: yo.id, id: clavePri(p), data: d }) : sb.from('docs').upsert({ path: p, coll: p.split('/')[0], data: d })).then(() => {}); },
    async update(c) { c = cop(c); const a = mapa(p).get(p); if (!a) throw error('invalid_argument'); const ok = await escribe(p, { ...a, ...c, ...(a.going && c.going ? { going: { ...a.going, ...c.going } } : {}) }, () => sb.rpc('mezclar', { ruta: p, cambio: c })); if (ok === false) { carga().catch(() => {}); throw error('invalid_argument'); } },
    async delete() { if (!mapa(p).has(p)) return; const r = await escribe(p, undefined, () => priv(p) ? sb.from('privado').delete().eq('id', clavePri(p)).select('id') : sb.from('docs').delete().eq('path', p).select('path')); if (!r?.length) { carga().catch(() => {}); throw error('invalid_argument'); } },
    onSnapshot(n) { let u = {}; return oye(() => { const d = mapa(p).get(p); if (d !== u) { u = d; n(foto(p, d)); } }); }
  });
  const consulta = (c, w = [], o = null, l = 1e5) => ({
    where: (f, op, v) => consulta(c, [...w, [f, op, v]], o, l), orderBy: (f, d) => consulta(c, w, [f, d === 'desc' ? -1 : 1], l), limit: n => consulta(c, w, o, n),
    doc: id => doc(c + '/' + (id || crypto.randomUUID().replace(/-/g, ''))),
    onSnapshot(n) { let u = null; return oye(() => {
      let r = [...(priv(c + '/') ? tablas.pri : tablas.pub)].filter(([p, d]) => col(p) === c && w.every(([f, op, v]) => op === '>=' ? d[f] >= v : op === '<=' ? d[f] <= v : d[f] === v)); if (o) r.sort((a, b) => (a[1][o[0]] < b[1][o[0]] ? -1 : a[1][o[0]] > b[1][o[0]] ? 1 : 0) * o[1]); r = r.slice(0, l);
      if (u && u.length === r.length && r.every((x, i) => x[0] === u[i][0] && x[1] === u[i][1])) return; u = r; n({ docs: r.map(([p, d]) => foto(p, d)), size: r.length, empty: !r.length, metadata: { fromCache: false } });
    }); }
  });
  const fotos = {
    async upload(b) { const id = crypto.randomUUID(), { error: x } = await sb.storage.from('fotos').upload(id, b, { contentType: b.type || 'image/jpeg', cacheControl: '86400' }); if (x) throw fallo(x); return { id }; },
    async list() { const { data, error: x } = await sb.storage.from('fotos').list('', { limit: 1000, sortBy: { column: 'created_at', order: 'asc' } }); if (x) throw fallo(x); return { assets: data.map(f => ({ id: f.name, createdAt: f.created_at, contentType: f.metadata?.mimetype })) }; },
    async delete(id) { const { error: x } = await sb.storage.from('fotos').remove([id]); if (x) throw fallo(x); return { deleted: true }; }
  };
  const descargas = { async save({ filename, data }) { const f = new File([data], filename, { type: data.type }); if (navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] }); const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); } };
  let bd; const cosas = { db: () => bd ??= carga().then(() => { directo(); return { doc, collection: c => consulta(c) }; }), assets: () => fotos, downloads: () => descargas, user: () => ({ id: async () => yo.id }) };
  window.claude = { use: async n => { await dentro; return cosas[n]?.() ?? null; } };
  window.NUBE = {
    fotos: url + '/storage/v1/object/public/fotos/', yo: () => yo?.id || '', admin: () => !!yo?.admin,
    async alta(nombre) { const { data, error: x } = await sb.rpc('alta', { nombre }); if (x) throw fallo(x); await carga(); return data.codigo; },
    async codigo(id) { const { data, error: x } = await sb.rpc('dar_codigo', { quien_es: id }); if (x) throw fallo(x); return data; },
    async salir() { try { await sb.auth.signOut({ scope: 'local' }); } catch {} try { localStorage.removeItem('txamizo-me'); localStorage.removeItem('txamizo-ses'); } catch {} location.reload(); }
  };
  arranca().catch(() => pinta('Sin conexión', 'Comprueba internet y vuelve a abrir la app.'));
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
