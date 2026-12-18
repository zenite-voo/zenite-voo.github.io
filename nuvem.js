/* Zenite Voo · sincroniza os planos entre o PC e o celular pela conta Google (Firebase).
   - Cada conta vê só os próprios planos (usuarios/{uid}/planos). Só entram e-mails da lista "permitidos".
   - O aparelho continua sendo a cópia principal: tudo funciona sem internet e sobe quando a conexão voltar.
   - Excluir um plano deixa uma marca na nuvem (excluido: true) para ele sumir também dos outros aparelhos.
   - Quando os dois aparelhos mudaram o mesmo plano, fica a versão salva por último.
   Carregue depois de nuvem-config.js e dos arquivos do Firebase, antes de planejador.js. */
(function () {
  'use strict';
  var C = window.ZV_NUVEM || {};
  var EXC = 'zenite-voo-excluir-v1';
  var ID_OK = /^[A-Za-z0-9_-]{1,60}$/;
  var MAX_DADOS = 600000;
  var B = window.AndroidBridge;
  var noApp = !!(B && B.entrarGoogle);
  var configurado = !!(C.apiKey && C.projectId && C.appId && window.firebase && (!noApp || C.webClientId));
  var estado = { fase: configurado ? 'saiu' : location.protocol === 'file:' ? 'arquivo' : 'sem-config', email: '', msg: '' };
  var auth = null, db = null, uid = null, pararOuvir = null, ultimaNuvem = null;

  var $ = function (id) { return document.getElementById(id); };
  var agora = function () { return new Date().toISOString(); };
  var tempo = function (d) { var t = Date.parse(d); return isNaN(t) ? 0 : t; };
  var maisNovo = function (a, b) { return tempo(a) > tempo(b); };
  function lerExc() { try { var l = JSON.parse(localStorage.getItem(EXC) || '[]'); return Array.isArray(l) ? l.filter(function (e) { return e && typeof e.id === 'string' && typeof e.dono === 'string'; }) : []; } catch (e) { return []; } }
  function gravarExc(l) { try { localStorage.setItem(EXC, JSON.stringify(l.slice(-500))); } catch (e) {} }
  function ref(id) { return db.collection('usuarios').doc(uid).collection('planos').doc(id); }
  function Z() { return window.ZV && window.ZV.lerPlanos ? window.ZV : null; }

  function por(fase, msg) { estado.fase = fase; estado.msg = msg || ''; desenhar(); }

  /* ---------- entrar e sair ---------- */
  function entrar() {
    if (!configurado || estado.fase === 'entrando') return;
    if (!navigator.onLine) { por('saiu', 'Sem internet. Conecte para entrar na primeira vez.'); return; }
    por('entrando');
    if (noApp) { try { B.entrarGoogle(String(C.webClientId)); } catch (e) { por('saiu', 'Não consegui abrir o login do Google.'); } return; }
    var p = new firebase.auth.GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    auth.signInWithPopup(p).catch(falhou);
  }
  function falhou(e) {
    var c = (e && e.code) || '';
    var m = (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request' || c === 'auth/user-cancelled') ? ''
      : c === 'auth/network-request-failed' ? 'Sem internet. Conecte e tente de novo.'
      : c === 'auth/popup-blocked' ? 'O navegador bloqueou a janela do Google. Libere janelas (pop-ups) deste site e tente de novo.'
      : c === 'auth/unauthorized-domain' ? 'Este endereço ainda não foi liberado no Firebase (Domínios autorizados).'
      : 'Não consegui entrar. Tente de novo.';
    por('saiu', m);
  }
  // Login do app Android: o Android entrega o token do Google e o Firebase confere.
  function tokenNativo(t) {
    if (!configurado || typeof t !== 'string' || !t) return;
    auth.signInWithCredential(firebase.auth.GoogleAuthProvider.credential(t)).catch(falhou);
  }
  function erroNativo(m) { por('saiu', typeof m === 'string' ? m.slice(0, 200) : 'Não consegui entrar. Tente de novo.'); }

  /** Sai da conta. Os planos dela saem deste aparelho (continuam na nuvem). forcar: sem conferir o que falta subir. */
  function sair(forcar) {
    if (!uid) return Promise.resolve(true);
    var esperar = forcar ? Promise.resolve(true)
      : Promise.race([db.waitForPendingWrites().then(function () { return true; }), new Promise(function (r) { setTimeout(function () { r(false); }, 4000); })]);
    return esperar.then(function (ok) {
      if (!ok || (!forcar && faltaSubir())) { por(estado.fase, 'Ainda há planos esperando internet para subir. Conecte e tente sair de novo.'); return false; }
      var meu = uid, z = Z();
      if (z) {
        var saem = {};
        var fica = z.lerPlanos().filter(function (p) { if (p && p.dono === meu) { saem[p.id] = 1; z.removerOffline(p.id); return false; } return true; });
        z.gravarPlanos(fica); z.redesenharLista();
        if (saem[z.planoAberto()]) z.novoPlano();
      }
      gravarExc(lerExc().filter(function (e) { return e.dono !== meu; }));
      if (noApp) { try { B.sairGoogle(); } catch (e) {} }
      return auth.signOut().then(function () { return true; });
    });
  }
  function faltaSubir() {
    var z = Z(); if (!z || !ultimaNuvem) return false;
    if (lerExc().some(function (e) { return e.dono === uid; })) return true;
    return z.lerPlanos().some(function (p) { var x = ultimaNuvem[p.id]; return p && p.dono === uid && (!x || maisNovo(p.atualizado, x.atualizado)); });
  }

  /* ---------- sincronizar ---------- */
  function conciliar(s) {
    if (s.metadata.fromCache) { if (estado.fase !== 'bloqueada') por('offline'); return; }
    var z = Z(); if (!z) return;
    var lista = z.lerPlanos(), mapa = Object.create(null), mudou = false;
    lista.forEach(function (p) { if (p && typeof p.id === 'string') mapa[p.id] = p; });
    var exc = lerExc().filter(function (e) { return e.dono === uid; }).map(function (e) { return e.id; });
    var nuvem = Object.create(null);
    s.forEach(function (d) {
      var x = d.data() || {}; nuvem[d.id] = { atualizado: x.atualizado, excluido: x.excluido === true };
      var l = mapa[d.id];
      if (l && l.dono && l.dono !== uid) return;                    // plano de outra conta guardado aqui: não mexe
      if (x.excluido === true) {   // excluído em outro aparelho; se aqui foi editado depois, a edição vence e sobe de novo
        if (l && !maisNovo(l.atualizado, x.atualizado)) { delete mapa[d.id]; z.removerOffline(d.id); mudou = true; } return; }
      if (exc.indexOf(d.id) >= 0) return;                            // excluído aqui; a marca sobe logo abaixo
      if (l && !maisNovo(x.atualizado, l.atualizado)) { if (l.dono !== uid) { l.dono = uid; mudou = true; } return; }
      var o; try { o = JSON.parse(String(x.dados || '')); } catch (e) { return; }
      var v = z.validarPlano(o); if (!v || v.id !== d.id) return;
      mapa[d.id] = z.paraGuardar(v, uid); mudou = true;   // o plano aberto na tela não é trocado: ao salvar, vale o mais novo
    });
    ultimaNuvem = nuvem;
    if (mudou) guardar(z, mapa);
    empurrar();
  }

  /** Sobe o que é novo ou mais novo neste aparelho e as exclusões feitas aqui. */
  function empurrar() {
    var z = Z(); if (!z || !uid || !ultimaNuvem) return;
    var lista = z.lerPlanos(), envios = [], mudou = false, mapa = Object.create(null), limite = Date.now() + 10 * 60000;
    lista.forEach(function (p) {
      if (!p || typeof p.id !== 'string') return;
      mapa[p.id] = p;
      if (p.dono && p.dono !== uid) return;
      if (!ID_OK.test(p.id)) return;
      var x = ultimaNuvem[p.id];
      // relógio do aparelho adiantado: não deixa uma data do futuro vencer as outras edições para sempre
      if (tempo(p.atualizado) > limite) { p.atualizado = agora(); mudou = true; }
      if (!x || maisNovo(p.atualizado, x.atualizado)) {
        var dados = JSON.stringify(z.paraNuvem(p));
        if (dados.length > MAX_DADOS) return;
        var at = p.atualizado || agora();
        ultimaNuvem[p.id] = { atualizado: at, excluido: false };
        envios.push(ref(p.id).set({ dados: dados, atualizado: at, excluido: false, versao: 1 }));
      }
      if (p.dono !== uid) { p.dono = uid; mudou = true; }
    });
    var minhas = lerExc().filter(function (e) { return e.dono === uid; });
    minhas.forEach(function (e) {
      if (!ID_OK.test(e.id)) return;
      ultimaNuvem[e.id] = { atualizado: agora(), excluido: true };
      envios.push(ref(e.id).set({ dados: '', atualizado: agora(), excluido: true, versao: 1 }));
    });
    if (mudou) guardar(z, mapa);
    if (!envios.length) { por(navigator.onLine ? 'ok' : 'offline'); return; }
    por(navigator.onLine ? 'sincronizando' : 'offline');
    var enviadas = minhas.map(function (e) { return e.id; }), dono = uid;
    Promise.all(envios).then(function () {
      // só esquece as exclusões depois que o servidor confirmou (fechar o app sem internet não perde nada)
      if (enviadas.length) gravarExc(lerExc().filter(function (e) { return !(e.dono === dono && enviadas.indexOf(e.id) >= 0); }));
      if (uid) por('ok');
    }).catch(function (e) {
      if (e && e.code === 'permission-denied') por('bloqueada');
      else por('erro', 'Não consegui enviar os planos agora. Tento de novo na próxima mudança ou quando abrir o app.');
      ultimaNuvem = null;   // na próxima leitura da nuvem confere tudo de novo
    });
  }
  function guardar(z, mapa) {
    var l = Object.keys(mapa).map(function (k) { return mapa[k]; }).sort(function (a, b) { return tempo(b.atualizado) - tempo(a.atualizado); });
    z.gravarPlanos(l); z.redesenharLista();
  }

  /** Apaga da nuvem todos os planos desta conta (ficam só marcas de exclusão, sem dados) e sai. */
  function apagarNuvem() {
    var z = Z(); if (!uid || !z || !ultimaNuvem) return Promise.resolve(false);
    var ids = Object.create(null);
    Object.keys(ultimaNuvem).forEach(function (id) { if (!ultimaNuvem[id].excluido) ids[id] = 1; });
    z.lerPlanos().forEach(function (p) { if (p && p.dono === uid && ID_OK.test(p.id)) ids[p.id] = 1; });
    var at = agora();
    return Promise.all(Object.keys(ids).map(function (id) { return ref(id).set({ dados: '', atualizado: at, excluido: true, versao: 1 }); }))
      .then(function () { return sair(true); })
      .catch(function () { por(estado.fase, 'Não consegui apagar agora. Conecte à internet e tente de novo.'); return false; });
  }

  /* Avisos do planejador */
  function mudou() { if (uid && ultimaNuvem) empurrar(); }
  function excluido(id, dono) {
    if (!dono || typeof id !== 'string') return;
    var l = lerExc().filter(function (e) { return e.id !== id; }); l.push({ id: id, dono: dono }); gravarExc(l);
    if (dono === uid) mudou();
  }

  /* ---------- tela "Conta" ---------- */
  var TXT = {
    arquivo: 'Para ver os mesmos planos no PC e no celular, use o planejador do site zenite-voo.github.io e entre com a sua conta Google.',
    'sem-config': 'A sincronização entre PC e celular ainda não foi configurada nesta versão.',
    saiu: 'Entre com a sua conta Google para ver os mesmos planos no PC e no celular. Cada conta vê só os próprios planos, e só entram contas liberadas pela Zenite.',
    entrando: 'Abrindo o login do Google…',
    sincronizando: 'Sincronizando os planos…',
    ok: 'Planos sincronizados. O que você salvar aqui aparece nos outros aparelhos desta conta.',
    offline: 'Sem internet. Os planos ficam guardados aqui e sobem sozinhos quando a internet voltar.',
    bloqueada: 'Esta conta não está liberada no Zenite Voo. Peça para incluírem o seu e-mail na lista e entre de novo.',
    erro: 'Não consegui sincronizar agora.'
  };
  function desenhar() {
    var b = $('bConta'); if (!b) return;
    var dentro = !!uid;
    b.classList.toggle('conectado', dentro && estado.fase === 'ok');
    b.classList.toggle('alerta', estado.fase === 'bloqueada' || estado.fase === 'erro');
    b.setAttribute('aria-label', dentro ? 'Conta: ' + estado.email + '. ' + TXT[estado.fase] : 'Conta e sincronização');
    var t = $('cTexto'); if (!t) return;
    $('cEmail').textContent = dentro ? 'Conectado como ' + estado.email : '';
    $('cEmail').hidden = !dentro;
    t.textContent = TXT[estado.fase] || '';
    var m = $('cMsg'); m.textContent = estado.msg; m.hidden = !estado.msg;
    $('cEntrar').hidden = dentro || !configurado;
    $('cEntrar').disabled = estado.fase === 'entrando';
    $('cSair').hidden = !dentro;
    $('cApagar').hidden = !dentro || estado.fase === 'bloqueada';
  }
  function ligarTela() {
    var b = $('bConta'); if (!b) return;
    b.addEventListener('click', function () { desenhar(); if (window.Motion) Motion.openSheet('#folhaConta'); });
    $('cEntrar').addEventListener('click', entrar);
    var ap = $('cApagar');
    ap.addEventListener('click', function () {
      if (ap.dataset.conf !== '1') { ap.dataset.conf = '1'; ap.textContent = 'Toque de novo: apaga os planos desta conta em todos os aparelhos';
        setTimeout(function () { if (ap.isConnected) { ap.dataset.conf = ''; ap.textContent = 'Apagar meus planos da nuvem'; } }, 5000); return; }
      ap.dataset.conf = ''; ap.textContent = 'Apagar meus planos da nuvem';
      if (!navigator.onLine) { por(estado.fase, 'Conecte à internet para apagar os planos da nuvem.'); return; }
      apagarNuvem().then(function (ok) { if (ok && window.Motion) Motion.success('Planos apagados da nuvem', { confete: false }); });
    });
    var s = $('cSair');
    s.addEventListener('click', function () {
      if (s.dataset.conf !== '1') {
        s.dataset.conf = '1'; s.textContent = 'Toque de novo: os planos desta conta saem deste aparelho';
        setTimeout(function () { if (s.isConnected) { s.dataset.conf = ''; s.textContent = 'Sair desta conta'; } }, 5000); return;
      }
      s.dataset.conf = ''; s.textContent = 'Sair desta conta';
      sair(false).then(function (ok) { if (ok && window.Motion) Motion.success('Você saiu da conta', { confete: false }); });
    });
    window.addEventListener('online', function () { if (uid && estado.fase === 'offline') por('sincronizando'); });
    window.addEventListener('offline', function () { if (uid) por('offline'); });
    desenhar();
  }

  /* ---------- início ---------- */
  if (configurado) {
    try {
      firebase.initializeApp({ apiKey: C.apiKey, authDomain: C.authDomain, projectId: C.projectId, appId: C.appId });
      auth = firebase.auth(); db = firebase.firestore();
      auth.onAuthStateChanged(function (u) {
        if (pararOuvir) { pararOuvir(); pararOuvir = null; }
        ultimaNuvem = null;
        if (!u) { uid = null; estado.email = ''; por('saiu', estado.fase === 'entrando' || estado.fase === 'saiu' ? estado.msg : ''); return; }
        uid = u.uid; estado.email = u.email || '';
        por('sincronizando');
        pararOuvir = db.collection('usuarios').doc(uid).collection('planos').onSnapshot({ includeMetadataChanges: true }, conciliar, function (e) {
          if (e && e.code === 'permission-denied') por('bloqueada');
          else por('erro', 'Não consegui ler os planos da nuvem. Feche e abra o app para tentar de novo.');
        });
      });
    } catch (e) { configurado = false; estado.fase = 'sem-config'; }
  }

  window.ZVNuvem = {
    uid: function () { return uid; },
    mudou: mudou, excluido: excluido, sair: sair,
    tokenNativo: tokenNativo, erroNativo: erroNativo
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ligarTela); else ligarTela();
})();
