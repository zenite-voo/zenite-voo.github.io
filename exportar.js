/* Zenite Voo · exportar o plano (Litchi CSV/KML, KML para QGIS, arquivo do plano).
   No app Android grava em Downloads/Zenite Voo pela ponte; no navegador do PC baixa normal.
   Usa o planejador pela ponte window.ZV (carregue depois de planejador.js). */
{
  const $ = id => document.getElementById(id);
  // No app Android: grava em Downloads/Zenite Voo pela ponte. No navegador do PC: download normal.
  function exportar(arquivos, titulo) {
    const B = window.AndroidBridge;
    if (B && B.salvarArquivo) {
      let erro = '';
      arquivos.forEach((a, i) => { if (!erro) erro = B.salvarArquivo(a.nome, a.conteudo, i === 0); });
      const st = $('stExport'); st.hidden = false;
      if (erro) { st.textContent = erro; Motion.erro($('stExport')); return; }
      const naPastaDoApp = B.pastaExportacao && B.pastaExportacao() === 'app';
      st.textContent = (arquivos.length > 1 ? arquivos.length + ' arquivos salvos' : 'Arquivo salvo') +
        (naPastaDoApp ? ' na pasta do app. Use Compartilhar para mandar ao Drive, WhatsApp ou Litchi.' : ' em Downloads › Zenite Voo.');
      $('bCompartilhar').hidden = false;
    } else {
      arquivos.forEach((a, i) => setTimeout(() => baixar(a.nome, a.conteudo, a.tipo), i * 400));
    }
    Motion.success(titulo, { confete: false });
  }
  function baixar(nomeArq, conteudo, tipo) {
    const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    const a = document.createElement('a'); a.href = url; a.download = nomeArq; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  const nomeSeguro = () => (ZV.plano().nome || 'plano').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 _.-]/g, '').trim().replace(/\s+/g, ' ').slice(0, 60) || 'plano';
  const KML_T = 'application/vnd.google-earth.kml+xml';
  $('bKml').addEventListener('click', () => exportar([{ nome: nomeSeguro() + ' - voo.kml', conteudo: Missao.gerarKML(ZV.plano().nome, ZV.plano().area, ZV.resultado()), tipo: KML_T }], 'KML exportado'));
  $('bJson').addEventListener('click', () => exportar([{ nome: nomeSeguro() + '.json', conteudo: JSON.stringify(ZV.arquivo(), null, 1), tipo: 'application/json' }], 'Plano exportado'));
  function partesLitchi() {
    const p = ZV.parametros();
    return Missao.gerarLitchi(ZV.plano().nome, ZV.resultado(), Number(p.altura), Number(p.velocidade));
  }
  const nomeParte = (k, n, ext) => nomeSeguro() + ' - Litchi' + (n > 1 ? ' parte ' + (k + 1) + ' de ' + n : '') + '.' + ext;
  $('bLitchiCsv').addEventListener('click', () => {
    if (!ZV.pronto()) return;
    const ps = partesLitchi();
    exportar(ps.map((x, k) => ({ nome: nomeParte(k, ps.length, 'csv'), conteudo: x.csv, tipo: 'text/csv' })), ps.length > 1 ? ps.length + ' missões para o Litchi' : 'Missão para o Litchi');
  });
  $('bLitchiKml').addEventListener('click', () => {
    if (!ZV.pronto()) return;
    const ps = partesLitchi();
    exportar(ps.map((x, k) => ({ nome: nomeParte(k, ps.length, 'kml'), conteudo: x.kml, tipo: KML_T })), ps.length > 1 ? ps.length + ' missões para o Litchi' : 'Missão para o Litchi');
  });
  $('bCompartilhar').addEventListener('click', () => {
    const r = window.AndroidBridge && window.AndroidBridge.compartilharExportados ? window.AndroidBridge.compartilharExportados() : '';
    if (r) { $('stExport').hidden = false; $('stExport').textContent = r; }
  });

}
