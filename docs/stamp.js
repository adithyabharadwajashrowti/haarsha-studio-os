// "Not for construction": any drawing sent or downloaded before it is issued for construction (GFC) carries a stamp on
// every page, so an advance copy can never be built from by mistake. PDFs are stamped with pdf-lib (served from this
// site, loaded only when needed); photos and image drawings are stamped on a canvas. The original file is not changed.
(function () {
  const LIB = 'vendor/pdf-lib-1.17.1.min.js';
  let loading = null;
  const lib = () => window.PDFLib ? Promise.resolve(window.PDFLib) : (loading = loading || new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = LIB; s.async = true;
    s.onload = () => window.PDFLib ? ok(window.PDFLib) : no(new Error('The PDF tool did not load'));
    s.onerror = () => { loading = null; no(new Error('The PDF tool could not be loaded. Check the connection and try again.')); };
    document.head.appendChild(s);
  }));
  HA.stampLib = lib;

  // a drawing is an advance copy unless it has been issued for construction
  HA.isAdvance = d => !d || HA.dwState?.(d) !== 'Issued' || (!!d.purpose && d.purpose !== 'GFC');
  HA.STAMP_TEXT = 'ADVANCE COPY - NOT FOR CONSTRUCTION';
  const line2 = info => [info?.no, info?.rev, info?.purpose ? 'for ' + info.purpose : '', 'issued ' + HA.fd(HA.today())].filter(Boolean).join('  ·  ').replace(/·/g, '-');

  async function stampPdf(bytes, info) {
    const { PDFDocument, StandardFonts, rgb, degrees } = await lib();
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
    const bold = await doc.embedFont(StandardFonts.HelveticaBold), reg = await doc.embedFont(StandardFonts.Helvetica);
    const red = rgb(0.78, 0.1, 0.1), sub = line2(info);
    for (const page of doc.getPages()) {
      const { width: w, height: h } = page.getSize(), diag = Math.hypot(w, h);
      const size = Math.max(14, Math.min(96, diag * 0.75 / Math.max(1, bold.widthOfTextAtSize(HA.STAMP_TEXT, 1))));
      const ang = Math.atan2(h, w), tw = bold.widthOfTextAtSize(HA.STAMP_TEXT, size);
      // across the middle of the sheet, readable but not hiding the drawing
      page.drawText(HA.STAMP_TEXT, { x: w / 2 - Math.cos(ang) * tw / 2 + Math.sin(ang) * size / 3, y: h / 2 - Math.sin(ang) * tw / 2 - Math.cos(ang) * size / 3,
        size, font: bold, color: red, opacity: 0.28, rotate: degrees(ang * 180 / Math.PI) });
      // and a band along the bottom edge that survives cropping and printing at small scale
      const bs = Math.max(8, Math.min(14, w / 70)), band = bs * 2.4;
      page.drawRectangle({ x: 0, y: 0, width: w, height: band, color: rgb(1, 1, 1), opacity: 0.85 });
      page.drawText(HA.STAMP_TEXT, { x: bs, y: band / 2 - bs / 3, size: bs, font: bold, color: red });
      page.drawText(sub, { x: bs * 2 + bold.widthOfTextAtSize(HA.STAMP_TEXT, bs), y: band / 2 - bs / 3, size: bs * 0.85, font: reg, color: rgb(0.2, 0.2, 0.2) });
    }
    doc.setSubject(HA.STAMP_TEXT); doc.setKeywords(['advance copy', 'not for construction']);
    return new Blob([await doc.save()], { type: 'application/pdf' });
  }

  async function stampImage(blob, info) {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    const w = c.width, h = c.height, ang = Math.atan2(h, w), diag = Math.hypot(w, h);
    g.save(); g.translate(w / 2, h / 2); g.rotate(-ang);
    let size = diag / 18; g.font = `bold ${size}px sans-serif`;
    const tw = g.measureText(HA.STAMP_TEXT).width; if (tw > diag * 0.85) { size *= diag * 0.85 / tw; g.font = `bold ${size}px sans-serif`; }
    g.fillStyle = 'rgba(200,25,25,.30)'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(HA.STAMP_TEXT, 0, 0); g.restore();
    const bs = Math.max(12, w / 60), band = bs * 2.4;
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(0, h - band, w, band);
    g.font = `bold ${bs}px sans-serif`; g.fillStyle = '#c81919'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(HA.STAMP_TEXT + '   ' + line2(info), bs, h - band / 2);
    return await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('The image could not be stamped')), 'image/jpeg', 0.9));
  }

  // returns { blob, name, mime } for an advance copy. Files that cannot carry a stamp (DWG, DXF) are refused:
  // send a PDF of the drawing instead.
  HA.advanceCopy = async (blob, name, info) => {
    const n = String(name || 'drawing'), t = blob.type || '';
    const base = n.replace(/\.[^.]+$/, '');
    if (t === 'application/pdf' || /\.pdf$/i.test(n)) return { blob: await stampPdf(await blob.arrayBuffer(), info), name: base + ' (advance copy).pdf', mime: 'application/pdf' };
    if (/^image\/(jpeg|png|webp)$/.test(t) || /\.(jpe?g|png|webp)$/i.test(n)) return { blob: await stampImage(blob, info), name: base + ' (advance copy).jpg', mime: 'image/jpeg' };
    throw new Error('Only PDFs and images can be stamped. Save the drawing as a PDF to send an advance copy.');
  };

  // download a stamped copy of a stored document (from the drawing register, the documents or the chat card)
  HA.A.advdl = async el => {
    const d = (HA.db().docs || []).find(x => x.id === el.dataset.id); if (!d) return;
    const path = d.file || d.revs?.[d.revs.length - 1]?.file;
    if (!path && !HA.blobFiles?.[d.id]) { HA.toast('This document has no stored file yet'); return; }
    HA.toast('Preparing the advance copy…');
    try {
      const blob = HA.blobFiles?.[d.id] || await HA.docFiles.blob(path);
      const dw = (HA.db().drawings || []).find(x => x.id === el.dataset.dw);
      const out = await HA.advanceCopy(blob, d.name, dw ? { no: dw.no, rev: dw.rev, purpose: dw.purpose } : {});
      const u = URL.createObjectURL(out.blob), a = Object.assign(document.createElement('a'), { href: u, download: out.name });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
      HA.act?.('drawing', `Advance copy downloaded: ${d.name}`, d.pid); HA.save();
    } catch (e) { HA.toast(String(e.message || e)); }
  };
})();
