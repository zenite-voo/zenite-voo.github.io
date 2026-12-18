/* Zenite Voo · funções usadas pelo planejador e pela tela de voo (carregue antes dos outros scripts) */
(function () {
  'use strict';
  var OFFLINE = 'zenite-voo-offline-v1';

  /** Imagens de satélite (z, x, y) da área + margem de ~400 m, zoom 13 a 18. Para em 4000 imagens. */
  function tilesDaArea(area) {
    var minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
    area.forEach(function (p) { var lo = p[0], la = p[1]; minLat = Math.min(minLat, la); maxLat = Math.max(maxLat, la); minLon = Math.min(minLon, lo); maxLon = Math.max(maxLon, lo); });
    var m = 0.004; minLat -= m; maxLat += m; minLon -= m; maxLon += m;
    var tx = function (lo, z) { return Math.floor((lo + 180) / 360 * Math.pow(2, z)); };
    var ty = function (la, z) { var r = la * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z)); };
    var lista = [];
    for (var z = 13; z <= 18; z++) {
      var x0 = tx(minLon, z), x1 = tx(maxLon, z), y0 = ty(maxLat, z), y1 = ty(minLat, z), parte = [];
      for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) parte.push([z, x, y]);
      if (lista.length + parte.length > 4000) break;
      lista = lista.concat(parte);
    }
    return lista;
  }

  /** Resumo curto (hash) de um texto: identifica a área de um plano ou um plano de voo. */
  function hash(txt) { var h = 5381; for (var i = 0; i < txt.length; i++) h = ((h << 5) + h + txt.charCodeAt(i)) | 0; return h >>> 0; }

  /** Os selos "Pronto offline" deixam de valer (o app apagou imagens antigas para não passar de 500 MB). */
  function esquecerOffline() { try { localStorage.removeItem(OFFLINE); } catch (e) {} }

  /* Tema: automático (segue o celular), sol (claro com contraste alto, para campo) ou escuro. */
  var TEMAS = ['auto', 'sol', 'escuro'], ROTULO = { auto: 'Tema automático', sol: 'Tema para sol forte', escuro: 'Tema escuro' };
  function lerTema() { try { var t = localStorage.getItem('zenite-voo-tema'); return TEMAS.indexOf(t) >= 0 ? t : 'auto'; } catch (e) { return 'auto'; } }
  function aplicarTema(t) {
    var h = document.documentElement;
    h.classList.toggle('tema-sol', t === 'sol'); h.classList.toggle('tema-escuro', t === 'escuro');
    var cor = document.querySelector('meta[name=theme-color]'); if (cor) cor.setAttribute('content', t === 'sol' ? '#ffffff' : '#0B2545');
    var b = document.getElementById('bTema');
    if (b) { b.setAttribute('aria-label', ROTULO[t] + '. Toque para trocar.'); b.title = ROTULO[t]; b.dataset.tema = t; }
  }
  function trocarTema() {
    var t = TEMAS[(TEMAS.indexOf(lerTema()) + 1) % TEMAS.length];
    try { localStorage.setItem('zenite-voo-tema', t); } catch (e) {}
    aplicarTema(t); return ROTULO[t];
  }
  aplicarTema(lerTema());
  document.addEventListener('DOMContentLoaded', function () { aplicarTema(lerTema()); });

  window.ZVComum = { tilesDaArea: tilesDaArea, hash: hash, OFFLINE: OFFLINE, esquecerOffline: esquecerOffline, trocarTema: trocarTema, aplicarTema: function () { aplicarTema(lerTema()); } };
})();
