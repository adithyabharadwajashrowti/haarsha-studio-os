"""Import the studio's filled-in Excel workbook into Studio OS.

Usage:
  python import_studio.py "Studio OS - data templates.xlsx"            # check only: prints problems, writes import-report.txt
  python import_studio.py data.xlsx --out records.json                  # also writes the records as JSON
  python import_studio.py data.xlsx --push                              # writes to Supabase (needs env vars below)
  python import_studio.py data.xlsx --sql load/                         # or: SQL files to run in the Supabase SQL editor
  python import_studio.py --pc desktime-export.csv --push               # office PC usage from a monitoring tool export

Environment for --push:
  SUPABASE_URL=https://xxxx.supabase.co
  SUPABASE_SERVICE_KEY=<service_role key from Project settings -> API>   (keep this secret; never put it in the website)

Record ids are built from the codes in the sheets (project code, invoice number, team ID...), so running the
import again updates the same records instead of creating duplicates.
"""
import argparse, csv, datetime as dt, hashlib, json, os, re, sys, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sheets import SHEETS, FIRST_DATA_ROW, STAGES, ROLES, CATS, CONTACT_CATS, TASK_STATUS, PRI, TASK_CATS, INCOME_CATS, EXP_CATS, DISC, CH_STEPS

DEFAULT_STAGES = STAGES[:-1]   # without 'On Hold'
COLORS = ['#9a5b3d', '#57735c', '#4f6f8c', '#b07a3a', '#6d5b8c', '#3f7f7a', '#7a6a55', '#a0506a', '#5c6670', '#8a6a45']


class Report:
    def __init__(self): self.errors, self.warnings = [], []
    def err(self, sheet, row, msg): self.errors.append(f'{sheet}, row {row}: {msg}')
    def warn(self, sheet, row, msg): self.warnings.append(f'{sheet}, row {row}: {msg}')


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', str(s).strip().lower()).strip('-')


def as_text(v):
    if v is None: return ''
    if isinstance(v, float) and v.is_integer(): v = int(v)
    return str(v).strip()


def as_date(v):
    if v in (None, ''): return ''
    if isinstance(v, dt.datetime): return v.date().isoformat()
    if isinstance(v, dt.date): return v.isoformat()
    if isinstance(v, (int, float)) and 20000 < v < 80000:   # Excel serial number
        return (dt.date(1899, 12, 30) + dt.timedelta(days=int(v))).isoformat()
    s = str(v).strip()
    for f in ('%Y-%m-%d', '%d/%m/%Y', '%d-%m-%Y', '%d.%m.%Y', '%d/%m/%y', '%d-%b-%Y', '%d %b %Y', '%d %B %Y', '%b %d, %Y'):
        try: return dt.datetime.strptime(s, f).date().isoformat()
        except ValueError: pass
    raise ValueError(f'"{s}" is not a date I can read')


def as_num(v):
    """Accepts 2880000, '28,80,000', '₹28.8 L', '1.2 Cr', '45%'."""
    if v in (None, ''): return 0
    if isinstance(v, (int, float)): return float(v)
    s = str(v).strip().replace('₹', '').replace('Rs.', '').replace('Rs', '').replace(',', '').replace('%', '').strip()
    m = re.fullmatch(r'(-?[\d.]+)\s*(l|lakh|lakhs|lac|cr|crore|crores|k)?', s, re.I)
    if not m: raise ValueError(f'"{v}" is not a number I can read')
    n = float(m.group(1)); u = (m.group(2) or '').lower()
    return n * (100000 if u in ('l', 'lakh', 'lakhs', 'lac') else 10000000 if u.startswith('cr') else 1000 if u == 'k' else 1)


def pick(v, options):
    s = as_text(v)
    if not s: return ''
    for o in options:
        if o.lower() == s.lower(): return o
    for o in options:   # forgiving: 'construction' -> 'Construction / Site Execution'
        if s.lower() in o.lower(): return o
    raise ValueError(f'"{s}" is not one of: {", ".join(options)}')


def yn(v):
    return as_text(v).lower() in ('yes', 'y', 'true', '1', 'done', 'paid', 'sent')


def yn_strict(v):
    s = as_text(v).lower()
    if s in ('', 'no', 'n', 'false', '0', 'not done', 'pending', 'unpaid', 'draft', 'not sent'): return False
    if s in ('yes', 'y', 'true', '1', 'done', 'paid', 'sent'): return True
    raise ValueError(f'"{as_text(v)}" should be Yes or No')


def as_amount(v):
    n = as_num(v)
    if n < 0: raise ValueError('cannot be negative')
    return n


EMAIL_RE = re.compile(r'[^@\s]+@[^@\s]+\.[^@\s]+')


def read_workbook(path, rep):
    from openpyxl import load_workbook
    wb = load_workbook(path, data_only=True)
    out = {}
    for name, cols in SHEETS:
        if name not in wb.sheetnames: rep.warn(name, '-', 'sheet missing, skipped'); out[name] = []; continue
        ws = wb[name]; heads = [as_text(c.value) for c in ws[1]]
        idx = {}
        for h, *_ in cols:
            if h in heads: idx[h] = heads.index(h)
            else: rep.warn(name, 1, f'column "{h}" not found')
        rows = []
        for r_i, row in enumerate(ws.iter_rows(min_row=FIRST_DATA_ROW, values_only=True), FIRST_DATA_ROW):
            rec = {h: (row[i] if i < len(row) else None) for h, i in idx.items()}
            if all(v in (None, '') for v in rec.values()): continue
            rec['_row'] = r_i; rows.append(rec)
        out[name] = rows
    return out


def build(data, rep):
    R = {}   # collection -> {id: record}
    first_row = {}
    def put(col, rec, sheet=None, row=None, what=''):
        old = R.setdefault(col, {}).get(rec['id'])
        if sheet and old is not None:   # two rows that come out as the same record: never drop one silently
            if old == rec: rep.warn(sheet, row, f'same as row {first_row[(col, rec["id"])]}, loaded once')
            else: rep.err(sheet, row, f'same {what} as row {first_row[(col, rec["id"])]}: change one of them or remove the extra row')
            return
        if sheet: first_row[(col, rec['id'])] = row
        R[col][rec['id']] = rec
    def odd_date(sheet, row, label, d):
        if d and not (1990 <= int(d[:4]) <= 2100): rep.warn(sheet, row, f'{label} {d} looks wrong')
    def phone_chk(sheet, row, label, v):
        if v and len(re.sub(r'\D', '', v)) < 10: rep.warn(sheet, row, f'{label} "{v}" has fewer than 10 digits')

    def conv(sheet, row, fn, value, label, required=False):
        try:
            v = fn(value)
        except ValueError as e:
            rep.err(sheet, row, f'{label}: {e}'); return None
        if required and v in ('', None, 0):
            rep.err(sheet, row, f'{label} is missing')
        return v

    # team
    team = {}
    for i, r in enumerate(data.get('Team', [])):
        n = r['_row']; tid = as_text(r.get('ID')) or 'tm-' + slug(r.get('Name'))
        name = conv('Team', n, as_text, r.get('Name'), 'Name', True)
        role = conv('Team', n, lambda v: pick(v, ROLES), r.get('Role'), 'Role', True)
        if tid in team: rep.err('Team', n, f'ID {tid} is used twice')
        team[tid] = {'id': tid, 'name': name, 'role': role, 'email': as_text(r.get('Email')).lower(), 'phone': as_text(r.get('WhatsApp number')), 'color': COLORS[i % len(COLORS)]}
        if not team[tid]['email']: rep.warn('Team', n, f'{name} has no email, so they cannot sign in yet')
        elif not EMAIL_RE.fullmatch(team[tid]['email']): rep.err('Team', n, f'Email "{team[tid]["email"]}" does not look like an email address')
        phone_chk('Team', n, 'WhatsApp number', team[tid]['phone'])
    if not any(t['role'] == 'Principal Architect' for t in team.values()): rep.err('Team', '-', 'nobody has the role Principal Architect')
    principal = next((t['id'] for t in team.values() if t['role'] == 'Principal Architect'), '')
    for t in team.values(): put('team', t)
    def tm(sheet, n, v, label):
        v = as_text(v)
        if v and v not in team: rep.err(sheet, n, f'{label}: no team member with ID "{v}"'); return ''
        return v

    # clients and contacts
    contacts = {}
    for r in data.get('Clients and contacts', []):
        n = r['_row']; name = conv('Clients and contacts', n, as_text, r.get('Name'), 'Name', True)
        cid = as_text(r.get('ID')) or 'c-' + slug(name)
        if cid in contacts: rep.err('Clients and contacts', n, f'ID {cid} is used twice')
        contacts[cid] = {'id': cid, 'name': name, 'cat': conv('Clients and contacts', n, lambda v: pick(v, CONTACT_CATS), r.get('Category'), 'Category') or 'Existing Client',
                         'email': as_text(r.get('Email')), 'phone': as_text(r.get('Phone')), 'addr': as_text(r.get('Address')),
                         'owner': tm('Clients and contacts', n, r.get('Looked after by'), 'Looked after by') or principal,
                         'req': '', 'style': '', 'loc': '', 'budget': 0, 'ptype': '', 'source': 'Import', 'notes': as_text(r.get('Notes')), 'follow': '',
                         'history': [], 'created': dt.date.today().isoformat()}
        if contacts[cid]['email'] and not EMAIL_RE.fullmatch(contacts[cid]['email']): rep.warn('Clients and contacts', n, f'Email "{contacts[cid]["email"]}" does not look like an email address')
        phone_chk('Clients and contacts', n, 'Phone', contacts[cid]['phone'])
        put('contacts', contacts[cid])

    # projects
    projects = {}
    for i, r in enumerate(data.get('Projects', [])):
        n = r['_row']; code = conv('Projects', n, as_text, r.get('Project code'), 'Project code', True)
        if not code: continue
        pid = 'p-' + slug(code)
        if pid in projects: rep.err('Projects', n, f'project code {code} is used twice')
        client = as_text(r.get('Client ID'))
        if client and client not in contacts: rep.err('Projects', n, f'Client ID "{client}" is not in the Clients sheet'); client = ''
        if not client: rep.warn('Projects', n, 'no client linked')
        lead = tm('Projects', n, r.get('Project lead'), 'Project lead')
        others = [tm('Projects', n, x, 'Other team members') for x in as_text(r.get('Other team members')).split(',') if x.strip()]
        stage = conv('Projects', n, lambda v: pick(v, STAGES), r.get('Current stage'), 'Current stage') or 'New Inquiry'
        cat = conv('Projects', n, lambda v: pick(v, CATS), r.get('Category'), 'Category') or 'Residential'
        projects[pid] = {'id': pid, 'code': code, 'name': conv('Projects', n, as_text, r.get('Project name'), 'Project name', True), 'cat': cat, 'client': client,
                         'stage': stage, 'desc': as_text(r.get('Description')), 'site': as_text(r.get('Site address')),
                         'siteArea': conv('Projects', n, as_amount, r.get('Site area (sq ft)'), 'Site area') or 0,
                         'bua': conv('Projects', n, as_amount, r.get('Built-up area (sq ft)'), 'Built-up area') or 0,
                         'budget': conv('Projects', n, as_amount, r.get('Project budget (₹)'), 'Project budget') or 0,
                         'fee': conv('Projects', n, as_amount, r.get('Total fee (₹)'), 'Total fee') or 0,
                         'start': conv('Projects', n, as_date, r.get('Start date'), 'Start date') or '',
                         'end': conv('Projects', n, as_date, r.get('Target completion'), 'Target completion') or '',
                         'principal': principal, 'team': [x for x in dict.fromkeys([lead] + others) if x], 'projLead': lead or '',
                         'consultants': [x.strip() for x in as_text(r.get('Consultants')).split(',') if x.strip()],
                         'priority': conv('Projects', n, lambda v: pick(v, PRI), r.get('Priority'), 'Priority') or 'Medium',
                         'stages': list(DEFAULT_STAGES), 'incomeCat': 'Interior Design Fees' if cat == 'Interior Design' else 'Architectural Consultancy Fees',
                         'hue': (i * 37) % 360}
        if not projects[pid]['fee']: rep.warn('Projects', n, f'{code} has no fee, so fee claimability cannot be worked out')
        st, en = projects[pid]['start'], projects[pid]['end']
        odd_date('Projects', n, 'Start date', st); odd_date('Projects', n, 'Target completion', en)
        if st and en and en < st: rep.warn('Projects', n, f'Target completion {en} is before the start date {st}')
        put('projects', {k: v for k, v in projects[pid].items() if k != 'fee'})
        put('projfees', {'id': pid, 'fee': projects[pid]['fee']})   # fees are stored apart, for finance roles only
    by_code = {p['code'].lower(): p for p in projects.values()}
    def proj(sheet, n, v, required=True):
        c = as_text(v)
        if not c:
            if required: rep.err(sheet, n, 'Project code is missing')
            return None
        p = by_code.get(c.lower())
        if not p: rep.err(sheet, n, f'project code "{c}" is not in the Projects sheet')
        return p

    # milestones
    for r in data.get('Milestones', []):
        n = r['_row']; p = proj('Milestones', n, r.get('Project code'))
        if not p: continue
        name = conv('Milestones', n, as_text, r.get('Milestone'), 'Milestone', True)
        due = conv('Milestones', n, as_date, r.get('Due date'), 'Due date', True) or ''; odd_date('Milestones', n, 'Due date', due)
        put('milestones', {'id': 'm-' + slug(p['code'] + '-' + name), 'pid': p['id'], 'name': name, 'due': due, 'done': bool(conv('Milestones', n, yn_strict, r.get('Done?'), 'Done?'))}, 'Milestones', n, 'milestone name for this project')

    # tasks
    for r in data.get('Tasks', []):
        n = r['_row']; p = proj('Tasks', n, r.get('Project code'), required=False)
        title = conv('Tasks', n, as_text, r.get('Task'), 'Task', True)
        due = conv('Tasks', n, as_date, r.get('Due date'), 'Due date') or ''; odd_date('Tasks', n, 'Due date', due)
        put('tasks', {'id': 't-' + slug((p['code'] if p else 'studio') + '-' + title)[:60], 'title': title, 'desc': '', 'pid': p['id'] if p else '', 'mid': '',
                      'who': tm('Tasks', n, r.get('Assigned to'), 'Assigned to'), 'pri': conv('Tasks', n, lambda v: pick(v, PRI), r.get('Priority'), 'Priority') or 'Medium',
                      'due': due or dt.date.today().isoformat(),
                      'status': conv('Tasks', n, lambda v: pick(v, TASK_STATUS), r.get('Status'), 'Status') or 'To do',
                      'cat': conv('Tasks', n, lambda v: pick(v, TASK_CATS), r.get('Type of work'), 'Type of work') or 'Documentation',
                      'subs': [], 'comments': [], 'archived': False, 'created': dt.date.today().isoformat()}, 'Tasks', n, 'task title for this project')

    # invoices and payments
    invoices = {}
    for r in data.get('Invoices', []):
        n = r['_row']; no = conv('Invoices', n, as_text, r.get('Invoice number'), 'Invoice number', True); p = proj('Invoices', n, r.get('Project code'))
        if no and no.lower() in invoices: rep.err('Invoices', n, f'invoice number {no} is used twice'); continue
        if not no or not p: continue
        date = conv('Invoices', n, as_date, r.get('Invoice date'), 'Invoice date', True) or ''
        due = conv('Invoices', n, as_date, r.get('Due date'), 'Due date') or date
        odd_date('Invoices', n, 'Invoice date', date)
        if date and due and due < date: rep.warn('Invoices', n, f'Due date {due} is before the invoice date {date}')
        gst = conv('Invoices', n, as_amount, r.get('GST %'), 'GST %')
        if gst not in (None, 0, 5, 12, 18) and as_text(r.get('GST %')) != '': rep.warn('Invoices', n, f'GST is {gst:g}%, usually 0, 5, 12 or 18')
        invoices[no.lower()] = {'id': 'i-' + slug(no), 'no': no, 'cid': p['client'], 'pid': p['id'], 'date': date, 'due': due,
                                'items': [{'d': as_text(r.get('Description')) or 'Professional fees', 'amt': conv('Invoices', n, as_amount, r.get('Amount before GST (₹)'), 'Amount', True) or 0}],
                                'gst': gst if gst is not None and as_text(r.get('GST %')) != '' else 18,
                                'cat': conv('Invoices', n, lambda v: pick(v, INCOME_CATS), r.get('Fee category'), 'Fee category') or p['incomeCat'],
                                'sent': bool(conv('Invoices', n, yn_strict, r.get('Sent to client?'), 'Sent to client?')) if as_text(r.get('Sent to client?')) else True, 'payments': []}
    for r in data.get('Payments', []):
        n = r['_row']; no = as_text(r.get('Invoice number')).lower(); inv = invoices.get(no)
        if not inv: rep.err('Payments', n, f'invoice "{r.get("Invoice number")}" is not in the Invoices sheet'); continue
        d = conv('Payments', n, as_date, r.get('Date received'), 'Date received', True) or ''
        odd_date('Payments', n, 'Date received', d)
        if d and inv['date'] and d < inv['date']: rep.warn('Payments', n, f'received on {d}, before the invoice date {inv["date"]}')
        inv['payments'].append({'d': d, 'amt': conv('Payments', n, as_amount, r.get('Amount received (₹)'), 'Amount', True) or 0,
                                'mode': conv('Payments', n, lambda v: pick(v, ['NEFT', 'RTGS', 'UPI', 'Cheque', 'Cash']), r.get('Mode'), 'Mode') or 'NEFT'})
    for inv in invoices.values():
        total = round(inv['items'][0]['amt'] * (1 + inv['gst'] / 100)); paid = sum(x['amt'] for x in inv['payments'])
        if paid > total + 1: rep.warn('Payments', '-', f'{inv["no"]}: payments ({paid:,.0f}) are more than the invoice total ({total:,.0f})')
        put('invoices', inv)

    # fee schedule
    k_by_p = {}
    for r in data.get('Fee schedule', []):
        n = r['_row']; p = proj('Fee schedule', n, r.get('Project code'))
        if not p: continue
        stage = conv('Fee schedule', n, as_text, r.get('Stage name'), 'Stage name', True)
        pct = conv('Fee schedule', n, as_amount, r.get('Share of fee (%)'), 'Share of fee', True) or 0
        if 0 < pct <= 1: pct = pct * 100   # typed as 0.2 for 20%
        amt = conv('Fee schedule', n, as_amount, r.get('Amount (₹)'), 'Amount') or round(p['fee'] * pct / 100)
        trig = conv('Fee schedule', n, lambda v: pick(v, STAGES), r.get('Claimable when project reaches'), 'Claimable when', True) or ''
        invno = as_text(r.get('Invoice number')); inv = invoices.get(invno.lower()) if invno else None
        if invno and not inv: rep.err('Fee schedule', n, f'invoice "{invno}" is not in the Invoices sheet')
        k = k_by_p.get(p['id'], 0); k_by_p[p['id']] = k + 1
        put('feestages', {'id': 'fs-' + slug(p['code'] + '-' + stage), 'pid': p['id'], 'k': k, 'stage': stage, 'pct': round(pct, 2), 'amount': round(amt), 'trigger': trig, 'inv': inv['id'] if inv else ''}, 'Fee schedule', n, 'stage name for this project')
    for pid, cnt in k_by_p.items():
        tot = sum(f['pct'] for f in R.get('feestages', {}).values() if f['pid'] == pid)
        if abs(tot - 100) > 0.5: rep.warn('Fee schedule', '-', f'{projects[pid]["code"]}: stages add up to {tot:g}%, not 100%')

    # expenses
    for i, r in enumerate(data.get('Expenses', [])):
        n = r['_row']; p = proj('Expenses', n, r.get('Project code'), required=False)
        date = conv('Expenses', n, as_date, r.get('Date'), 'Date', True) or ''; odd_date('Expenses', n, 'Date', date)
        key = '|'.join([date, as_text(r.get('Category')), as_text(r.get('Amount (₹)')), as_text(r.get('Project code')), as_text(r.get('Note'))])
        put('expenses', {'id': f'e-{date}-' + hashlib.sha1(key.encode()).hexdigest()[:8], 'date': date, 'cat': conv('Expenses', n, lambda v: pick(v, EXP_CATS), r.get('Category'), 'Category') or 'Other Operational Expenses',
                         'amt': conv('Expenses', n, as_amount, r.get('Amount (₹)'), 'Amount', True) or 0, 'pid': p['id'] if p else '', 'note': as_text(r.get('Note'))}, 'Expenses', n, 'details')

    # drawings
    for r in data.get('Drawings', []):
        n = r['_row']; p = proj('Drawings', n, r.get('Project code'))
        if not p: continue
        no = conv('Drawings', n, as_text, r.get('Drawing number'), 'Drawing number', True)
        put('drawings', {'id': 'dw-' + slug(p['code'] + '-' + no), 'pid': p['id'], 'no': no, 'title': as_text(r.get('Title')),
                         'disc': conv('Drawings', n, lambda v: pick(v, DISC), r.get('Discipline'), 'Discipline') or 'Architectural', 'rev': as_text(r.get('Revision')) or 'R0',
                         'released': conv('Drawings', n, as_date, r.get('Released on'), 'Released on') or '', 'executed': conv('Drawings', n, as_date, r.get('Built at site on'), 'Built at site on') or '',
                         'note': as_text(r.get('Note'))}, 'Drawings', n, 'drawing number for this project (one row per drawing, with its latest revision)')

    # site changes
    for r in data.get('Site changes', []):
        n = r['_row']; p = proj('Site changes', n, r.get('Project code'))
        if not p: continue
        desc = conv('Site changes', n, as_text, r.get('What changed'), 'What changed', True); date = conv('Site changes', n, as_date, r.get('Date'), 'Date') or dt.date.today().isoformat()
        step = conv('Site changes', n, lambda v: pick(v, CH_STEPS), r.get('Status'), 'Status') or 'Logged'
        si = CH_STEPS.index(step)
        put('changes', {'id': 'ch-' + slug(p['code'] + '-' + desc)[:60], 'pid': p['id'], 'date': date, 'source': 'Import', 'raisedBy': as_text(r.get('Raised by')), 'loggedBy': p['team'][0] if p['team'] else principal,
                        'desc': desc, 'affects': [pick(x, DISC) for x in as_text(r.get('Affects')).split(',') if x.strip() and any(x.strip().lower() in d.lower() for d in DISC)],
                        'step': step, 'confirmed': date if si >= 1 else '', 'revised': date if si >= 2 else '', 'verified': date if si >= 3 else '',
                        'drawings': [x.strip() for x in as_text(r.get('Drawings affected')).split(',') if x.strip()], 'cost': ''}, 'Site changes', n, 'description for this project')

    # whatsapp groups
    for r in data.get('WhatsApp groups', []):
        n = r['_row']; p = proj('WhatsApp groups', n, r.get('Project code'))
        if p: put('groups', {'id': 'g-' + p['id'], 'pid': p['id'], 'name': as_text(r.get('Group name')) or 'HA · ' + p['name'], 'gid': ''}, 'WhatsApp groups', n, 'project (one group per project)')
    # likely duplicates: the same person entered twice under different IDs
    digits = lambda v: re.sub(r'\D', '', v or '')[-10:]
    seen = {}
    for c in contacts.values():
        for k in filter(None, ['ph:' + digits(c['phone']) if len(digits(c['phone'])) >= 8 else '', 'em:' + c['email'].lower() if c['email'] else '']):
            if k in seen and seen[k] != c['id']: rep.warn('Clients and contacts', '-', f'{c["name"]} ({c["id"]}) has the same {"phone" if k[:2] == "ph" else "email"} as {contacts[seen[k]]["name"]} ({seen[k]}): same person?')
            seen.setdefault(k, c['id'])
    names = {}
    for p in projects.values():
        k = slug(p['name'] or '')
        if k and k in names: rep.warn('Projects', '-', f'{p["code"]} and {names[k]} have the same name: "{p["name"]}"')
        names.setdefault(k, p['code'])
    emails = {}
    for t in team.values():
        if t['email'] and t['email'] in emails: rep.err('Team', '-', f'{t["email"]} is given for both {emails[t["email"]]} and {t["id"]}')
        emails.setdefault(t['email'], t['id'])
    return R, team


def read_pc_csv(path, team_ids, rep):
    """Reads a per-app usage export. Needs columns: Date, Person ID (or Email), App, Minutes. Optional: PC, First, Last."""
    R = {}
    with open(path, newline='', encoding='utf-8-sig') as f:
        for n, r in enumerate(csv.DictReader(f), 2):
            g = {k.strip().lower(): (v or '').strip() for k, v in r.items()}
            who = g.get('person id') or g.get('email') or ''
            if who not in team_ids: rep.err('PC usage', n, f'unknown person "{who}"'); continue
            try: date = as_date(g.get('date')); mins = as_num(g.get('minutes'))
            except ValueError as e: rep.err('PC usage', n, str(e)); continue
            rid = f'pc-{who}-{date}'
            rec = R.setdefault(rid, {'id': rid, 'date': date, 'who': who, 'pc': g.get('pc', ''), 'first': g.get('first', ''), 'last': g.get('last', ''), 'apps': {}})
            app = g.get('app') or 'Other'; rec['apps'][app] = rec['apps'].get(app, 0) + round(mins)
            if g.get('first') and (not rec['first'] or g['first'] < rec['first']): rec['first'] = g['first']
            if g.get('last') and g['last'] > rec['last']: rec['last'] = g['last']
    return {'pcusage': R}


FORMULA = re.compile(r'^[\s\u00a0\u3000]*[=+\-@\uff1d\uff0b\uff0d\uff20]|^[\t\r]'); PLAIN_NUMBER = re.compile(r'^-?[\d,]+(\.\d+)?$')
def csv_cell(v):
    """Same rule as the dashboard's HA.csv: text a spreadsheet would run as a formula gets a leading apostrophe."""
    return "'" + v if isinstance(v, str) and FORMULA.match(v) and not PLAIN_NUMBER.match(v) else v


def push(rows):
    url, key = os.environ.get('SUPABASE_URL', '').rstrip('/'), os.environ.get('SUPABASE_SERVICE_KEY', '')
    if not url or not key: sys.exit('Set SUPABASE_URL and SUPABASE_SERVICE_KEY to push.')
    if not re.fullmatch(r'https://[a-z0-9-]+\.supabase\.co', url):
        sys.exit('SUPABASE_URL must look like https://<project>.supabase.co (the key is never sent anywhere else, or without HTTPS).')
    for i in range(0, len(rows), 500):
        body = json.dumps(rows[i:i + 500]).encode()
        req = urllib.request.Request(f'{url}/rest/v1/records?on_conflict=collection,id', data=body, method='POST',
                                     headers={'apikey': key, 'Authorization': f'Bearer {key}', 'Content-Type': 'application/json', 'Prefer': 'resolution=ignore-duplicates,return=minimal'})
        with urllib.request.urlopen(req, timeout=60) as res:
            if res.status >= 300: sys.exit(f'Push failed: HTTP {res.status}')
    print(f'Sent {len(rows)} records to Supabase. Records that already existed were left as they were.')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('xlsx', nargs='?'); ap.add_argument('--out'); ap.add_argument('--push', action='store_true'); ap.add_argument('--pc', help='CSV export of office PC usage')
    ap.add_argument('--sql', help='write the records (and sign-in list) as SQL files, in chunks, to this folder; for the Supabase SQL editor')
    ap.add_argument('--team-ids', help='comma separated team IDs, when importing --pc without the workbook')
    ap.add_argument('--update', action='store_true', help='with --sql: also replace records from an earlier import that nobody has edited in the app since. Without it, existing records are never changed')
    a = ap.parse_args()
    rep = Report(); R = {}; team = {}
    if a.xlsx:
        R, team = build(read_workbook(a.xlsx, rep), rep)
    if a.pc:
        ids = set(team) | set((a.team_ids or '').split(','))
        R.update(read_pc_csv(a.pc, ids, rep))
    batch = 'imp-' + dt.datetime.now().strftime('%Y%m%d-%H%M')
    rows = [{'collection': c, 'id': i, 'data': dict(d, _import=batch)} for c, recs in R.items() for i, d in recs.items()]
    lines = ['Studio OS import report', f'{dt.datetime.now():%d %b %Y %H:%M}', '']
    lines += [f'{c}: {len(v)}' for c, v in R.items()]
    lines += ['', f'Problems to fix ({len(rep.errors)}):'] + ['  ' + e for e in rep.errors] + ['', f'Worth checking ({len(rep.warnings)}):'] + ['  ' + w for w in rep.warnings]
    if team:
        lines += ['', 'Sign-in list (paste into Supabase SQL editor, after fixing emails):', 'insert into public.members (email, team_id, name, role) values']
        vals = [f"  ('{t['email']}', '{t['id']}', '{t['name'].replace(chr(39), chr(39) * 2)}', '{t['role']}')" for t in team.values() if t['email']]
        lines += [',\n'.join(vals) + '\non conflict (email) do nothing;'] if vals else ['  (no emails given)']
    report = '\n'.join(lines)
    with open('import-report.txt', 'w', encoding='utf-8') as f: f.write(report)
    print(report)
    if a.out:
        with open(a.out, 'w', encoding='utf-8') as f: json.dump(rows, f, ensure_ascii=False, indent=1)
        print(f'\nWrote {len(rows)} records to {a.out}')
    if a.sql:
        if rep.errors: sys.exit('\nNo SQL written: fix the problems above first.')
        os.makedirs(a.sql, exist_ok=True)
        q = lambda s: "'" + str(s).replace("'", "''") + "'"
        keys = ',\n'.join(f"  ({q(r['collection'])}, {q(r['id'])})" for r in rows)
        src = os.path.basename(a.xlsx or a.pc or '')
        # 0: read-only preview. Shows which records already exist; nothing is written
        with open(os.path.join(a.sql, '00-preview.sql'), 'w', encoding='utf-8') as f:
            f.write(f"-- Import {batch}: read-only check. Lists records in this import that already exist in Studio OS.\n"
                    f"-- They will be left unchanged{' unless they came from an earlier import and nobody has edited them since' if a.update else ''}.\n"
                    f"with k(collection, id) as (values\n{keys})\n"
                    "select k.collection, count(*) filter (where r.id is null) as new_records, count(r.id) as already_there,\n"
                    "       string_agg(r.id, ', ' order by r.id) filter (where r.id is not null) as existing_ids\n"
                    "from k left join public.records r using (collection, id) group by k.collection order by 1;\n")
        conflict = ("on conflict (collection, id) do update set data = excluded.data\n"
                    "  where public.records.data ? '_import' and public.records.updated_by is null;\n") if a.update else "on conflict (collection, id) do nothing;\n"
        n = 0
        for i in range(0, len(rows), 300):
            n += 1
            vals = ',\n'.join(f"  ({q(r['collection'])}, {q(str(r['id']))}, {q(json.dumps(r['data'], ensure_ascii=False))}::jsonb)" for r in rows[i:i + 300])
            with open(os.path.join(a.sql, f'records-{n:02d}.sql'), 'w', encoding='utf-8') as f:
                f.write(f'-- Import {batch}, part {n}\ninsert into public.records (collection, id, data) values\n{vals}\n{conflict}')
        counts = {c: len(v) for c, v in R.items()}
        with open(os.path.join(a.sql, 'zz-log.sql'), 'w', encoding='utf-8') as f:
            f.write(f"-- Run last: records the import in the import log, with what was actually loaded\n"
                    f"insert into public.import_batches (id, source_file, run_by, counts, warnings, note)\n"
                    f"select {q(batch)}, {q(src)}, 'import_studio.py', {q(json.dumps(counts))}::jsonb, {q(json.dumps(rep.warnings, ensure_ascii=False))}::jsonb,\n"
                    f"  (select count(*) from public.records where data ->> '_import' = {q(batch)}) || ' records loaded'\n"
                    f"on conflict (id) do nothing;\n")
        with open(os.path.join(a.sql, f'undo-{batch}.sql'), 'w', encoding='utf-8') as f:
            # "unchanged since the import" = not updated after the batch's log entry, which zz-log.sql writes last
            cut = f"(select created_at from public.import_batches where id = {q(batch)})"
            f.write(f"-- Undo import {batch}. Removes only records this import created that nobody has edited in Studio OS since.\n"
                    f"-- Check first (read-only):\n"
                    f"select collection, count(*) filter (where updated_at <= {cut}) as will_be_removed,\n"
                    f"       count(*) filter (where updated_at > {cut}) as edited_so_kept\n"
                    f"from public.records where data ->> '_import' = {q(batch)} group by 1 order by 1;\n\n"
                    f"-- Then, only with the studio's go-ahead (every removed record stays in audit_log and can be restored from it):\n"
                    f"-- delete from public.records where data ->> '_import' = {q(batch)} and updated_at <= {cut};\n"
                    f"-- update public.import_batches set status = 'rolled back', note = 'Undone' where id = {q(batch)};\n"
                    f"-- The same undo is available in Studio OS: Settings, Import log, Undo.\n")
        if team:
            T = [t for t in team.values() if t['email']]
            if T:
                out = ['-- Who can sign in. People already on the list are left as they are' + (' (use --update to change their role or name)' if not a.update else '') + '.']
                for t in T:
                    e, i = q(t['email'].lower()), q(t['id'])
                    if a.update:
                        out.append(f"insert into public.members (email, team_id, name, role) values ({e}, {i}, {q(t['name'])}, {q(t['role'])}) on conflict (email) do update set name = excluded.name, role = excluded.role, active = true;")
                    else:
                        out.append(f"insert into public.members (email, team_id, name, role) select {e}, {i}, {q(t['name'])}, {q(t['role'])} where not exists (select 1 from public.members where email = {e} or team_id = {i});")
                with open(os.path.join(a.sql, 'members.sql'), 'w', encoding='utf-8') as f: f.write('\n'.join(out) + '\n')
        prev = os.path.join(a.sql, 'preview'); os.makedirs(prev, exist_ok=True)
        for c, recs in R.items():
            cols = list(dict.fromkeys(k for d in recs.values() for k in d))
            with open(os.path.join(prev, f'{c}.csv'), 'w', newline='', encoding='utf-8-sig') as f:
                w = csv.writer(f); w.writerow(cols)
                for d in recs.values(): w.writerow([csv_cell(json.dumps(d.get(k), ensure_ascii=False) if isinstance(d.get(k), (list, dict)) else d.get(k, '')) for k in cols])
        print(f'\nImport {batch}: wrote {len(rows)} records as {n} SQL file(s) to {a.sql}/')
        print('Run 00-preview.sql first (read-only), then records-*.sql and members.sql, then zz-log.sql. Open preview/ to see every record as it will be loaded.')
    if a.push:
        if rep.errors: sys.exit('\nNot pushed: fix the problems above first.')
        push(rows)


if __name__ == '__main__':
    main()
