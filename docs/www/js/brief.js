// Haarsha Architects: enquiry brief, one question at a time, answered with clicks only.
// The studio's rules (sizes it takes on, minimum budget per sq ft) live in RULES below.
// Values marked DRAFT are placeholders until Harsha confirms them (see the decisions list in the report).
(function () {
  'use strict';

  const RULES = {
    version: '2026-12-30-draft',
    // minimum budget per sq ft of built-up or fitted-out area (₹). Residential and interiors: from Harsha (30 Dec).
    rate: {
      'Architecture|Residential': 5000,
      'Architecture|Commercial': 3500,               // DRAFT
      'Architecture|Hospitality': 5000,              // DRAFT
      'Architecture|F&B': 4000,                      // DRAFT
      'Architecture|Multi-dwelling or development': 3000, // DRAFT
      'Interiors|Residential interiors': 5000,
      'Interiors|Commercial interiors': 3000,        // DRAFT
      'Interiors|F&B interiors': 3500                // DRAFT
    },
    // plot sizes offered (sq ft): nothing below 1,000
    plots: [[1000, 2000], [2000, 3000], [3000, 4000], [4000, 5000], [5000, 6000], [6000, 7000], [7000, 10000], [10000, 0]],
    // smallest built-up area offered for a plot: Harsha's example, 1,000-2,000 plot -> from 4,000. Larger plots: DRAFT, twice the plot.
    minBuiltUp: (plotFrom, residential) => Math.max(residential ? 4000 : 2000, plotFrom * 2),
    builtUpSteps: [2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 12000, 15000, 20000, 25000, 30000],
    builtUpChoices: 7,
    // interiors: area being fitted out. Residential from 2,000 sq ft (Harsha: under 2,000 is not taken up). DRAFT for others.
    interiorAreas: { 'Residential interiors': [2000, 3000, 4000, 5000, 6000, 8000, 10000], 'Commercial interiors': [1500, 2500, 4000, 6000, 10000, 20000], 'F&B interiors': [1000, 2000, 3000, 5000, 8000] },
    multiAreas: [10000, 25000, 50000, 100000, 250000],
    // budget buttons: the minimum, then steps above it. DRAFT spacing for Harsha to confirm.
    budgetSteps: [1, 1.25, 1.5, 2]
  };

  const n = v => v.toLocaleString('en-IN');
  const sq = v => n(v) + ' sq ft';
  const money = v => {
    if (v >= 1e7) { const c = Math.round(v / 2.5e6) / 4; return '₹' + (Number.isInteger(c) ? c : c.toFixed(2).replace(/0$/, '')) + ' crore'; }
    const l = Math.round(v / 5e5) * 5; return '₹' + l + ' lakh';
  };
  const roundBudget = v => v >= 1e7 ? Math.round(v / 2.5e6) * 2.5e6 : Math.round(v / 5e5) * 5e5;

  // ---- the questions. Each: id, ask, when(answers), options(answers) -> [{v, label, data?}] or text: true
  const Q = [
    { id: 'need', ask: 'What do you need?', options: () => ['Architecture', 'Interiors'].map(v => ({ v, label: v === 'Architecture' ? 'Architecture: design of a new building' : 'Interiors: design of the inside of a space' })) },
    { id: 'sector', ask: 'What kind of project?', options: a => (a.need === 'Architecture'
      ? ['Residential', 'Commercial', 'Hospitality', 'F&B', 'Multi-dwelling or development', 'Urban or master planning']
      : ['Residential interiors', 'Commercial interiors', 'F&B interiors']).map(v => ({ v, label: ({ 'F&B': 'Restaurant, café or bar (F&B)', 'F&B interiors': 'Restaurant, café or bar interiors', 'Multi-dwelling or development': 'Apartments, villas or a development' })[v] || v })) },
    { id: 'kind', ask: 'What type of home?', when: a => a.sector === 'Residential' || a.sector === 'Residential interiors', options: () => ['Independent house', 'Apartment'].map(v => ({ v, label: v })) },
    { id: 'plot', ask: 'What is the plot size?', when: a => a.need === 'Architecture' && !['Urban or master planning', 'Multi-dwelling or development'].includes(a.sector),
      options: () => RULES.plots.map(([f, t]) => ({ v: t ? `${f}-${t}` : `${f}+`, label: t ? `${n(f)} to ${sq(t)}` : `${sq(f)} and above`, data: { from: f } })) },
    { id: 'area', ask: a => a.need === 'Interiors' ? 'About how big is the space?' : a.sector === 'Multi-dwelling or development' ? 'About how much will be built in total?' : 'About how much do you plan to build (built-up area)?',
      when: a => a.sector !== 'Urban or master planning',
      options: a => {
        let L;
        if (a.need === 'Interiors') L = RULES.interiorAreas[a.sector] || RULES.interiorAreas['Residential interiors'];
        else if (a.sector === 'Multi-dwelling or development') L = RULES.multiAreas;
        else { const from = RULES.minBuiltUp(a._plotFrom || 1000, a.sector === 'Residential'); L = RULES.builtUpSteps.filter(s => s >= from).slice(0, RULES.builtUpChoices); }
        return L.map((s, i) => ({ v: String(s), label: i === L.length - 1 ? `${sq(s)} or more` : `About ${sq(s)}`, data: { sqft: s } }));
      } },
    { id: 'budget', ask: 'What budget are you planning for the whole project?', when: a => a.sector !== 'Urban or master planning' && rateOf(a) > 0,
      options: a => {
        const min = roundBudget((a._sqft || 0) * rateOf(a)), seen = new Set();
        return RULES.budgetSteps.map((k, i, all) => ({ amt: roundBudget(min * k), last: i === all.length - 1 })).filter(x => !seen.has(x.amt) && seen.add(x.amt))
          .map(x => ({ v: String(x.amt), label: x.last ? `${money(x.amt)} or more` : money(x.amt), data: { amount: x.amt } }));
      } },
    { id: 'scale', ask: 'How large is the site?', when: a => a.sector === 'Urban or master planning', options: () => ['Up to 5 acres', '5 to 25 acres', '25 to 100 acres', 'Over 100 acres'].map(v => ({ v, label: v })) },
    { id: 'region', ask: 'Where is the project?', options: () => ['In Bengaluru', 'Elsewhere in Karnataka', 'Outside Karnataka'].map(v => ({ v, label: v })) },
    { id: 'zone', ask: 'Which part of Bengaluru?', when: a => a.region === 'In Bengaluru', options: () => ['North', 'South', 'East', 'West', 'Central'].map(v => ({ v, label: v + ' Bengaluru' })) },
    { id: 'setting', ask: 'Is it within the city or on the outskirts?', when: a => a.region === 'In Bengaluru', options: () => ['Within the city', 'Outskirts or rural'].map(v => ({ v, label: v })) },
    { id: 'city', ask: 'Which town or city?', when: a => a.region && a.region !== 'In Bengaluru', text: true },
    { id: 'timeline', ask: 'When would you like to start?', options: () => ['Ready to start now', 'In the next 3 months', 'In 3 to 6 months', 'Later this year or next', 'Just exploring'].map(v => ({ v, label: v })) },
    { id: 'heard', ask: 'How did you hear about us?', when: a => !a._src, options: () => ['Instagram', 'Referral from someone we worked with', 'Google', 'Saw one of our buildings', 'Other'].map(v => ({ v, label: v })) }
  ];
  function rateOf(a) { return RULES.rate[`${a.need}|${a.sector}`] || 0; }

  // ---- engine
  function Brief(root, opts) {
    const A = {}, H = [];               // answers, history of question ids
    const src = (opts.src || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 60);
    if (src) A._src = src;
    const ask = q => typeof q.ask === 'function' ? q.ask(A) : q.ask;
    const live = () => Q.filter(q => !q.when || q.when(A));
    const nextQ = () => live().find(q => !(q.id in A));
    function clearAfter(id) {       // changing an earlier answer clears the later ones
      const i = Q.findIndex(q => q.id === id);
      Q.slice(i + 1).forEach(q => { delete A[q.id]; });
      for (let k = H.length - 1; k >= 0; k--) if (!(H[k] in A) || Q.findIndex(q => q.id === H[k]) > i) H.splice(k, 1);
      sync();
    }
    function sync() { if (!('plot' in A)) delete A._plotFrom; if (!('area' in A)) delete A._sqft; if (!('budget' in A)) delete A._amount; }
    function pick(q, o) {
      clearAfter(q.id);
      A[q.id] = o.v;
      if (q.id === 'plot') A._plotFrom = o.data.from;
      if (q.id === 'area') A._sqft = o.data.sqft;
      if (q.id === 'budget') A._amount = o.data.amount;
      H.push(q.id);
      render();
    }
    function back() {
      const id = H.pop(); if (!id) { opts.onBack?.(); return; }
      clearAfter(id); delete A[id]; sync(); render();
    }
    function render() {
      const q = nextQ(), total = live().length, done = live().filter(x => x.id in A).length;
      root.textContent = '';
      const bar = el('p', 'bprog', q ? `Question ${done + 1}` : 'All set');
      root.append(bar);
      if (!q) { root.append(el('p', 'bsum', summaryText()), actions()); opts.onComplete?.(result()); return; }
      const h = el('h2', 'bask', ask(q)); h.id = 'bq-' + q.id; h.tabIndex = -1; root.append(h);
      if (q.text) {
        const wrap = el('div', 'f'), inp = document.createElement('input');
        inp.name = 'b_' + q.id; inp.maxLength = 80; inp.autocomplete = 'address-level2'; inp.setAttribute('aria-labelledby', h.id);
        const go = el('button', 'btn', 'Continue'); go.type = 'button';
        const e = el('p', 'err', '');
        go.addEventListener('click', () => { const v = inp.value.trim().replace(/\s+/g, ' '); if (v.length < 2) { e.textContent = 'Type the town or city.'; inp.focus(); return; } pick(q, { v: v.slice(0, 80) }); });
        inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); go.click(); } });
        wrap.append(inp, e); root.append(wrap, actions(go)); setTimeout(() => inp.focus(), 0);
      } else {
        const list = el('div', 'opts bopts'); list.setAttribute('role', 'group'); list.setAttribute('aria-labelledby', h.id);
        q.options(A).forEach(o => { const b = el('button', 'bopt', o.label); b.type = 'button'; b.addEventListener('click', () => pick(q, o)); list.append(b); });
        root.append(list, actions());
        setTimeout(() => h.focus({ preventScroll: true }), 0);
      }
      if (H.length) root.append(recap());
    }
    function actions(extra) {
      const p = el('p', 'actions');
      if (H.length || opts.onBack) { const b = el('button', 'btn ghost', 'Back'); b.type = 'button'; b.addEventListener('click', back); p.append(b); }
      if (extra) p.append(extra);
      return p;
    }
    function recap() { const d = el('p', 'note brecap', 'So far: ' + parts().join(' · ')); return d; }
    function parts() {
      const P = [];
      if (A.need) P.push(A.need);
      if (A.sector) P.push(A.sector.replace(' interiors', ''));
      if (A.kind) P.push(A.kind);
      if (A.plot) P.push('plot ' + labelOf('plot'));
      if (A.area) P.push(labelOf('area').replace(/^About /, ''));
      if (A.budget) P.push('budget ' + labelOf('budget'));
      if (A.scale) P.push(A.scale);
      if (A.zone) P.push(A.zone + ' Bengaluru' + (A.setting ? ` (${A.setting.toLowerCase()})` : ''));
      if (A.city) P.push(A.city + (A.region === 'Elsewhere in Karnataka' ? ', Karnataka' : ''));
      if (A.timeline) P.push(A.timeline);
      return P;
    }
    function labelOf(id) { const q = Q.find(x => x.id === id); return (q.options(A).find(o => o.v === A[id]) || {}).label || A[id]; }
    function summaryText() { return parts().join(' · '); }
    function result() {
      const loc = A.region === 'In Bengaluru' ? `${A.zone} Bengaluru (${(A.setting || '').toLowerCase()})` : `${A.city || ''}${A.region === 'Elsewhere in Karnataka' ? ', Karnataka' : A.region ? ' (outside Karnataka)' : ''}`;
      const size = [A.plot && 'Plot ' + labelOf('plot'), A.area && (A.need === 'Interiors' ? 'Area ' : 'Built-up ') + labelOf('area').replace(/^About /, ''), A.scale].filter(Boolean).join('; ');
      return {
        project_type: [A.need, A.sector, A.kind].filter(Boolean).join(' · '),
        location: loc, size, timeline: A.timeline || '', budget: A.budget ? labelOf('budget') : '',
        source: A._src ? 'Ad: ' + A._src : (A.heard || ''),
        brief: {
          v: RULES.version, need: A.need || '', sector: A.sector || '', kind: A.kind || '',
          plot: A.plot || '', plot_from: A._plotFrom || null, sqft: A._sqft || null, scale: A.scale || '',
          budget_min: A._amount || null, budget_label: A.budget ? labelOf('budget') : '',
          region: A.region || '', zone: A.zone || '', setting: A.setting || '', city: A.city || '',
          timeline: A.timeline || '', heard: A.heard || '', src: A._src || ''
        }
      };
    }
    function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    // preset from a link, e.g. ?need=interiors or ?type=Apartment or villa interiors (old links)
    if (opts.preset) { const p = String(opts.preset).toLowerCase(); if (/interior/.test(p)) A.need = 'Interiors', H.push('need'); else if (/arch|home|house|office|hotel|clinic/.test(p)) A.need = 'Architecture', H.push('need'); }
    render();
    return { result, answers: () => Object.assign({}, A), reset: () => { Object.keys(A).forEach(k => { if (k !== '_src') delete A[k]; }); H.length = 0; render(); } };
  }

  window.HABrief = { RULES, Q, Brief, money, rateOf };
})();
