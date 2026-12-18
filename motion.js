/* =====================================================================
   motion.js — par do motion.css. Cole no fim do <body>.
   Expõe window.Motion. Sem dependências. Funciona em Apps Script
   (HtmlService), GitHub Pages e APK (WebView/Capacitor).
   ===================================================================== */
(function () {
  'use strict';
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Vibração no toque (APK / Android) ---------- */
  var HAPTIC = { leve: 8, medio: 15, sucesso: [12, 60, 18], erro: [30, 50, 30] };
  function haptic(tipo) {
    if (reduced || window.MOTION_SEM_VIBRACAO) return; // sites: defina window.MOTION_SEM_VIBRACAO = true
    var p = HAPTIC[tipo] || HAPTIC.leve;
    try {
      if (window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Haptics) {
        var H = Capacitor.Plugins.Haptics;
        if (tipo === 'sucesso' || tipo === 'erro') H.notification({ type: tipo === 'sucesso' ? 'SUCCESS' : 'ERROR' });
        else H.impact({ style: tipo === 'medio' ? 'MEDIUM' : 'LIGHT' });
        return;
      }
      if (window.AndroidBridge && AndroidBridge.vibrate) { AndroidBridge.vibrate(Array.isArray(p) ? p[0] : p); return; }
      if (navigator.vibrate) navigator.vibrate(p);
    } catch (e) {}
  }

  /* ---------- 2. Origem do toque ---------- */
  document.addEventListener('pointerdown', function (e) {
    var el = e.target.closest && e.target.closest('.m-ripple');
    if (!el || reduced) return;
    var r = el.getBoundingClientRect();
    var dot = document.createElement('span');
    dot.className = 'm-ripple-dot';
    dot.style.setProperty('--x', (e.clientX - r.left) + 'px');
    dot.style.setProperty('--y', (e.clientY - r.top) + 'px');
    el.appendChild(dot);
    setTimeout(function () { dot.remove(); }, 600);
  }, { passive: true });

  /* Vibração automática em elementos com data-haptic="leve|medio|sucesso" */
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-haptic]');
    if (el) haptic(el.getAttribute('data-haptic') || 'leve');
  });

  /* ---------- 5. Toggles .m-switch ---------- */
  document.addEventListener('click', function (e) {
    var sw = e.target.closest && e.target.closest('.m-switch');
    if (!sw) return;
    var on = sw.getAttribute('aria-checked') !== 'true';
    sw.setAttribute('aria-checked', on);
    haptic('leve');
    sw.dispatchEvent(new CustomEvent('change', { detail: { checked: on }, bubbles: true }));
  });

  /* Reinicia uma animação de classe (pop, wiggle, squash...) */
  function play(el, cls) {
    if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    el.addEventListener('animationend', function f() { el.classList.remove(cls); el.removeEventListener('animationend', f); });
  }

  /* ---------- 3. Escalonamento ---------- */
  function stagger(container) {
    if (!container) return;
    container.setAttribute('data-stagger', '');
    container.classList.remove('m-in');
    Array.prototype.forEach.call(container.children, function (c, i) { c.style.setProperty('--i', Math.min(i, 12)); });
    requestAnimationFrame(function () { requestAnimationFrame(function () { container.classList.add('m-in'); }); });
  }
  // Entra ao aparecer na tela (bom para sites)
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (ents) {
      ents.forEach(function (en) { if (en.isIntersecting) { stagger(en.target); io.unobserve(en.target); } });
    }, { threshold: .15 });
    var obs = function () { document.querySelectorAll('[data-stagger-auto]').forEach(function (n) { n.setAttribute('data-stagger', ''); io.observe(n); }); };  // esconde antes, para a entrada aparecer ao rolar
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', obs) : obs();
  }

  /* ---------- 17. Profundidade + 15. Folha interrompível (arrastar p/ fechar) ---------- */
  var backdrop;
  function ensureBackdrop() {
    if (backdrop) return backdrop;
    backdrop = document.createElement('div'); backdrop.className = 'm-backdrop';
    backdrop.addEventListener('click', function () { closeSheet(); closeModal(); });
    document.body.appendChild(backdrop); return backdrop;
  }
  var openSheetEl = null;
  function openSheet(sheet) {
    sheet = typeof sheet === 'string' ? document.querySelector(sheet) : sheet;
    ensureBackdrop(); openSheetEl = sheet;
    document.body.classList.add('m-sheet-open'); sheet.classList.add('m-open'); haptic('leve');
    if (!sheet._mDrag) enableDrag(sheet);
  }
  function closeSheet() {
    if (!openSheetEl) return;
    openSheetEl.classList.remove('m-open'); openSheetEl.style.transform = '';
    document.body.classList.remove('m-sheet-open'); openSheetEl = null;
  }
  // Arrastar para fechar: começa pela alça/topo da folha (.m-sheet-alca, [data-sheet-alca], .grab, .fs-alca, .fs-topo)
  // ou, com mouse, em qualquer ponto livre com a folha rolada no topo.
  var ALCA = '.m-sheet-alca,[data-sheet-alca],.grab,.fs-alca,.fs-topo';
  function enableDrag(sheet) {
    sheet._mDrag = true; var y0 = null, dy = 0, t0 = 0, id = null;
    sheet.addEventListener('pointerdown', function (e) {
      var naAlca = e.target.closest(ALCA);
      if (e.target.closest('input,textarea,select,button,a,label')) return;
      if (!naAlca && (e.pointerType !== 'mouse' || sheet.scrollTop > 0)) return;
      y0 = e.clientY; dy = 0; t0 = Date.now(); id = e.pointerId; sheet.classList.add('m-dragging');
      try { sheet.setPointerCapture(id); } catch (err) {}
    });
    sheet.addEventListener('pointermove', function (e) {
      if (y0 === null || e.pointerId !== id) return; dy = Math.max(0, e.clientY - y0);
      sheet.style.transform = 'translateY(' + dy + 'px)';
    });
    function soltar(e) {
      if (y0 === null || (e && e.pointerId !== id)) return;
      y0 = null; sheet.classList.remove('m-dragging');
      try { sheet.releasePointerCapture(id); } catch (err) {}
      var vel = dy / Math.max(1, Date.now() - t0), fechar = e && e.type === 'pointerup' && (dy > sheet.offsetHeight * .3 || vel > .6);
      sheet.style.transform = ''; dy = 0;
      if (fechar) closeSheet();
    }
    sheet.addEventListener('pointerup', soltar);
    sheet.addEventListener('pointercancel', soltar);
    sheet.addEventListener('lostpointercapture', soltar);
  }


  /* ---------- 2. Modal que nasce do botão tocado ---------- */
  var openModalEl = null;
  function openModal(modal, origem) {
    modal = typeof modal === 'string' ? document.querySelector(modal) : modal;
    ensureBackdrop();
    if (origem) {
      var r = origem.getBoundingClientRect(), m = modal.getBoundingClientRect();
      var cx = innerWidth / 2 - m.width / 2, cy = innerHeight / 2 - m.height / 2;
      modal.style.setProperty('--ox', (r.left + r.width / 2 - cx) + 'px');
      modal.style.setProperty('--oy', (r.top + r.height / 2 - cy) + 'px');
    }
    document.body.classList.add('m-sheet-open'); modal.classList.add('m-open'); openModalEl = modal;
  }
  function closeModal() {
    if (!openModalEl) return; openModalEl.classList.remove('m-open');
    document.body.classList.remove('m-sheet-open'); openModalEl = null;
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeSheet(); closeModal(); } });

  /* ---------- 12. Movimento em curva (ex.: item voa até o carrinho/aba) ---------- */
  function flyTo(el, alvo, opts) {
    opts = opts || {};
    var a = el.getBoundingClientRect(), b = alvo.getBoundingClientRect();
    var clone = el.cloneNode(true);
    Object.assign(clone.style, { position: 'fixed', left: a.left + 'px', top: a.top + 'px', width: a.width + 'px',
      height: a.height + 'px', margin: 0, zIndex: 999, pointerEvents: 'none' });
    document.body.appendChild(clone);
    var dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
    var arco = opts.arco != null ? opts.arco : -Math.min(160, Math.abs(dx) * .5 + 60);
    var dur = reduced ? 1 : (opts.dur || 650);
    var frames = [];
    for (var i = 0; i <= 10; i++) {
      var t = i / 10, x = dx * t, y = dy * t + arco * 4 * t * (1 - t); // parábola
      frames.push({ transform: 'translate(' + x + 'px,' + y + 'px) scale(' + (1 - .7 * t) + ')', opacity: i === 10 ? .2 : 1 });
    }
    var anim = clone.animate(frames, { duration: dur, easing: 'cubic-bezier(.45,0,.25,1)' });
    return anim.finished.then(function () { clone.remove(); play(alvo, 'm-squash'); });
  }

  /* ---------- 19. Pico e fim: "✓ Pronto!" ---------- */
  function success(texto, opts) {
    opts = opts || {};
    haptic('sucesso');
    var box = document.createElement('div'); box.className = 'm-success'; box.setAttribute('role', 'status');
    box.innerHTML = '<svg viewBox="0 0 30 30"><circle cx="15" cy="15" r="15"/><path d="M8.5 15.5l4.2 4.2 8.8-9"/></svg><span></span>';
    box.querySelector('span').textContent = texto || 'Pronto!';
    document.body.appendChild(box);
    requestAnimationFrame(function () { box.classList.add('m-open'); });
    if (opts.confete !== false && !reduced) confetti();
    setTimeout(function () { box.classList.remove('m-open'); setTimeout(function () { box.remove(); }, 400); }, opts.ms || 1400);
  }
  function confetti(n) {
    var cores = ['#22c55e', '#f59e0b', '#3b82f6', '#ec4899', '#a855f7'];
    for (var i = 0; i < (n || 18); i++) {
      var c = document.createElement('i'); c.className = 'm-confetti';
      c.style.background = cores[i % cores.length];
      c.style.left = innerWidth / 2 + 'px'; c.style.top = innerHeight * .42 + 'px';
      document.body.appendChild(c);
      var ang = Math.random() * Math.PI * 2, dist = 80 + Math.random() * 110;
      c.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 },
        { transform: 'translate(' + Math.cos(ang) * dist + 'px,' + (Math.sin(ang) * dist + 120) + 'px) rotate(' + (Math.random() * 540) + 'deg)', opacity: 0 }],
        { duration: 900 + Math.random() * 400, easing: 'cubic-bezier(.2,.8,.3,1)' }).finished.then(function () { this.remove(); }.bind(c));
    }
  }

  /* ---------- 11. Continuidade: trocar de tela/aba ---------- */
  function showView(novo, voltar) {
    novo = typeof novo === 'string' ? document.querySelector(novo) : novo;
    var cls = voltar ? 'm-view-back' : 'm-view';
    var troca = function () {
      Array.prototype.forEach.call(novo.parentElement.children, function (v) { if (v !== novo && v.hasAttribute('data-view')) v.hidden = true; });
      novo.hidden = false; play(novo, cls);
      var lista = novo.querySelector('[data-stagger]'); if (lista) stagger(lista);
    };
    troca();
  }

  /* ---------- 13. Destaque do diferente ---------- */
  function highlight(el) { play(el, 'm-highlight'); }


  /* ---------- Puxar para atualizar (celular) ---------- */
  // Motion.puxarParaAtualizar(elementoQueRola|null, async () => { ...recarrega... })
  // null = a página inteira. Só age com toque, com a área no topo, fora de folhas/janelas.
  // Chame UMA vez por tela; para desfazer, use o .remover() devolvido.
  var IGNORAR_PTR = '.m-sheet,.m-modal,.m-conquista,.m-avaliar,.m-backdrop,[data-sem-ptr]';
  function rolavelAcima(el, limite) {
    if (!(el instanceof Element)) return false;
    for (; el && el !== limite && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      var cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1 && el.scrollTop > 0) return true;
    }
    return false;
  }
  function puxarParaAtualizar(alvo, aoAtualizar, opts) {
    opts = opts || {};
    var LIMITE = opts.limite || 70, MAX = 110, ESPERA = opts.tempoLimite || 15000;
    var rolador = alvo || document.scrollingElement || document.documentElement;
    var area = alvo || window;
    // evita que o "puxar" nativo do navegador recarregue a página inteira junto
    [document.documentElement, document.body, alvo].forEach(function (el) { if (el) el.style.overscrollBehaviorY = 'contain'; });
    var ind = document.createElement('div');
    ind.className = 'm-ptr'; ind.setAttribute('aria-hidden', 'true');
    ind.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 4a8 8 0 1 1-7.4 5" /><path d="M4 4v5h5" /></svg>';
    document.body.appendChild(ind);
    var y0 = null, dy = 0, ocupado = false;
    function topo() { return (rolador.scrollTop || 0) <= 0; }
    function pos(d) {
      ind.style.transform = 'translate(-50%,' + (d - 50) + 'px) rotate(' + (d * 3) + 'deg)';
      ind.style.opacity = Math.min(1, d / LIMITE);
      ind.classList.toggle('m-ptr-pronto', d >= LIMITE);
    }
    function ini(e) {
      if (ocupado || !topo() || e.touches.length !== 1) return;
      if (document.body.classList.contains('m-sheet-open') || (e.target.closest && e.target.closest(IGNORAR_PTR))) return;
      if (rolavelAcima(e.target, alvo)) return;
      y0 = e.touches[0].clientY; dy = 0; ind.classList.add('m-ptr-ativo');
    }
    function mov(e) {
      if (y0 === null) return;
      var bruto = e.touches[0].clientY - y0;
      if (bruto <= 0 || !topo()) { dy = 0; pos(0); return; }
      dy = Math.min(MAX, bruto * 0.5);             // resistência: o dedo anda o dobro do indicador
      pos(dy);
    }
    function soltar() {
      if (y0 === null) return; y0 = null; ind.classList.remove('m-ptr-ativo');
      if (dy < LIMITE) { pos(0); return; }
      ocupado = true; haptic('leve'); ind.classList.add('m-ptr-girando'); pos(LIMITE);
      var limite = new Promise(function (r) { setTimeout(r, ESPERA); });
      Promise.race([Promise.resolve().then(aoAtualizar), limite]).catch(function (e) { console.error(e); }).then(function () {
        ocupado = false; ind.classList.remove('m-ptr-girando'); pos(0);
      });
    }
    area.addEventListener('touchstart', ini, { passive: true });
    area.addEventListener('touchmove', mov, { passive: true });
    area.addEventListener('touchend', soltar);
    area.addEventListener('touchcancel', soltar);
    return { remover: function () {
      area.removeEventListener('touchstart', ini); area.removeEventListener('touchmove', mov);
      area.removeEventListener('touchend', soltar); area.removeEventListener('touchcancel', soltar); ind.remove();
    } };
  }

  /* ---------- Pico e fim: tela de conquista + resumo ---------- */
  // Motion.conquista({ titulo: 'Atividade entregue!', subtitulo: 'Projeto X',
  //   itens: [{ valor: 12, rotulo: 'dias' }, { valor: 3, rotulo: 'pessoas' }],
  //   botao: 'Continuar', depois: () => {...} })
  // Use só na vitória principal do app (não em ações do dia a dia).
  function conquista(o) {
    o = o || {};
    if (document.querySelector('.m-conquista')) return { fechar: function () {} }; // nunca empilha duas
    haptic('sucesso');
    var antes = document.activeElement, fechado = false, idT = 'm-conq-' + Date.now();
    var fundo = document.createElement('div'); fundo.className = 'm-conquista'; fundo.setAttribute('role', 'dialog'); fundo.setAttribute('aria-modal', 'true'); fundo.setAttribute('aria-labelledby', idT);
    var card = document.createElement('div'); card.className = 'm-conquista-card';
    card.innerHTML = '<svg class="m-conquista-ok" viewBox="0 0 30 30"><circle cx="15" cy="15" r="15"/><path d="M8.5 15.5l4.2 4.2 8.8-9"/></svg>' +
      '<h2></h2><p class="m-conquista-sub"></p><div class="m-conquista-itens"></div><button type="button" class="m-conquista-btn m-ripple"></button>';
    var h2 = card.querySelector('h2'); h2.id = idT; h2.textContent = o.titulo || 'Pronto!';
    var sub = card.querySelector('.m-conquista-sub'); if (o.subtitulo) sub.textContent = o.subtitulo; else sub.remove();
    var box = card.querySelector('.m-conquista-itens');
    (o.itens || []).filter(function (it) { return it && it.valor != null && it.valor !== ''; }).slice(0, 3).forEach(function (it, i) {
      var d = document.createElement('div'); d.className = 'm-conquista-item'; d.style.setProperty('--i', i);
      var b = document.createElement('b'); var n = Number(it.valor);
      b.textContent = isFinite(n) ? '0' : String(it.valor);
      var s = document.createElement('span'); s.textContent = it.rotulo || '';
      d.appendChild(b); d.appendChild(s); box.appendChild(d);
      if (isFinite(n)) contar(b, n, 700 + i * 150);
    });
    if (!box.children.length) box.remove();
    var btn = card.querySelector('button'); btn.textContent = o.botao || 'Continuar';
    fundo.appendChild(card); document.body.appendChild(fundo);
    requestAnimationFrame(function () { fundo.classList.add('m-open'); });
    if (o.confete !== false && !reduced) setTimeout(confetti, 250);
    var fechar = function () {
      if (fechado) return; fechado = true;                   // evita rodar 2× (Enter + clique, toque duplo)
      fundo.classList.remove('m-open');
      document.removeEventListener('keydown', tecla);
      setTimeout(function () { fundo.remove(); try { if (antes && antes.isConnected && antes.focus) antes.focus(); else if (o.focoDepois) o.focoDepois.focus(); } catch (e) {} if (o.depois) o.depois(); }, 320);
    };
    var tecla = function (e) {
      if (e.key === 'Escape') fechar();
      else if (e.key === 'Tab') { e.preventDefault(); btn.focus(); }   // foco preso no botão
    };
    btn.addEventListener('click', fechar); document.addEventListener('keydown', tecla);
    setTimeout(function () { try { btn.focus(); } catch (e) {} }, 50);
    return { fechar: fechar };
  }
  function contar(el, alvo, ms) {
    if (reduced) { el.textContent = fmtNum(alvo); return; }
    var t0 = null;
    requestAnimationFrame(function passo(t) {
      if (t0 === null) t0 = t;
      var p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmtNum(alvo % 1 ? +(alvo * e).toFixed(1) : Math.round(alvo * e));
      if (p < 1) requestAnimationFrame(passo);
    });
  }
  function fmtNum(n) { try { return Number(n).toLocaleString('pt-BR'); } catch (e) { return String(n); } }

  /* ---------- Pedir avaliação SÓ logo depois da conquista ---------- */
  // Motion.avaliar({ chave: 'app-x', pergunta: 'Está gostando do app?', aoResponder: nota => {...} })
  // Mostra no máximo 1 vez a cada 'dias' (padrão 30) por aparelho.
  function avaliar(o) {
    o = o || {};
    var k = 'm_avaliar_' + (o.chave || 'app'), dias = o.dias != null ? o.dias : 30, fechado = false;
    try { var ult = Number(localStorage.getItem(k) || 0); if (Date.now() - ult < dias * 864e5) return false; localStorage.setItem(k, String(Date.now())); } catch (e) {}
    var el = document.createElement('div'); el.className = 'm-avaliar'; el.setAttribute('role', 'dialog');
    el.innerHTML = '<p></p><div class="m-avaliar-notas"></div><button type="button" class="m-avaliar-x" aria-label="Agora não">Agora não</button>';
    el.querySelector('p').textContent = o.pergunta || 'Está gostando?';
    var notas = el.querySelector('.m-avaliar-notas');
    [1, 2, 3, 4, 5].forEach(function (n) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = '★'; b.setAttribute('aria-label', n + ' de 5');
      b.addEventListener('click', function () { if (fechado) return; play(b, 'm-pop'); fechar(); if (o.aoResponder) o.aoResponder(n); });
      notas.appendChild(b);
    });
    var esc = function (e) { if (e.key === 'Escape') fechar(); };
    var fechar = function () { if (fechado) return; fechado = true; document.removeEventListener('keydown', esc); el.classList.remove('m-open'); setTimeout(function () { el.remove(); }, 320); };
    el.querySelector('.m-avaliar-x').addEventListener('click', fechar);
    document.addEventListener('keydown', esc);
    document.body.appendChild(el); requestAnimationFrame(function () { el.classList.add('m-open'); try { notas.firstChild.focus(); } catch (e) {} });
    return true;
  }


  /* =====================================================================
     Barras de menu que não parecem feitas por IA (ver references/navegacao.md)
     ===================================================================== */

  // 1 + 2 + 5: barra de baixo em pílula, que encolhe ao rolar e anima o ícone tocado.
  // Motion.barraNav(elementoDaBarra, { rolador: elementoQueRola|null, encolher: true })
  // A aba ativa é a que tiver .on, .ativo ou aria-current="page".
  function barraNav(barra, o) {
    o = o || {};
    if (!barra) return { remover: function () {} };
    if (barra._mNav) return barra._mNav;              // chamar duas vezes não duplica
    barra.classList.add('m-nav');
    var rol = o.rolador || window, ultimo = 0;
    function pos() { return o.rolador ? o.rolador.scrollTop : (window.scrollY || 0); }
    function aoRolar() {
      var y = pos(), d = y - ultimo;
      if (Math.abs(d) < 8) return;
      barra.classList.toggle('m-nav-encolhida', d > 0 && y > 60);
      ultimo = y;
    }
    function aoTocar(e) {
      var item = e.target.closest && e.target.closest('button, a');
      if (!item || !barra.contains(item)) return;
      var ic = item.querySelector('svg, .ico, i, img');
      if (ic) play(ic, 'm-nav-pulo');
      haptic('leve');
      barra.classList.remove('m-nav-encolhida');
    }
    if (o.encolher !== false) rol.addEventListener('scroll', aoRolar, { passive: true });
    barra.addEventListener('click', aoTocar);
    barra._mNav = { remover: function () {
      rol.removeEventListener('scroll', aoRolar); barra.removeEventListener('click', aoTocar);
      barra.classList.remove('m-nav', 'm-nav-encolhida'); barra._mNav = null;
    } };
    return barra._mNav;
  }

  // 9: título grande que encolhe ao rolar. Motion.tituloQueEncolhe(titulo, rolador|null)
  function tituloQueEncolhe(titulo, rolador) {
    if (!titulo) return { remover: function () {} };
    titulo.classList.add('m-titulo');
    var rol = rolador || window;
    function aoRolar() { var y = rolador ? rolador.scrollTop : (window.scrollY || 0); titulo.classList.toggle('m-titulo-compacto', y > 24); }
    rol.addEventListener('scroll', aoRolar, { passive: true }); aoRolar();
    return { remover: function () { rol.removeEventListener('scroll', aoRolar); titulo.classList.remove('m-titulo', 'm-titulo-compacto'); } };
  }

  function rolaNoEixoX(el, limite) {
    for (; el && el !== limite && el instanceof Element; el = el.parentElement) {
      var cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) return true;
    }
    return false;
  }
  var CAMPO = 'input,textarea,select,[contenteditable="true"],input[type=range]';

  // 10: deslizar perto da borda esquerda para voltar/fechar (painel acompanha o dedo).
  // O gesto começa entre 16 e 48 px da borda: os primeiros 16 px ficam para o "voltar" do sistema
  // (Android com gestos, Safari). Tenha SEMPRE um botão de voltar/fechar equivalente.
  // Motion.deslizarParaVoltar(painel, () => fechar(), { de: 16, ate: 48 })
  function deslizarParaVoltar(painel, aoVoltar, o) {
    o = o || {};
    if (!painel) return { remover: function () {} };
    if (painel._mVoltar) return painel._mVoltar;
    var DE = o.de != null ? o.de : 16, ATE = o.ate || 48, x0 = null, y0 = 0, dx = 0, t0 = 0, horizontal = null;
    function ini(e) {
      if (e.touches.length !== 1) return;
      var t = e.touches[0];
      if (t.clientX < DE || t.clientX > ATE) return;
      if (e.target.closest && (e.target.closest(CAMPO) || e.target.closest('[data-sem-ptr]'))) return;
      if (rolaNoEixoX(e.target, painel)) return;
      x0 = t.clientX; y0 = t.clientY; dx = 0; t0 = Date.now(); horizontal = null;
    }
    function mov(e) {
      if (x0 === null) return;
      var t = e.touches[0], ddx = t.clientX - x0, ddy = t.clientY - y0;
      if (horizontal === null && (Math.abs(ddx) > 8 || Math.abs(ddy) > 8)) horizontal = Math.abs(ddx) > Math.abs(ddy) * 1.5;
      if (!horizontal) return;
      dx = Math.max(0, ddx);
      painel.style.transition = 'none';
      painel.style.transform = 'translateX(' + dx + 'px)';
    }
    function fim() {
      if (x0 === null) return;
      x0 = null; painel.style.transition = ''; painel.style.transform = '';
      var vel = dx / Math.max(1, Date.now() - t0);
      if (horizontal && (dx > Math.min(140, painel.offsetWidth * 0.35) || vel > 0.6)) { haptic('leve'); aoVoltar(); }
      dx = 0;
    }
    painel.addEventListener('touchstart', ini, { passive: true });
    painel.addEventListener('touchmove', mov, { passive: true });
    painel.addEventListener('touchend', fim); painel.addEventListener('touchcancel', fim);
    painel._mVoltar = { remover: function () {
      painel.removeEventListener('touchstart', ini); painel.removeEventListener('touchmove', mov);
      painel.removeEventListener('touchend', fim); painel.removeEventListener('touchcancel', fim); painel._mVoltar = null;
    } };
    return painel._mVoltar;
  }

  // 4: deslizar para o lado troca de aba. Motion.deslizarAbas(area, { anterior: fn, proxima: fn })
  // Ignora gestos começados em campos e em áreas que rolam na horizontal (quadros, tabelas, Gantt).
  function deslizarAbas(area, o) {
    o = o || {};
    if (!area) return { remover: function () {} };
    if (area._mAbas) return area._mAbas;
    var x0 = null, y0 = 0, t0 = 0;
    function ini(e) {
      if (e.touches.length !== 1) return;
      if (e.target.closest && (e.target.closest(CAMPO) || e.target.closest(IGNORAR_PTR))) return;
      if (rolaNoEixoX(e.target, area)) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
      if (x0 < 48 || x0 > innerWidth - 24) x0 = null;           // até 48 px da esquerda é do "voltar" (deslizarParaVoltar)
    }
    function fim(e) {
      if (x0 === null) return;
      var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - t0 > 700) return;
      haptic('leve');
      if (dx < 0 && o.proxima) o.proxima(); else if (dx > 0 && o.anterior) o.anterior();
    }
    area.addEventListener('touchstart', ini, { passive: true });
    area.addEventListener('touchend', fim);
    area._mAbas = { remover: function () { area.removeEventListener('touchstart', ini); area.removeEventListener('touchend', fim); area._mAbas = null; } };
    return area._mAbas;
  }

  // 8: segurar para atalhos (toque longo). Motion.segurar(el, () => abrirAtalhos(), 500)
  // O clique que vem logo depois do toque longo é descartado.
  function segurar(el, aoSegurar, ms) {
    if (!el) return { remover: function () {} };
    if (el._mSegurar) return el._mSegurar;
    el.classList.add('m-segurar');                    // sem seleção de texto/lupa no toque longo
    ms = ms || 500; var timer = null, x = 0, y = 0, disparou = false, zera = null;
    function ini(e) {
      if (e.button > 0) return;
      disparou = false; x = e.clientX; y = e.clientY; clearTimeout(timer);
      timer = setTimeout(function () { disparou = true; haptic('medio'); play(el, 'm-pop'); aoSegurar(e); }, ms);
    }
    function mov(e) { if (timer && (Math.abs(e.clientX - x) > 10 || Math.abs(e.clientY - y) > 10)) { clearTimeout(timer); timer = null; } }
    function fim() { clearTimeout(timer); timer = null; if (disparou) { clearTimeout(zera); zera = setTimeout(function () { disparou = false; }, 400); } }
    function clique(e) { if (disparou) { e.preventDefault(); e.stopImmediatePropagation(); disparou = false; } }
    function menu(e) { e.preventDefault(); }
    el.addEventListener('pointerdown', ini); el.addEventListener('pointermove', mov);
    el.addEventListener('pointerup', fim); el.addEventListener('pointercancel', fim); el.addEventListener('pointerleave', fim);
    el.addEventListener('click', clique, true); el.addEventListener('contextmenu', menu);
    el._mSegurar = { remover: function () {
      el.removeEventListener('pointerdown', ini); el.removeEventListener('pointermove', mov);
      el.removeEventListener('pointerup', fim); el.removeEventListener('pointercancel', fim); el.removeEventListener('pointerleave', fim);
      el.removeEventListener('click', clique, true); el.removeEventListener('contextmenu', menu); el.classList.remove('m-segurar'); el._mSegurar = null;
    } };
    return el._mSegurar;
  }

  // 3: botão que cresce e vira menu. HTML: <div class="m-fab"><div class="m-fab-menu">…botões…</div><button class="m-fab-btn">+</button></div>
  // Motion.fabMenu(elementoMfab)
  function fabMenu(caixa) {
    if (!caixa) return { remover: function () {} };
    if (caixa._mFab) return caixa._mFab;
    var btn = caixa.querySelector('.m-fab-btn'), menu = caixa.querySelector('.m-fab-menu');
    if (!btn || !menu) { console.warn('fabMenu: faltou .m-fab-btn ou .m-fab-menu'); return { remover: function () {} }; }
    if (!menu.id) menu.id = 'm-fab-menu-' + Date.now();
    btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', menu.id);
    Array.prototype.forEach.call(menu.children, function (c, i) { c.style.setProperty('--i', i); });
    menu.setAttribute('inert', '');                    // fechado: itens fora do Tab e do leitor de tela
    function abrir(sim, devolverFoco) {
      caixa.classList.toggle('m-aberto', sim); btn.setAttribute('aria-expanded', String(sim));
      if (sim) { menu.removeAttribute('inert'); haptic('leve'); var p = menu.querySelector('button, a'); if (p) setTimeout(function () { p.focus(); }, 60); }
      else { menu.setAttribute('inert', ''); if (devolverFoco) btn.focus(); }
    }
    function alternar() { abrir(!caixa.classList.contains('m-aberto')); }
    function fora(e) { if (caixa.classList.contains('m-aberto') && !caixa.contains(e.target)) abrir(false); }
    function tecla(e) { if (e.key === 'Escape' && caixa.classList.contains('m-aberto')) abrir(false, true); }
    function escolheu(e) { if (e.target.closest('button, a')) abrir(false, true); }
    function saiu(e) { if (caixa.classList.contains('m-aberto') && e.relatedTarget && !caixa.contains(e.relatedTarget)) abrir(false); }
    btn.addEventListener('click', alternar); document.addEventListener('pointerdown', fora); document.addEventListener('keydown', tecla);
    menu.addEventListener('click', escolheu); caixa.addEventListener('focusout', saiu);
    caixa._mFab = { abrir: function () { abrir(true); }, fechar: function () { abrir(false); }, remover: function () {
      btn.removeEventListener('click', alternar); document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', tecla);
      menu.removeEventListener('click', escolheu); caixa.removeEventListener('focusout', saiu); caixa._mFab = null;
    } };
    return caixa._mFab;
  }


  /* =====================================================================
     RECEITAS (adaptadas do Video ShotCraft para interface de app)
     Todas respeitam "reduzir movimento": nesse caso só trocam o estado, sem animar.
     Chamar de novo no mesmo elemento é seguro (devolve o mesmo controle).
     ===================================================================== */
  function $el(x) { return typeof x === 'string' ? document.querySelector(x) : x; }
  function tempo(nome, padrao) { var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(nome)); return isNaN(v) ? padrao : v; }
  var OUT = 'cubic-bezier(.22,1,.36,1)', IN = 'cubic-bezier(.55,0,1,.45)', INOUT = 'cubic-bezier(.65,0,.35,1)';
  function semErro(p) { return p && p.catch ? p.catch(function () {}) : p; }

  /* R1. Controle segmentado com "polegar" que desliza (segmented-thumb-hero)
     HTML: <div class="m-seg" role="tablist" aria-label="…"><button role="tab" aria-selected="true">Dia</button>...</div>
     Motion.segmento(el, aoTrocar?) → {selecionar(i), remover()} ; setas ←/→ trocam a opção */
  function segmento(grupo, aoTrocar) {
    grupo = $el(grupo); if (!grupo) return null; if (grupo._mSeg) return grupo._mSeg;
    var botoes = Array.prototype.slice.call(grupo.querySelectorAll('button,[role=tab]'));
    var pol = document.createElement('span'); pol.className = 'm-seg-polegar'; pol.setAttribute('aria-hidden', 'true'); grupo.insertBefore(pol, grupo.firstChild);
    function atual() { var i = botoes.findIndex(function (b) { return b.getAttribute('aria-selected') === 'true'; }); return i < 0 ? 0 : i; }
    function mover(b, animar) {
      pol.style.transition = animar && !reduced ? 'transform var(--m-base) var(--m-ease-out), width var(--m-base) var(--m-ease-out)' : 'none';
      pol.style.width = b.offsetWidth + 'px'; pol.style.transform = 'translateX(' + b.offsetLeft + 'px)';
    }
    function selecionar(i, animar, avisar) {
      var b = botoes[i]; if (!b) return;
      botoes.forEach(function (x) { var on = x === b; x.setAttribute('aria-selected', String(on)); x.setAttribute('tabindex', on ? '0' : '-1'); x.classList.toggle('m-ativo', on); });
      mover(b, animar !== false);
      if (animar !== false) { var ic = b.querySelector('svg, img, .ic'); if (ic) play(ic, 'm-pop'); haptic('leve'); }
      if (avisar && aoTrocar) aoTrocar(i, b);
    }
    function clique(e) { var b = e.target.closest('button,[role=tab]'); var i = botoes.indexOf(b); if (i < 0 || i === atual()) return; selecionar(i, true, true); }
    function tecla(e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault(); var n = botoes.length, i = atual();
      i = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + n) % n;
      selecionar(i, true, true); botoes[i].focus();
    }
    grupo.addEventListener('click', clique); grupo.addEventListener('keydown', tecla);
    var ro = 'ResizeObserver' in window ? new ResizeObserver(function () { var b = botoes[atual()]; if (b && b.offsetWidth) mover(b, false); }) : null;
    if (ro) ro.observe(grupo);
    requestAnimationFrame(function () { selecionar(atual(), false); });
    grupo._mSeg = { selecionar: function (i) { selecionar(i, true, false); }, remover: function () {
      grupo.removeEventListener('click', clique); grupo.removeEventListener('keydown', tecla); if (ro) ro.disconnect(); pol.remove(); grupo._mSeg = null; } };
    return grupo._mSeg;
  }

  /* R2. Troca de tema que se espalha a partir do toque (theme-switch palette-ripple)
     Motion.trocarTema(evento, () => { document.documentElement.dataset.tema = 'escuro'; }) */
  function trocarTema(ev, aplicar) {
    if (typeof aplicar !== 'function') return Promise.resolve();
    var x = ev && ev.clientX != null ? ev.clientX : innerWidth / 2, y = ev && ev.clientY != null ? ev.clientY : innerHeight / 2;
    if (reduced || !document.startViewTransition) { aplicar(); return Promise.resolve(); }
    var r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.documentElement.classList.add('m-tema-trocando');
    var vt = document.startViewTransition(aplicar);
    semErro(vt.ready.then(function () {
      document.documentElement.animate({ clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + r + 'px at ' + x + 'px ' + y + 'px)'] },
        { duration: tempo('--m-slow', 380) * 1.4, easing: INOUT, pseudoElement: '::view-transition-new(root)' });
    }));
    haptic('leve');
    return semErro(vt.finished).then(function () { document.documentElement.classList.remove('m-tema-trocando'); });
  }

  /* R3. Filtrar uma grade/lista com continuidade (type-and-filter, técnica FLIP)
     Motion.filtrar(container, item => true/false) — quem sai afunda e some; quem fica desliza até o lugar novo.
     Pode ser chamado a cada tecla: só a última chamada vale. */
  function filtrar(container, manter) {
    container = $el(container); if (!container || typeof manter !== 'function') return Promise.resolve();
    var vez = container._mFiltro = (container._mFiltro || 0) + 1;
    var itens = Array.prototype.slice.call(container.children);
    var fica = new Map(); itens.forEach(function (it) { fica.set(it, !!manter(it)); });
    itens.forEach(function (it) { it.getAnimations().forEach(function (a) { a.cancel(); }); });
    if (reduced) { itens.forEach(function (it) { it.hidden = !fica.get(it); }); return Promise.resolve(); }
    var antes = new Map(); itens.forEach(function (it) { if (!it.hidden) antes.set(it, it.getBoundingClientRect()); });
    var saindo = itens.filter(function (it) { return !it.hidden && !fica.get(it); });
    var sai = saindo.map(function (it, i) {
      return semErro(it.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px) scale(.96)' }],
        { duration: tempo('--m-fast', 140), delay: Math.min(i, 6) * 20, easing: IN, fill: 'forwards' }).finished);
    });
    return Promise.all(sai).then(function () {
      if (vez !== container._mFiltro) return;          // chegou um filtro mais novo: ele manda
      itens.forEach(function (it) { it.getAnimations().forEach(function (a) { a.cancel(); }); it.hidden = !fica.get(it); });
      var n = 0;
      itens.forEach(function (it) {
        if (!fica.get(it)) return;
        var a = antes.get(it), b = it.getBoundingClientRect();
        if (!a) { it.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: tempo('--m-base', 240), delay: Math.min(n++, 8) * 25, easing: OUT }); return; }
        var dx = a.left - b.left, dy = a.top - b.top; if (!dx && !dy) return;
        it.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: tempo('--m-slow', 380), easing: OUT });
      });
    });
  }

  /* R4. Texto digitado vira pílula (hashtag-to-pill-materialize)
     Motion.pilulas(input, caixa, {aoMudar, normalizar}) — Enter ou vírgula (também no teclado do Android) vira pílula com mola;
     repetido tremelica a que já existe; Backspace com campo vazio remove a última. → {criar(txt), valores()} */
  function pilulas(input, caixa, o) {
    input = $el(input); caixa = $el(caixa); o = o || {}; if (!input || !caixa) return null; if (input._mPil) return input._mPil;
    function todas() { return Array.prototype.slice.call(caixa.querySelectorAll('.m-pilula:not(.m-pilula-saindo)')); }
    function lista() { return todas().map(function (p) { return p.dataset.valor; }); }
    function criar(txt, animar) {
      if (String(txt || '').indexOf(',') >= 0) { String(txt).split(',').forEach(function (t) { criar(t, animar); }); return; }
      txt = String(txt || '').trim().replace(/^#/, '').slice(0, 60); if (!txt) return;
      if (o.normalizar) txt = String(o.normalizar(txt) || txt);
      var ja = todas().filter(function (p) { return p.dataset.valor.toLowerCase() === txt.toLowerCase(); })[0];
      if (ja) { play(ja, 'm-wiggle'); return; }
      var p = document.createElement('span'); p.className = 'm-pilula'; p.dataset.valor = txt;
      var t = document.createElement('span'); t.textContent = txt; p.appendChild(t);
      var x = document.createElement('button'); x.type = 'button'; x.className = 'm-pilula-x'; x.setAttribute('aria-label', 'Remover ' + txt); x.textContent = '×';
      x.onclick = function () { remover(p); }; p.appendChild(x);
      caixa.appendChild(p); if (animar !== false) { play(p, 'm-pilula-nasce'); haptic('leve'); }
      if (o.aoMudar) o.aoMudar(lista());
    }
    function remover(p) {
      if (!p || p.classList.contains('m-pilula-saindo')) return;
      p.classList.add('m-pilula-saindo');
      var fim = function () { p.remove(); if (o.aoMudar) o.aoMudar(lista()); input.focus(); };
      if (reduced) return fim();
      semErro(p.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.6)' }], { duration: tempo('--m-fast', 140), easing: IN }).finished).then(fim);
    }
    function tecla(e) {
      if (e.isComposing) return;
      if ((e.key === 'Enter' || e.key === ',') && input.value.trim()) { e.preventDefault(); criar(input.value); input.value = ''; }
      else if (e.key === 'Backspace' && !input.value) { var t = todas(); if (t.length) remover(t[t.length - 1]); }
    }
    function digitou() { if (input.value.indexOf(',') >= 0) { var partes = input.value.split(','); input.value = partes.pop(); criar(partes.join(',')); } } // Android: vírgula chega como "Unidentified"
    function saiu() { if (input.value.trim()) { criar(input.value); input.value = ''; } }
    input.addEventListener('keydown', tecla); input.addEventListener('input', digitou); input.addEventListener('blur', saiu);
    input._mPil = { criar: criar, valores: lista, remover: function () { input.removeEventListener('keydown', tecla); input.removeEventListener('input', digitou); input.removeEventListener('blur', saiu); input._mPil = null; } };
    return input._mPil;
  }

  /* R5. Anel/medidor com "autoteste" na primeira vez (gauge needle-sweep-selftest)
     HTML: <svg class="m-anel" viewBox="0 0 36 36"><circle class="m-anel-fundo" cx="18" cy="18" r="15.9"/><circle class="m-anel-valor" cx="18" cy="18" r="15.9" pathLength="100"/></svg>
     + opcional <span class="m-anel-num"> no mesmo pai. Motion.anel(svg, 72, {autoteste:true, rotulo:'Progresso'}) */
  function anel(svg, valor, o) {
    svg = $el(svg); o = o || {}; var c = svg && svg.querySelector('.m-anel-valor'); if (!c) return;
    valor = Math.max(0, Math.min(100, Math.round(Number(valor) || 0)));
    var num = svg.parentElement && svg.parentElement.querySelector('.m-anel-num');
    var de = svg._mMostrado == null ? 0 : svg._mMostrado;            // de onde está AGORA (mesmo no meio de outra animação)
    if (svg._mAnim) svg._mAnim.cancel(); if (svg._mRaf) cancelAnimationFrame(svg._mRaf);
    svg.setAttribute('role', 'progressbar'); svg.setAttribute('aria-valuemin', '0'); svg.setAttribute('aria-valuemax', '100'); svg.setAttribute('aria-valuenow', String(valor));
    if (o.rotulo) svg.setAttribute('aria-label', o.rotulo);
    var off = function (v) { return 100 - v; };
    c.style.strokeDasharray = '100';
    var fim = function () { c.style.strokeDashoffset = off(valor); svg._mMostrado = valor; if (num) num.textContent = valor; };
    if (reduced) { fim(); return; }
    var teste = o.autoteste && !svg._mTestado; svg._mTestado = true;
    var ms = teste ? tempo('--m-slow', 380) * 2.4 : tempo('--m-slow', 380);
    var quadros = teste ? [de, 100, valor] : [de, valor];
    svg._mAnim = c.animate(quadros.map(function (v) { return { strokeDashoffset: off(v) }; }), { duration: ms, easing: OUT, fill: 'forwards' });
    semErro(svg._mAnim.finished.then(fim));
    var t0 = null;
    svg._mRaf = requestAnimationFrame(function passo(t) {
      if (t0 === null) t0 = t; var p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3), v;
      if (teste) v = p < .5 ? de + (100 - de) * (1 - Math.pow(1 - p * 2, 3)) : 100 + (valor - 100) * (1 - Math.pow(1 - (p - .5) * 2, 3));
      else v = de + (valor - de) * e;
      svg._mMostrado = Math.round(v); if (num) num.textContent = svg._mMostrado;
      if (p < 1) svg._mRaf = requestAnimationFrame(passo);
    });
  }

  /* R6. Contorno desenhado à mão em volta de um elemento (draw-svg-trace) — "olhe aqui", tour, campo esquecido
     Motion.contornar(el, {cor, ms}) — desenha, engrossa ao fechar e some sozinho. Use com o elemento parado na tela
     (o contorno não acompanha rolagem de dentro de uma caixa). */
  function contornar(el, o) {
    el = $el(el); o = o || {}; if (!el) return;
    if (el._mContorno) el._mContorno.remove();
    var r = el.getBoundingClientRect(), pad = 6, raio = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 10;
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'm-contorno'); svg.setAttribute('aria-hidden', 'true');
    svg.style.left = (r.left - pad + scrollX) + 'px'; svg.style.top = (r.top - pad + scrollY) + 'px';
    svg.setAttribute('width', r.width + pad * 2); svg.setAttribute('height', r.height + pad * 2);
    var rect = document.createElementNS(svg.namespaceURI, 'rect');
    rect.setAttribute('x', 2); rect.setAttribute('y', 2); rect.setAttribute('width', Math.max(0, r.width + pad * 2 - 4)); rect.setAttribute('height', Math.max(0, r.height + pad * 2 - 4));
    rect.setAttribute('rx', raio + pad / 2); rect.setAttribute('pathLength', '1'); if (o.cor) rect.style.stroke = o.cor;
    svg.appendChild(rect); document.body.appendChild(svg); el._mContorno = svg;
    var fica = o.ms || 1200;
    if (reduced) { rect.style.strokeDashoffset = 0; setTimeout(function () { svg.remove(); }, fica + 800); return; }
    semErro(rect.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: tempo('--m-slow', 380) * 1.7, easing: INOUT, fill: 'forwards' }).finished
      .then(function () { return rect.animate([{ strokeWidth: 3 }, { strokeWidth: 5 }, { strokeWidth: 3 }], { duration: tempo('--m-base', 240), easing: OUT }).finished; })
      .then(function () { return svg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: tempo('--m-slow', 380), delay: fica, easing: IN, fill: 'forwards' }).finished; })
      .then(function () { svg.remove(); if (el._mContorno === svg) el._mContorno = null; }));
  }

  /* R7. Brilho que passa (light-play sheen) — selo novo, botão de conquista, cartão premium
     Motion.brilho(el) (uma passada) ou classe .m-brilho-auto (a cada 6 s; só em site/destaque raro) */
  function brilho(el) {
    el = $el(el); if (!el || reduced || el.classList.contains('m-brilho-auto')) return;
    el.classList.add('m-brilho', 'm-brilho-passa');
    clearTimeout(el._mBrilho); el._mBrilho = setTimeout(function () { el.classList.remove('m-brilho', 'm-brilho-passa'); }, 1000);
  }

  /* R8. Título que entra palavra por palavra, saindo do desfoque (blur-slide)
     Motion.palavras(el, {atraso, passo}) — só em título de texto simples (sem <mark>, links etc.) */
  function palavras(el, o) {
    el = $el(el); o = o || {}; if (!el || el._mPal || reduced) return;
    if (el.children.length) return;                                    // tem elementos dentro: não mexe
    el._mPal = true;
    var txt = el.textContent.trim(); el.textContent = '';
    var leitor = document.createElement('span'); leitor.className = 'm-so-leitor'; leitor.textContent = txt; el.appendChild(leitor);
    txt.split(/\s+/).forEach(function (w, i, arr) {
      var s = document.createElement('span'); s.className = 'm-palavra'; s.setAttribute('aria-hidden', 'true'); s.textContent = w;
      s.style.animationDelay = ((o.atraso || 0) + Math.min(i, 14) * (o.passo || 70)) + 'ms';
      el.appendChild(s); if (i < arr.length - 1) { var sp = document.createElement('span'); sp.setAttribute('aria-hidden', 'true'); sp.textContent = ' '; el.appendChild(sp); }
    });
  }

  /* R9. Marca-texto que risca embaixo da palavra-chave depois que o título assenta (marker-underline-title)
     HTML: <h2>Topografia <mark class="m-marca">sem complicação</mark></h2> — entra sozinho ao aparecer na tela; Motion.marcar(el) força */
  function marcar(el) { el = $el(el); if (el) { el.classList.add('m-marca'); requestAnimationFrame(function () { el.classList.add('m-marca-on'); }); } }
  if ('IntersectionObserver' in window) {
    var ioMarca = new IntersectionObserver(function (ents) { ents.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('m-marca-on'); ioMarca.unobserve(en.target); } }); }, { threshold: .6 });
    var obsMarca = function () { document.querySelectorAll('.m-marca:not(.m-marca-on)').forEach(function (n) { ioMarca.observe(n); }); };
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', obsMarca) : obsMarca();
  }

  /* R10. Palavra que gira no fim da frase (pill-slot-cycle / vertical-word-roll) — topo de site, não app de trabalho
     HTML: <h1>Mapeamos <span>lotes</span></h1> → Motion.roleta(span, ['lotes','fazendas','obras'], 1800) → {parar()} */
  function roleta(el, lista, ms) {
    el = $el(el); if (!el || !lista || lista.length < 2) return null; if (el._mRoleta) return el._mRoleta;
    var i = Math.max(0, lista.indexOf(el.textContent.trim())), timer = null, parado = false;
    el.classList.add('m-roleta');
    var leitor = document.createElement('span'); leitor.className = 'm-so-leitor'; leitor.textContent = lista.join(', ');
    var w = document.createElement('span'); w.className = 'm-roleta-item'; w.setAttribute('aria-hidden', 'true'); w.textContent = lista[i];
    el.textContent = ''; el.appendChild(leitor); el.appendChild(w);
    function girar() {
      if (document.hidden) return agenda();
      i = (i + 1) % lista.length;
      var velho = el.querySelector('.m-roleta-item:not(.m-saindo)'), novo = document.createElement('span');
      novo.className = 'm-roleta-item'; novo.setAttribute('aria-hidden', 'true'); novo.textContent = lista[i];
      var de = el.offsetWidth; el.appendChild(novo); var para = novo.offsetWidth;
      novo.style.position = 'absolute'; novo.style.left = '0'; el.style.width = de + 'px';
      if (velho) { velho.classList.add('m-saindo'); semErro(velho.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-110%)', opacity: 0 }], { duration: tempo('--m-base', 240), easing: IN, fill: 'forwards' }).finished).then(function () { velho.remove(); }); }
      // a largura acompanha a palavra nova (único caso em que animamos width: é o que evita o resto da frase "pular")
      semErro(el.animate([{ width: de + 'px' }, { width: para + 'px' }], { duration: tempo('--m-base', 240), easing: OUT }).finished).then(function () { el.style.width = ''; novo.style.position = ''; novo.style.left = ''; });
      novo.animate([{ transform: 'translateY(110%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: tempo('--m-slow', 380), easing: OUT });
      agenda();
    }
    function agenda() { if (!parado) timer = setTimeout(girar, ms || 1800); }
    if (!reduced) agenda();
    el._mRoleta = { parar: function () { parado = true; clearTimeout(timer); }, continuar: function () { if (parado && !reduced) { parado = false; agenda(); } } };
    return el._mRoleta;
  }

  /* R11. Ícone que chama atenção (icon-performance attention-bounce) — sino com aviso novo, botão esquecido. 1 vez, nunca em loop */
  function chamar(el) { play($el(el), 'm-chamar'); }

  /* R12. Item novo "pousa" na lista com uma linha de luz embaixo (row-embed + list-stack-press)
     Insira o item no DOM e chame Motion.pousar(item, contador?) — a lista afunda de leve e o contador pula 1 */
  function pousar(item, contador) {
    item = $el(item); if (!item) return;
    if (!reduced) {
      clearTimeout(item._mPousa); item.classList.remove('m-pousa'); void item.offsetWidth; item.classList.add('m-pousa');
      item._mPousa = setTimeout(function () { item.classList.remove('m-pousa'); }, 1100);
      var lista = item.parentElement; if (lista) lista.animate([{ transform: 'none' }, { transform: 'translateY(3px)' }, { transform: 'none' }], { duration: tempo('--m-base', 240), delay: tempo('--m-base', 240), easing: OUT });
    }
    if (contador) { contador = $el(contador); var n = contador && parseInt(contador.textContent, 10); if (!isNaN(n)) { contador.textContent = n + 1; play(contador, 'm-pop'); } }
    haptic('leve');
  }

  /* R13. Ficha que se preenche campo a campo (product-card-progressive-assemble) — depois do esqueleto
     Campos com data-campo (na ordem de leitura); os pequenos (chips, selos) com data-campo="pop". Motion.preencher(card) */
  function preencher(card) {
    card = $el(card); if (!card || reduced) return;
    Array.prototype.forEach.call(card.querySelectorAll('[data-campo]'), function (c, i) {
      c.classList.remove('m-preenche', 'm-preenche-pop'); c.style.animationDelay = (Math.min(i, 12) * 70) + 'ms';
      void c.offsetWidth; c.classList.add(c.getAttribute('data-campo') === 'pop' ? 'm-preenche-pop' : 'm-preenche');
    });
  }

  /* R14. Cartão que levanta do chão ao arrastar (contact-shadow-lift)
     Coloque a classe .m-ergue no cartão (transição de ida e volta) e chame Motion.erguer(el) / Motion.erguer(el, false).
     Se o seu código de arrastar mexe em style.transform, use a variável --m-arrasto (ex.: el.style.setProperty('--m-arrasto','translate(10px,0)')). */
  function erguer(el, sim) { el = $el(el); if (el) { el.classList.add('m-ergue'); el.classList.toggle('m-erguido', sim !== false); } }

  /* R15. Escolha única entre chips (chip-grid-single-select) — o escolhido afunda, inverte as cores e ganha ✓; os outros recuam
     HTML: <div role="radiogroup" aria-label="…"><button role="radio" aria-checked="false">Manga</button>...</div>
     Motion.escolhaUnica(grupo, aoEscolher?) ; setas mudam a escolha */
  function escolhaUnica(grupo, aoEscolher) {
    grupo = $el(grupo); if (!grupo) return null; if (grupo._mChips) return grupo._mChips;
    grupo.classList.add('m-chips');
    var radios = function () { return Array.prototype.slice.call(grupo.querySelectorAll('[role=radio]')); };
    function escolher(b, avisar) {
      radios().forEach(function (x) { var on = x === b; x.setAttribute('aria-checked', String(on)); x.setAttribute('tabindex', on ? '0' : '-1'); });
      grupo.classList.add('m-chips-escolhido'); play(b, 'm-chip-afunda'); haptic('leve');
      if (avisar && aoEscolher) aoEscolher(b);
    }
    function clique(e) { var b = e.target.closest('[role=radio]'); if (!b || !grupo.contains(b) || b.getAttribute('aria-checked') === 'true') return; escolher(b, true); }
    function tecla(e) {
      if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].indexOf(e.key) < 0) return;
      e.preventDefault(); var r = radios(), i = Math.max(0, r.indexOf(document.activeElement)), n = r.length;
      i = (i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + n) % n; escolher(r[i], true); r[i].focus();
    }
    var r0 = radios(), marcado = r0.filter(function (x) { return x.getAttribute('aria-checked') === 'true'; })[0];
    r0.forEach(function (x, i) { x.setAttribute('tabindex', (marcado ? x === marcado : i === 0) ? '0' : '-1'); });
    if (marcado) grupo.classList.add('m-chips-escolhido');
    grupo.addEventListener('click', clique); grupo.addEventListener('keydown', tecla);
    grupo._mChips = { escolher: function (i) { var b = radios()[i]; if (b) escolher(b, false); }, remover: function () { grupo.removeEventListener('click', clique); grupo.removeEventListener('keydown', tecla); grupo._mChips = null; } };
    return grupo._mChips;
  }

  /* R16. Mudar de layout (grade ↔ lista, colunas) sem "piscar" (mosaic-reframe, FLIP)
     Motion.mudarLayout(container, () => container.classList.toggle('lista')) */
  function mudarLayout(container, aplicar) {
    container = $el(container); if (typeof aplicar !== 'function') return; if (!container) { aplicar(); return; }
    var itens = Array.prototype.slice.call(container.children), antes = itens.map(function (it) { return it.getBoundingClientRect(); });
    aplicar(); if (reduced) return;
    itens.forEach(function (it, i) {
      var a = antes[i], b = it.getBoundingClientRect(); if (!b.width || !a.width) return;
      it.animate([{ transformOrigin: '0 0', transform: 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px) scale(' + (a.width / b.width) + ',' + (a.height / b.height) + ')' }, { transformOrigin: '0 0', transform: 'none' }],
        { duration: tempo('--m-slow', 380), delay: Math.min(i, 10) * 15, easing: OUT });
    });
  }


  window.Motion = {
    reduced: reduced, haptic: haptic, play: play, stagger: stagger,
    openSheet: openSheet, closeSheet: closeSheet, openModal: openModal, closeModal: closeModal,
    flyTo: flyTo, success: success, confetti: confetti, showView: showView, highlight: highlight,
    puxarParaAtualizar: puxarParaAtualizar, conquista: conquista, avaliar: avaliar,
    barraNav: barraNav, tituloQueEncolhe: tituloQueEncolhe, deslizarParaVoltar: deslizarParaVoltar,
    deslizarAbas: deslizarAbas, segurar: segurar, fabMenu: fabMenu,
    pop: function (el) { play(el, 'm-pop'); haptic('leve'); },
    wiggle: function (el) { play(el, 'm-wiggle'); },
    squash: function (el) { play(el, 'm-squash'); },
    anticip: function (el) { play(el, 'm-anticip'); },
    erro: function (el) { play(el, 'm-wiggle'); haptic('erro'); },
    // receitas (Video ShotCraft adaptado) — references/receitas.md
    segmento: segmento, trocarTema: trocarTema, filtrar: filtrar, pilulas: pilulas, anel: anel, contornar: contornar,
    brilho: brilho, palavras: palavras, marcar: marcar, roleta: roleta, chamar: chamar, pousar: pousar,
    preencher: preencher, erguer: erguer, escolhaUnica: escolhaUnica, mudarLayout: mudarLayout
  };
})();
