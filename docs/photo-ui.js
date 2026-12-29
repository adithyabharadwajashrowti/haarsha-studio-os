// Photography layer: real project photos, galleries and a lightbox.
(function () {
  const esc = HA.esc, $ = HA.$;
  // photos are keyed by the demo ids; in live mode they are matched by project name (Brick Veil, Attavar Residence, Studio Luxe)
  const BYNAME = { 'brick veil': 'p1', 'attavar residence': 'p11', 'studio luxe': 'p12' };
  HA.credit = id => { if (HA.own(HA.CREDITS, id)) return HA.own(HA.CREDITS, id); const p = HA.proj && HA.proj(id); const k = p && HA.own(BYNAME, String(p.name || '').trim().toLowerCase()); return (k && HA.own(HA.CREDITS, k)) || ''; };
  HA.photos = id => { if (!HA.PHOTOS) return []; if (HA.own(HA.PHOTOS, id)) return HA.own(HA.PHOTOS, id); const p = HA.proj && HA.proj(id); const k = p && HA.own(BYNAME, String(p.name || '').trim().toLowerCase()); return (k && HA.own(HA.PHOTOS, k)) || []; };
  HA.img = (f, cap, big, cls) => `<img class="ph-img ${cls || ''}" src="img/${esc(f)}${esc(big ? '' : '-s')}.webp" ${big ? `srcset="img/${f}-s.webp 760w, img/${f}.webp 1800w" sizes="100vw"` : ''} alt="${esc(cap || '')}" loading="lazy" decoding="async">`;
  HA.cover = (p, big) => { const L = HA.photos(p.id); return L.length ? HA.img(L[0].f, p.name + ': ' + L[0].cap, big) : ''; };
  document.addEventListener('load', e => { if (e.target.tagName === 'IMG' && e.target.classList.contains('ph-img')) e.target.classList.add('in'); }, true);

  // portfolio card: photo-led when the project has photography
  const sketchCard = HA.pcard;
  HA.pcard = (p, i) => {
    const L = HA.photos(p.id); if (!L.length) return sketchCard(p, i).replace('class="pc2', 'class="pc2 drawn');
    const big = i % 5 === 0, pr = HA.progress(p), s = HA.state(p);
    return `<a class="pc2 photo ${big ? 'big' : ''}" href="#p-${esc(p.id)}"><div class="im">${HA.img(L[0].f, p.name + ': ' + L[0].cap, big)}</div><div class="sh"></div><div class="tp"><span class="eyebrow">${esc(p.cat)}</span><span class="pill">${s === 'Completed' ? 'Completed' + (p.end ? ' ' + (HA.pd(p.end)?.getFullYear() || '') : '') : esc(s)}</span></div>
      <div class="bt"><span class="eyebrow">${esc(p.code)} · Published work · ${L.length} photographs</span><h3>${esc(p.name)}</h3><div class="lo">${esc(p.site || '')}${p.bua ? ' · ' + HA.num(p.bua) + ' sq ft built' : ''}</div>
      <div class="ft"><span>${esc(p.stage)}</span><span>${pr}%</span></div><div class="pb"><i style="width:${pr}%"></i></div></div></a>`;
  };

  // case-study gallery
  HA.gallery = p => {
    const L = HA.photos(p.id); if (!L.length) return '';
    return `<section class="gal"><div class="shead"><div><span class="eyebrow">Photography</span><h2>The project in pictures</h2></div><span class="lnk">${L.length} photographs</span></div>
      <div class="galgrid">${L.map((x, i) => `<button class="gi ${x.h > x.w ? 'tall' : ''} ${i === 0 ? 'wide' : ''}" data-a="lightbox" data-id="${esc(p.id)}" data-i="${esc(i)}" aria-label="Open photo: ${esc(x.cap)}">${HA.img(x.f, x.cap, i === 0)}<span class="gcap">${esc(x.cap)}</span></button>`).join('')}</div>
      <p class="note credit">${esc(HA.credit(p.id))}</p></section>`;
  };

  // lightbox
  let lb = null;
  const draw = () => {
    const L = HA.photos(lb.id), x = L[lb.i], p = HA.proj(lb.id);
    $('layer').innerHTML = `<div class="lbx" role="dialog" aria-modal="true" aria-label="${esc(p.name)} photographs"><div class="lbtop"><span class="eyebrow">${esc(p.name)} · ${lb.i + 1} of ${L.length}</span><button class="lbx-x" data-a="lbclose" aria-label="Close">Close ✕</button></div>
      <figure><img src="img/${esc(x.f)}.webp" alt="${esc(x.cap)}" class="lbimg"><figcaption><span>${esc(x.cap)}</span><small>${esc(HA.credit(lb.id))}</small></figcaption></figure>
      <button class="lbnav prev" data-a="lbnav" data-id="-1" aria-label="Previous photo">‹</button><button class="lbnav next" data-a="lbnav" data-id="1" aria-label="Next photo">›</button>
      <div class="lbstrip">${L.map((y, k) => `<button data-a="lbgo" data-id="${esc(k)}" class="${k === lb.i ? 'on' : ''}" aria-label="${esc(y.cap)}"><img src="img/${esc(y.f)}-s.webp" alt=""></button>`).join('')}</div></div>`;
    $('layer').querySelector('.lbstrip .on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    $('layer').querySelector('.lbx-x').focus();
  };
  HA.A.lightbox = el => { lb = { id: el.dataset.id, i: +el.dataset.i || 0 }; draw(); };
  HA.A.lbnav = el => { const n = HA.photos(lb.id).length; lb.i = (lb.i + (+el.dataset.id) + n) % n; draw(); };
  HA.A.lbgo = el => { lb.i = +el.dataset.id; draw(); };
  HA.A.lbclose = () => { lb = null; HA.close(); };
  document.addEventListener('keydown', e => { if (!lb || !$('layer').querySelector('.lbx')) return; if (e.key === 'ArrowRight') HA.A.lbnav({ dataset: { id: 1 } }); else if (e.key === 'ArrowLeft') HA.A.lbnav({ dataset: { id: -1 } }); else if (e.key === 'Escape') lb = null; });

  HA.render();
})();
