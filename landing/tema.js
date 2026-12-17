// Modo claro/escuro: vale a escolha salva no botão; sem escolha, segue o aparelho.
// Carregado no <head> (sem defer) para a página já abrir no tema certo, sem piscar.
(function () {
  var CHAVE = 'larissa-tema';
  var raiz = document.documentElement;
  var consulta = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;

  function salvo() {
    try { var v = localStorage.getItem(CHAVE); return v === 'escuro' || v === 'claro' ? v : null; } catch (e) { return null; }
  }
  function escuroAgora() {
    var s = salvo();
    return s ? s === 'escuro' : !!(consulta && consulta.matches);
  }
  function aplicar() {
    var escuro = escuroAgora();
    if (escuro) raiz.setAttribute('data-tema', 'escuro'); else raiz.removeAttribute('data-tema');
    var cor = document.querySelector('meta[name="theme-color"]');
    if (cor) cor.setAttribute('content', escuro ? '#16120f' : '#efebe5');
    var b = document.querySelector('.tema-botao');
    if (b) {
      b.setAttribute('aria-pressed', escuro ? 'true' : 'false');
      b.setAttribute('aria-label', escuro ? 'Voltar ao modo claro' : 'Ativar o modo escuro');
      b.setAttribute('title', escuro ? 'Modo claro' : 'Modo escuro');
    }
  }
  aplicar();
  if (consulta && consulta.addEventListener) consulta.addEventListener('change', aplicar);
  document.addEventListener('DOMContentLoaded', function () {
    aplicar();
    var b = document.querySelector('.tema-botao');
    if (!b) return;
    b.addEventListener('click', function () {
      try { localStorage.setItem(CHAVE, escuroAgora() ? 'claro' : 'escuro'); } catch (e) { /* sem armazenamento: vale só nesta visita */ }
      if (!salvo()) { if (escuroAgora()) raiz.removeAttribute('data-tema'); else raiz.setAttribute('data-tema', 'escuro'); }
      aplicar();
    });
  });
})();
