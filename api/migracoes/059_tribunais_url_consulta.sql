-- Endereço da consulta pública do sistema do tribunal, para o botão "Abrir no eproc" do painel. O DataJud de alguns
-- tribunais chega com meses de atraso, e a equipe precisa conferir os andamentos no próprio sistema do tribunal.
-- Só https e domínio .jus.br (a restrição abaixo recusa o resto), e só preenchido com fonte oficial conferida: os
-- demais tribunais ficam sem botão até alguém conferir.
ALTER TABLE tribunais_sistemas
  ADD COLUMN url_consulta text CHECK (url_consulta IS NULL OR url_consulta ~ '^https://[a-z0-9.-]+\.jus\.br(/|$)');

-- TRF6: página oficial "Consulta eproc" do portal do TRF6 (https://portal.trf6.jus.br/consulta-eproc/), conferida em 14/12/2026.
UPDATE tribunais_sistemas SET url_consulta = 'https://portal.trf6.jus.br/consulta-eproc/', conferido_em = '2026-12-14' WHERE sigla = 'trf6';
