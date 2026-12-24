
{
  const $ = id => document.getElementById(id);
  const CHAVE = 'zenite-voo-planos-v1', RASC = 'zenite-voo-rascunho-v1';
  const MAX_ARQ = 15 * 1024 * 1024, MAX_KML = 20 * 1024 * 1024, MAX_PTS = 2000, MAX_LIDO = 20000;
  const fmt = (n, d = 0) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const ler = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

  /* ---------- estado ---------- */
  let plano = { id: novoId(), nome: '', area: [], salvoUmaVez: false };
  let resultado = null, desenhando = false;
  const campos = ['tipo', 'camera', 'altura', 'sobreFrontal', 'sobreLateral', 'velocidade', 'direcao', 'bateriaRTH', 'perdaSinal'];
  // Tipos de voo: cada um tem a sua seção de configurações (data-config-tipo) e o seu cálculo. Por enquanto só a grade.
  const TIPOS = { grade: { nome: 'Mapeamento em grade', planejar: p => Missao.planejar(p) } };
  const tipoOk = t => Object.prototype.hasOwnProperty.call(TIPOS, t);   // só tipos da lista (nada de 'constructor' vindo de arquivo)

  /* ---------- mapa ---------- */
  const mapa = L.map('mapa', { zoomControl: true, attributionControl: true }).setView([-9.39, -40.5], 11);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 20, maxNativeZoom: 19, attribution: 'Imagens © Esri, Maxar, Earthstar Geographics'
  }).addTo(mapa);
  const gArea = L.layerGroup().addTo(mapa), gRota = L.layerGroup().addTo(mapa), gFotos = L.layerGroup().addTo(mapa), gVert = L.layerGroup().addTo(mapa);
  const icVert = L.divIcon({ className: '', html: '<div class="vert"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });

  function desenharArea() {
    gArea.clearLayers(); gVert.clearLayers();
    if (plano.area.length >= 2) {
      const ll = plano.area.map(p => [p[1], p[0]]);
      (plano.area.length >= 3 ? L.polygon(ll, { color: '#fff', weight: 2, fillColor: '#fff', fillOpacity: .12, interactive: false }) : L.polyline(ll, { color: '#fff', weight: 2, dashArray: '6 6', interactive: false })).addTo(gArea);
    }
    if (desenhando) plano.area.forEach((p, i) => {
      const m = L.marker([p[1], p[0]], { icon: icVert, draggable: true, keyboard: false, title: 'Ponto ' + (i + 1) }).addTo(gVert);
      m.on('drag', e => { const q = e.target.getLatLng(); plano.area[i] = [q.lng, q.lat]; desenharArea(); });
      m.on('dragend', () => { recalcular(); });
    });
  }
  function desenharRota() {
    gRota.clearLayers(); gFotos.clearLayers();
    if (!resultado || resultado.erro) return;
    const pts = [];
    resultado.linhas.forEach(l => { pts.push([l.inicio[1], l.inicio[0]], [l.fim[1], l.fim[0]]); });
    L.polyline(pts, { color: '#BDF224', weight: 3, opacity: .95, interactive: false }).addTo(gRota);
    const ini = resultado.linhas[0].inicio;
    L.marker([ini[1], ini[0]], { icon: L.divIcon({ className: '', html: '<span class="ini">Início</span>', iconSize: [0, 0] }), interactive: false }).addTo(gRota);
    if ($('verFotos').getAttribute('aria-checked') === 'true' && resultado.nFotos <= 4000) {
      resultado.linhas.forEach(l => l.fotos.forEach(f => L.circleMarker([f[1], f[0]], { radius: 2.5, color: '#fff', weight: 1, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(gFotos)));
    }
  }

  mapa.on('click', e => {
    if (!desenhando) return;
    if (plano.area.length >= MAX_PTS) return;
    plano.area.push([e.latlng.lng, e.latlng.lat]);
    desenharArea(); recalcular();
  });

  /* ---------- onde estou: ponto azul, botão no mapa e centralização do plano novo ---------- */
  let pontoAzul = null, circulo = null, espera = null, mexeu = false, vistoEm = 0;
  const emVoo = () => document.body.classList.contains('em-voo');
  const SEM_POSICAO = 'Não consegui achar a sua posição. Ligue a localização do celular e toque de novo no botão do mapa.';
  const icEu = L.divIcon({ className: '', html: '<div class="eu"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });
  ['dragstart', 'click'].forEach(ev => mapa.on(ev, () => { mexeu = true; }));
  mapa.zoomControl.getContainer().addEventListener('click', () => { mexeu = true; });
  mapa.getContainer().addEventListener('wheel', () => { mexeu = true; }, { passive: true });
  mapa.getContainer().addEventListener('touchstart', e => { if (e.touches.length > 1) mexeu = true; }, { passive: true });   // pinça para dar zoom
  const btEu = L.control({ position: 'topright' });
  btEu.onAdd = () => {
    const b = document.createElement('button'); b.type = 'button'; b.id = 'bEu'; b.className = 'btn m-ripple'; b.dataset.haptic = 'leve'; b.title = 'Onde estou'; b.setAttribute('aria-label', 'Centralizar o mapa onde estou');
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>';
    L.DomEvent.disableClickPropagation(b); b.addEventListener('click', () => irParaMim(true)); return b;
  };
  btEu.addTo(mapa);
  function fimEspera() { if (espera) clearTimeout(espera.prazo); espera = null; $('bEu').classList.remove('carregando'); }
  function erroPosicao(txt) { const p = espera && espera.pedido; fimEspera(); if (p) { $('stArea').textContent = txt; Motion.erro($('bEu')); } }
  /** Chega do app (ZVClima.posicao) ou do navegador. precisao em metros. */
  function aoPosicao(lat, lon, precisao, idadeMs) {
    if (!isFinite(lat) || !isFinite(lon) || lat == null || lon == null) { erroPosicao(SEM_POSICAO); return; }
    if (idadeMs > 90000) { if (espera && window.AndroidBridge && AndroidBridge.pedirPosicaoMapa) AndroidBridge.pedirPosicaoMapa(); return; }   // veio velha, da aba Clima: o mapa pede outra
    vistoEm = Date.now();
    const ll = [lat, lon], r = precisao > 0 ? Math.min(precisao, 5000) : 0;
    if (!pontoAzul) {
      circulo = L.circle(ll, { radius: r, color: '#1A73E8', weight: 1, fillColor: '#1A73E8', fillOpacity: .15, interactive: false }).addTo(mapa);
      pontoAzul = L.marker(ll, { icon: icEu, interactive: false, keyboard: false, alt: 'Você está aqui' }).addTo(mapa);
    } else { pontoAzul.setLatLng(ll); circulo.setLatLng(ll).setRadius(r); }
    pontoAzul.setOpacity(1);
    const e = espera; if (!e) return;
    fimEspera(); if (e.voo !== emVoo()) return;   // mudou de tela enquanto esperava
    // sozinho, só centraliza se ainda não há área e a pessoa não mexeu no mapa enquanto esperava
    if (e.pedido || (!plano.area.length && !mexeu && !e.voo)) mapa.setView(ll, r > 500 ? 14 : 17, { animate: !matchMedia('(prefers-reduced-motion:reduce)').matches });
  }
  /** pedido = a pessoa tocou no botão (mostra erro e pede permissão); sem isso é silencioso. */
  function irParaMim(pedido) {
    const B = window.AndroidBridge, noApp = !!(B && B.pedirPosicaoMapa);
    fimEspera(); if (!pedido) mexeu = false;
    if (noApp && emVoo() && !B.temLocalizacao()) { Motion.wiggle($('bEu')); return; }   // nunca abre a pergunta do Android por cima dos comandos de voo
    const novo = espera = { pedido, voo: emVoo(), prazo: setTimeout(() => { if (espera === novo) erroPosicao(noApp && !B.temLocalizacao() ? 'Falta a permissão de localização precisa. Libere em Configurações do Android, Apps, Zenite Voo, Permissões.' : SEM_POSICAO); }, noApp && !B.temLocalizacao() ? 20000 : 45000) };
    if (pedido) $('bEu').classList.add('carregando');
    if (noApp) {
      if (B.temLocalizacao()) { B.pedirPosicaoMapa(); return; }
      if (!pedido) { fimEspera(); return; }
      B.pedirLocalizacao(true);
      const t = setInterval(() => { if (espera !== novo) clearInterval(t); else if (B.temLocalizacao()) { clearInterval(t); B.pedirPosicaoMapa(); } }, 700);
      return;
    }
    if (!navigator.geolocation) { erroPosicao('Este navegador não informa a posição.'); return; }
    const pedir = () => navigator.geolocation.getCurrentPosition(p => { if (espera === novo) aoPosicao(p.coords.latitude, p.coords.longitude, p.coords.accuracy); },
      () => { if (espera === novo) erroPosicao('O navegador não liberou a posição. Permita a localização para este site e tente de novo.'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 120000 });
    if (pedido) { pedir(); return; }
    // no navegador, sozinho só se a permissão já foi dada (não abre pergunta sem a pessoa tocar)
    if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: 'geolocation' }).then(s => { if (espera === novo) { if (s.state === 'granted') pedir(); else fimEspera(); } }, () => { if (espera === novo) fimEspera(); });
    else fimEspera();
  }

  setInterval(() => { if (pontoAzul && Date.now() - vistoEm > 120000) pontoAzul.setOpacity(.45); }, 15000);   // posição antiga fica apagada

  function modoDesenho(on) {
    desenhando = on;
    const b = $('bDesenhar');
    b.setAttribute('aria-pressed', String(on));
    b.querySelector('span').textContent = on ? 'Concluir' : (plano.area.length ? 'Editar' : 'Desenhar');
    b.classList.toggle('forte', on);
    $('bDesfazer').disabled = !on || !plano.area.length;
    mapa.getContainer().style.cursor = on ? 'crosshair' : '';
    if (on) $('stArea').textContent = 'Toque no mapa para marcar cada canto da área. Arraste os pontos brancos para ajustar.';
    desenharArea(); atualizarStatusArea();
  }
  $('bDesenhar').addEventListener('click', () => modoDesenho(!desenhando));
  $('bDesfazer').addEventListener('click', () => { plano.area.pop(); desenharArea(); recalcular(); $('bDesfazer').disabled = !plano.area.length; });

  /* ---------- parâmetros ---------- */
  function sw(el, v) { if (v !== undefined) el.setAttribute('aria-checked', String(!!v)); return el.getAttribute('aria-checked') === 'true'; }
  ['autoDir', 'verFotos'].forEach(id => {
    const el = $(id);
    // O motion.js já troca o estado no clique e avisa com o evento 'change' (antes trocava duas vezes e voltava).
    el.addEventListener('change', () => aoMudarSwitch(id));
    el.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); el.click(); } });
  });
  function aoMudarSwitch(id) {
    if (id === 'autoDir') { $('campoDir').hidden = sw($('autoDir')); recalcular(); }
    else desenharRota();
  }
  function lerParams() {
    const p = {};
    campos.forEach(c => { p[c] = $(c).value; });
    ['altura', 'sobreFrontal', 'sobreLateral', 'velocidade', 'direcao', 'bateriaRTH'].forEach(c => { p[c] = Number(p[c]); });
    if (!tipoOk(p.tipo)) p.tipo = 'grade';
    if (sw($('autoDir'))) p.direcao = null;
    return p;
  }
  function aplicarParams(p) {
    if (!p) return;
    campos.forEach(c => {
      if (p[c] === undefined) return;
      if (c === 'tipo') { escolherTipo(tipoOk(p.tipo) ? p.tipo : 'grade', false); return; }
      if (c === 'direcao') { sw($('autoDir'), p.direcao == null); $('campoDir').hidden = p.direcao == null; if (p.direcao != null) $('direcao').value = p.direcao; return; }
      const el = $(c);
      if (el.tagName === 'SELECT') { if ([...el.options].some(o => o.value === String(p[c]))) el.value = String(p[c]); }
      else el.value = p[c];
    });
  }
  function rotulos() {
    $('oAltura').textContent = $('altura').value + ' m';
    $('oFrontal').textContent = $('sobreFrontal').value + '%';
    $('oLateral').textContent = $('sobreLateral').value + '%';
    $('oVel').textContent = fmt($('velocidade').value, 1) + ' m/s';
    $('oDir').textContent = $('direcao').value + '°';
    $('oRth').textContent = $('bateriaRTH').value + '%';
  }
  campos.forEach(c => $(c).addEventListener('input', () => { rotulos(); agendar(); }));
  function escolherTipo(t, recalc) {
    if (!tipoOk(t)) t = 'grade';
    $('tipo').value = t;
    document.querySelectorAll('#tipos [role=radio]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.tipo === t)));
    document.querySelectorAll('[data-config-tipo]').forEach(s => { s.hidden = s.dataset.configTipo !== t; });
    if (recalc) recalcular();
  }
  document.querySelectorAll('#tipos [role=radio]').forEach(b => b.addEventListener('click', () => escolherTipo(b.dataset.tipo, true)));
  $('nome').addEventListener('input', () => { plano.nome = $('nome').value.slice(0, 80); guardarRascunho(); });

  let tmr = null;
  function agendar() { clearTimeout(tmr); tmr = setTimeout(recalcular, 60); }

  /* ---------- cálculo ---------- */
  function atualizarStatusArea() {
    if (desenhando) return;
    const n = plano.area.length;
    $('stArea').textContent = n >= 3 ? (resultado && !resultado.erro ? fmt(resultado.areaHa, 2) + ' ha · ' : '') + n + ' pontos no contorno. Toque em Editar para ajustar.'
      : 'Importe o KML da área (Google Maps, Google Earth ou Drone Harmony) ou toque em Desenhar e marque os cantos no mapa.';
  }
  function recalcular() {
    const p = lerParams();
    resultado = plano.area.length >= 3 ? TIPOS[p.tipo].planejar(Object.assign({ area: plano.area }, p)) : null;
    desenharRota(); mostrarResultado(); atualizarStatusArea(); guardarRascunho();
    const ok = !!(resultado && !resultado.erro);
    ['bSalvar', 'bKml', 'bJson', 'bLitchiCsv', 'bLitchiKml'].forEach(id => { $(id).disabled = !ok; });
    if (desenhando) $('bDesfazer').disabled = !plano.area.length;
  }
  function mostrarResultado() {
    const box = $('res');
    box.textContent = '';
    if (!resultado) {
      const p = document.createElement('p'); p.className = 'vazio'; p.textContent = 'Sem área ainda. Comece por uma destas opções:'; box.append(p);
      const d = document.createElement('div'); d.className = 'dupla acoes-vazio';
      const bi = document.createElement('button'); bi.type = 'button'; bi.className = 'btn forte m-ripple'; bi.dataset.haptic = 'leve'; bi.textContent = 'Importar KML';
      bi.addEventListener('click', abrirArquivo);
      const bd = document.createElement('button'); bd.type = 'button'; bd.className = 'btn claro m-ripple'; bd.dataset.haptic = 'leve'; bd.textContent = 'Desenhar no mapa';
      bd.addEventListener('click', () => { modoDesenho(true); $('mapa').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      d.append(bi, bd); box.append(d); return;
    }
    if (resultado.erro) { const p = document.createElement('p'); p.className = 'vazio'; p.textContent = resultado.erro; box.append(p); return; }
    const r = resultado, min = Math.ceil(r.tempoS / 60);
    const nums = [
      [fmt(r.areaHa, 1), 'hectares'], [fmt(r.nFotos), 'fotos'], [fmt(r.gsdCm, 1) + ' cm', 'pixel no chão'],
      [fmt(r.nLinhas), r.nLinhas === 1 ? 'linha' : 'linhas'], [min + ' min', 'de voo (estimado)'], [fmt(r.baterias), r.baterias === 1 ? 'bateria' : 'baterias', true]
    ];
    const g = document.createElement('div'); g.className = 'numeros';
    nums.forEach(([v, t, d]) => { const c = document.createElement('div'); if (d) c.className = 'dest'; const b = document.createElement('b'); b.textContent = v; const s = document.createElement('span'); s.textContent = t; c.append(b, s); g.append(c); });
    box.append(g);
    const det = [
      ['Distância entre linhas', fmt(r.espacamento, 1) + ' m'],
      ['Distância entre fotos', fmt(r.passoFoto, 1) + ' m'],
      ['Tempo entre fotos', fmt(r.intervalo, 1) + ' s'],
      ['Sobreposição real (frontal / lateral)', fmt(r.sobreFrontalReal * 100) + '% / ' + fmt(r.sobreLateralReal * 100) + '%'],
      ['Faixa de cada foto no chão', fmt(r.largura) + ' × ' + fmt(r.comprimento) + ' m'],
      ['Rumo das linhas', fmt(r.direcaoGraus) + '°'],
      ['Distância total', fmt(r.distancia / 1000, 2) + ' km'],
      ['Velocidade máxima para essa sobreposição', fmt(r.velocidadeMax, 1) + ' m/s']
    ];
    const ul = document.createElement('ul'); ul.className = 'detalhes';
    det.forEach(([a, b]) => { const li = document.createElement('li'); const s = document.createElement('span'); s.textContent = a; const v = document.createElement('b'); v.textContent = b; li.append(s, v); ul.append(li); });
    box.append(ul);
    if (r.avisos.length) {
      const av = document.createElement('ul'); av.className = 'avisos';
      r.avisos.forEach(t => { const li = document.createElement('li'); li.textContent = t; av.append(li); });
      box.append(av);
    }
  }

  /* ---------- importar ---------- */
  const abrirArquivo = () => $('arquivo').click();
  $('bImportar').addEventListener('click', abrirArquivo);
  $('nImportar').addEventListener('click', abrirArquivo);
  $('arquivo').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    const erro = msg => { carregando(false); $('stArea').textContent = msg; Motion.erro($('bImportar')); };
    if (f.size > MAX_ARQ) return erro('Arquivo grande demais (máximo 15 MB).');
    carregando(true);
    const nomeArq = f.name.toLowerCase();
    try {
      if (nomeArq.endsWith('.json')) return importarPlano(JSON.parse(await f.text()), erro);
      let texto;
      if (nomeArq.endsWith('.kmz')) {
        const zip = await JSZip.loadAsync(await f.arrayBuffer());
        const k = Object.values(zip.files).find(z => !z.dir && /\.kml$/i.test(z.name));
        if (!k) return erro('Não encontrei um KML dentro desse KMZ.');
        const declarado = k._data && k._data.uncompressedSize;
        if (!(declarado >= 0) || declarado > MAX_KML) return erro('O KML dentro desse KMZ é grande demais (máximo 20 MB).');
        texto = await new Promise((ok, falha) => {
          let tam = 0; const partes = [];
          const st = k.internalStream('uint8array');
          st.on('data', d => { tam += d.length; if (tam > MAX_KML) { st.pause(); falha(new Error('grande')); } else partes.push(d); })
            .on('error', falha).on('end', () => ok(new TextDecoder().decode(concat(partes)))).resume();
        });
      } else texto = await f.text();
      const r = Missao.lerKML(texto);
      if (r.erro) return erro(r.erro);
      carregando(false);
      novoPlano(false);
      if (r.area.length > MAX_LIDO) return erro('Contorno com ' + r.area.length + ' pontos: grande demais. Simplifique no QGIS antes de importar.');
      plano.area = r.area;
      if (r.nome && !$('nome').value) { $('nome').value = r.nome; plano.nome = r.nome; }
      modoDesenho(false); recalcular(); enquadrar();
      Motion.highlight($('stArea'));
      if (r.nPoligonos > 1) $('stArea').textContent = 'O arquivo tinha ' + r.nPoligonos + ' polígonos; usei o maior. Para os outros, crie planos separados.';
      if (r.origem === 'contorno') $('stArea').textContent = 'O arquivo não tinha polígono (missão do Drone Harmony?). Usei o contorno dos pontos; confira a área e ajuste em Editar.';
    } catch (err) { erro('Não consegui ler esse arquivo. Confira se é um KML, KMZ ou plano da Zenite.'); }
  });
  function carregando(on) {
    $('bImportar').classList.toggle('carregando', on); $('bImportar').setAttribute('aria-busy', String(on));
    if (on) $('stArea').textContent = 'Lendo o arquivo…';
  }
  function concat(partes) { const n = partes.reduce((a, p) => a + p.length, 0), u = new Uint8Array(n); let o = 0; partes.forEach(p => { u.set(p, o); o += p.length; }); return u; }
  function enquadrar() { if (plano.area.length) mapa.fitBounds(L.latLngBounds(plano.area.map(p => [p[1], p[0]])), { padding: [30, 30], maxZoom: 18 }); }

  function validarPlano(o) {
    if (!o || o.formato !== 'zenite-voo-plano' || !Array.isArray(o.area)) return null;
    if (o.area.length > MAX_LIDO) return null;
    const area = o.area.map(p => [Number(p && p[0]), Number(p && p[1])]).filter(p => isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90);
    if (area.length < 3) return null;
    const par = o.parametros && typeof o.parametros === 'object' ? o.parametros : {};
    const limpo = {};
    campos.forEach(c => { if (par[c] !== undefined) limpo[c] = (c === 'camera' || c === 'perdaSinal' || c === 'tipo') ? String(par[c]).slice(0, 20) : (par[c] === null ? null : Number(par[c])); });
    const data = d => (typeof d === 'string' && d.length <= 30 && !isNaN(Date.parse(d))) ? d : undefined;
    return { id: typeof o.id === 'string' ? o.id.slice(0, 60) : novoId(), nome: String(o.nome || '').slice(0, 80), area, parametros: limpo, criado: data(o.criado), atualizado: data(o.atualizado) };
  }
  function importarPlano(o, erro) {
    carregando(false);
    const v = validarPlano(o);
    if (!v) return erro('Esse arquivo não é um plano válido do Zenite Voo.');
    abrir(v); Motion.success('Plano aberto', { confete: false });
  }

  /* ---------- satélite para usar sem internet (só no app Android) ---------- */
  const OFF = ZVComum.OFFLINE;
  const chaveArea = area => String(ZVComum.hash(JSON.stringify(area)));
  const prontoOffline = p => { const o = ler(OFF) || {}; return !!(o[p.id] && o[p.id] === chaveArea(p.area)); };
  const tilesDaArea = ZVComum.tilesDaArea;
  let baixandoSat = null;
  function baixarSatelite() {
    const B = window.AndroidBridge;
    if (!B || !B.baixarMapa || plano.area.length < 3) return false;
    const st = $('stSat'); st.hidden = false;
    if (baixandoSat) { st.textContent = 'Plano salvo. Aguarde o satélite terminar de baixar e salve de novo.'; return false; }
    const lista = tilesDaArea(plano.area);
    if (!lista.length) { st.textContent = 'Plano salvo. A área é grande demais para baixar o satélite de uma vez.'; return false; }
    const n = B.baixarMapa(JSON.stringify(lista));
    if (n === -1) { st.textContent = 'Plano salvo. Já há um download de satélite em andamento; salve de novo quando terminar.'; return false; }
    if (n <= 0) { st.textContent = ''; st.hidden = true; return false; }
    baixandoSat = { id: plano.id, chave: chaveArea(plano.area), ultimo: 0 };
    window.ZV.mapaOrigem = 'plano';
    st.textContent = 'Plano salvo. Baixando o satélite da área: 0 de ' + n + '…';
    return true;
  }
  function aoBaixarSatelite(k, n, falhas, limpou) {
    if (!baixandoSat || k < baixandoSat.ultimo) return;   // mensagens podem chegar fora de ordem
    baixandoSat.ultimo = k;
    const st = $('stSat');
    if (k < n) { st.textContent = 'Plano salvo. Baixando o satélite da área: ' + k + ' de ' + n + '…'; return; }
    const b = baixandoSat; baixandoSat = null;
    // Se o app apagou imagens antigas para não passar de 500 MB, os selos dos outros planos deixam de valer.
    const o = limpou ? {} : (ler(OFF) || {});
    if (falhas) {
      gravar(OFF, o);
      st.textContent = 'Plano salvo, mas ' + falhas + ' imagens de satélite não baixaram (sem internet?). Salve de novo com internet.';
      Motion.erro($('bSalvar'));
      return;
    }
    o[b.id] = b.chave; gravar(OFF, o);
    st.textContent = 'Pronto para usar sem internet: plano e satélite salvos no celular.';
    Motion.success('Pronto offline', { confete: false });
  }

  /* ---------- salvar / planos ---------- */
  function paraArquivo() {
    return { formato: 'zenite-voo-plano', versao: 1, id: plano.id, nome: plano.nome || 'Plano sem nome', criado: plano.criado || new Date().toISOString(), atualizado: new Date().toISOString(), area: plano.area, parametros: lerParams() };
  }
  function guardarRascunho() { gravar(RASC, Object.assign(paraArquivo(), { salvoUmaVez: plano.salvoUmaVez })); }
  function todos() { const l = ler(CHAVE); return Array.isArray(l) ? l : []; }

  $('bSalvar').addEventListener('click', () => {
    if (!resultado || resultado.erro) return;
    if (!plano.nome.trim()) { plano.nome = 'Plano ' + new Date().toLocaleDateString('pt-BR'); $('nome').value = plano.nome; }
    const arq = paraArquivo(); plano.criado = arq.criado;
    const ant = todos().find(p => p && p.id === arq.id), nuvem = window.ZVNuvem && ZVNuvem.uid();
    if (nuvem) arq.dono = nuvem; else if (ant && ant.dono) arq.dono = ant.dono;   // conta Google dona do plano (sincronização)
    const lista = todos().filter(p => p.id !== arq.id); lista.unshift(arq);
    if (!gravar(CHAVE, lista.slice(0, 500))) { Motion.erro($('bSalvar')); $('stArea').textContent = 'Não consegui salvar neste aparelho. Use "Arquivo do plano" para guardar.'; return; }
    const primeira = !plano.salvoUmaVez; plano.salvoUmaVez = true; guardarRascunho();
    try { window.ZVNuvem && ZVNuvem.mudou(); } catch (e) {}
    const baixando = baixarSatelite();
    if (primeira) {
      Motion.conquista({ titulo: 'Plano pronto para voar', subtitulo: plano.nome,
        itens: [{ valor: Math.round(resultado.areaHa), rotulo: 'hectares' }, { valor: resultado.nFotos, rotulo: 'fotos' }, { valor: resultado.baterias, rotulo: resultado.baterias === 1 ? 'bateria' : 'baterias' }],
        botao: 'Continuar', depois: () => proximosPassos(baixando) });
    } else { Motion.success('Salvo', { confete: false }); proximosPassos(baixando); }
  });

  /* Depois de salvar: os 3 caminhos (Exportar, Satélite, Voar) */
  function proximosPassos(baixando) {
    const noApp = !!(window.AndroidBridge && window.AndroidBridge.baixarMapa);
    $('psSat').hidden = !noApp; $('psVoar').hidden = !noApp;
    $('psSatTxt').textContent = prontoOffline(plano) ? 'Pronto: o satélite da área está no aparelho.' : baixando || baixandoSat ? 'Baixando agora. Acompanhe o andamento aqui.' : 'Salve de novo com internet para baixar.';
    $('psNome').textContent = plano.nome;
    Motion.openSheet('#folhaSalvo');
  }
  $('psExportar').addEventListener('click', () => { Motion.closeSheet(); setTimeout(() => { $('secExportar').scrollIntoView({ behavior: 'smooth', block: 'start' }); Motion.highlight($('secExportar')); }, 250); });
  $('psSat').addEventListener('click', () => { Motion.closeSheet(); setTimeout(() => { const st = $('stSat'); st.hidden = false; if (!st.textContent) st.textContent = $('psSatTxt').textContent; st.scrollIntoView({ behavior: 'smooth', block: 'center' }); Motion.highlight(st); }, 250); });
  $('psVoar').addEventListener('click', () => { Motion.closeSheet(); setTimeout(() => $('nVoar').click(), 250); });

  function abrir(p) {
    fimEspera();
    plano = { id: p.id || novoId(), nome: p.nome || '', area: p.area.slice(), criado: p.criado, salvoUmaVez: true };
    $('nome').value = plano.nome; aplicarParams(p.parametros); rotulos();
    modoDesenho(false); recalcular(); enquadrar();
  }
  function novoPlano(limparNome = true) {
    plano = { id: novoId(), nome: limparNome ? '' : plano.nome, area: [], salvoUmaVez: false };
    if (limparNome) $('nome').value = '';
    resultado = null; modoDesenho(false); recalcular();
  }

  function montarLista() {
    const ul = $('lista'); ul.textContent = ''; ul.classList.remove('m-in');
    const l = todos();
    if (!l.length) {
      const li = document.createElement('li'); li.className = 'vazia';
      const t = document.createElement('p'); t.textContent = (window.ZVNuvem && ZVNuvem.uid()) ? 'Nenhum plano salvo nesta conta ainda.' : 'Nenhum plano salvo ainda. Os planos ficam neste aparelho até você excluir. Para ver os mesmos planos no PC e no celular, entre na sua conta (botão de pessoa no topo).';
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn forte m-ripple'; b.dataset.haptic = 'leve'; b.textContent = 'Importar a área do primeiro plano';
      b.addEventListener('click', () => { Motion.closeSheet(); novoPlano(); abrirArquivo(); });
      li.append(t, b); ul.append(li);
    }
    l.forEach(p => {
      const v = validarPlano(p); if (!v) return;
      const dono = typeof p.dono === 'string' ? p.dono : '';
      const li = document.createElement('li');
      const t = document.createElement('div'); const b = document.createElement('b'); b.textContent = v.nome || 'Plano sem nome';
      const s = document.createElement('small'); const d = v.atualizado ? new Date(v.atualizado) : null;
      s.textContent = (d && !isNaN(d) ? 'Atualizado em ' + d.toLocaleDateString('pt-BR') : '') + (prontoOffline(v) ? ' · Pronto offline' : '');
      t.append(b, s);
      const sat = (window.AndroidBridge && window.AndroidBridge.baixarMapa && !prontoOffline(v)) ? document.createElement('button') : null;
      if (sat) {   // plano que chegou de outro aparelho: o satélite ainda não está neste celular
        sat.type = 'button'; sat.className = 'btn m-ripple'; sat.textContent = 'Baixar satélite'; sat.dataset.haptic = 'leve';
        sat.setAttribute('aria-label', 'Baixar o satélite de ' + (v.nome || 'plano') + ' para usar sem internet');
        sat.addEventListener('click', () => { Motion.closeSheet(); abrir(v); setTimeout(() => { if (!baixarSatelite()) { const st = $('stSat'); st.hidden = false; if (!st.textContent) st.textContent = 'Conecte à internet para baixar o satélite deste plano.'; } $('stSat').scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 250); });
      }
      const ab = document.createElement('button'); ab.type = 'button'; ab.className = 'btn m-ripple'; ab.textContent = 'Abrir'; ab.dataset.haptic = 'leve'; ab.setAttribute('aria-label', 'Abrir ' + (v.nome || 'plano'));
      ab.addEventListener('click', () => { Motion.closeSheet(); abrir(v); });
      const ex = document.createElement('button'); ex.type = 'button'; ex.className = 'btn perigo'; ex.textContent = 'Excluir'; ex.setAttribute('aria-label', 'Excluir ' + (v.nome || 'plano'));
      ex.addEventListener('click', () => {
        if (ex.dataset.conf !== '1') { ex.dataset.conf = '1'; ex.textContent = 'Confirmar'; Motion.wiggle(ex); Motion.haptic('medio'); setTimeout(() => { if (ex.isConnected) { ex.dataset.conf = ''; ex.textContent = 'Excluir'; } }, 4000); return; }
        gravar(CHAVE, todos().filter(x => x.id !== v.id));
        const o = ler(OFF) || {}; delete o[v.id]; gravar(OFF, o);
        try { window.ZVNuvem && ZVNuvem.excluido(v.id, dono); } catch (e) {}   // some também dos outros aparelhos da conta
        montarLista();
      });
      if (sat) li.append(t, sat, ab, ex); else li.append(t, ab, ex);
      ul.append(li);
    });
    Motion.stagger(ul);
  }
  $('bTema').addEventListener('click', () => { const t = ZVComum.trocarTema(); Motion.success(t, { confete: false, ms: 900 }); });
  const abrirPlanos = () => { montarLista(); Motion.openSheet('#folhaPlanos'); };
  $('bPlanos').addEventListener('click', abrirPlanos);
  $('nPlanos').addEventListener('click', abrirPlanos);
  $('bNovo').addEventListener('click', () => { Motion.closeSheet(); novoPlano(); irParaMim(false); });

  $('bApagar').addEventListener('click', () => {
    const b = $('bApagar');
    if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = 'Toque de novo para apagar tudo'; Motion.wiggle(b); return; }
    try { window.ZVNuvem && ZVNuvem.sair(true); } catch (e) {}   // sai da conta; os planos dela continuam na nuvem
    try { localStorage.removeItem('zenite-voo-excluir-v1'); } catch (e) {}
    try { localStorage.removeItem(CHAVE); localStorage.removeItem(RASC); localStorage.removeItem(OFF); } catch (e) {}
    try { window.ZVClima && ZVClima.limpar(); } catch (e) {}
    try { window.AndroidBridge && window.AndroidBridge.limparMapa && window.AndroidBridge.limparMapa(); } catch (e) {}
    try { if (window.caches) caches.delete('zv-mapa-v1'); } catch (e) {}   // planejador na web: satélite guardado
    b.dataset.conf = ''; b.textContent = 'Apagar todos os dados deste aparelho';
    novoPlano(); Motion.success('Dados apagados', { confete: false });
  });

  // Ponte para a tela de voo do app Android (no navegador do PC não faz nada)
  window.ZV = Object.assign(window.ZV || {}, {
    mapa, gRota, gFotos, onMapaPlano: aoBaixarSatelite, onPosicao: aoPosicao,
    onMapaLimpo: () => { ZVComum.esquecerOffline(); },
    plano: () => ({ id: plano.id, nome: plano.nome || 'Plano sem nome', area: plano.area.slice() }),
    resultado: () => resultado,
    pronto: () => !!(resultado && !resultado.erro),
    arquivo: paraArquivo,
    parametros: lerParams,
    abrirPlano: o => { const v = validarPlano(o); if (v) abrir(v); return !!v; },
    // Usados pela sincronização com a conta Google (nuvem.js)
    lerPlanos: todos,
    gravarPlanos: l => gravar(CHAVE, l.slice(0, 500)),
    validarPlano,
    paraGuardar: (v, dono) => ({ formato: 'zenite-voo-plano', versao: 1, id: v.id, nome: v.nome || 'Plano sem nome', criado: v.criado, atualizado: v.atualizado, area: v.area, parametros: v.parametros, dono }),
    paraNuvem: p => ({ formato: 'zenite-voo-plano', versao: 1, id: p.id, nome: p.nome, criado: p.criado, atualizado: p.atualizado, area: p.area, parametros: p.parametros }),
    removerOffline: id => { const o = ler(OFF) || {}; if (o[id]) { delete o[id]; gravar(OFF, o); } },
    redesenharLista: () => { if ($('folhaPlanos').classList.contains('m-open')) montarLista(); },
    planoAberto: () => plano.id,
    novoPlano: () => { novoPlano(); guardarRascunho(); }
  });

  /* ---------- início ---------- */
  const r = ler(RASC), v = r && validarPlano(r);
  rotulos();
  if (v) { abrir(v); plano.salvoUmaVez = !!r.salvoUmaVez; } else recalcular();
  // Sem área aberta, o mapa começa onde a pessoa está (com área, mostra a área). O app só responde depois que a página termina de carregar.
  const comecarAqui = () => { if (!plano.area.length && !mexeu) irParaMim(false); };
  window.addEventListener('load', () => { setTimeout(comecarAqui, 700); setTimeout(() => { if (!pontoAzul && !(espera && espera.pedido)) comecarAqui(); }, 4000); });
  // Permissão dada agora (primeira abertura): centraliza assim que ela chegar.
  const B0 = window.AndroidBridge;
  if (B0 && B0.pedirPosicaoMapa && !B0.temLocalizacao()) { let n = 0; const t = setInterval(() => { if (B0.temLocalizacao()) { clearInterval(t); if (!espera) comecarAqui(); } else if (++n > 400) clearInterval(t); }, 1500); }
  let saiu = 0;
  document.addEventListener('visibilitychange', () => { if (document.hidden) saiu = Date.now(); else if (saiu && Date.now() - saiu > 300000 && !plano.area.length && !desenhando && !mexeu && !emVoo()) irParaMim(false); });
}
