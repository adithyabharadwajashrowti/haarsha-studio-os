"""Builds the Excel workbook the studio fills in: templates/Studio OS - data templates.xlsx"""
import os, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter
sys.path.insert(0, os.path.dirname(__file__))
from sheets import SHEETS, FIRST_DATA_ROW

OUT = os.path.join(os.path.dirname(__file__), '..', 'templates', 'Studio OS - data templates.xlsx')
F = 'Arial'
HEAD = PatternFill('solid', fgColor='2B2622'); EX = PatternFill('solid', fgColor='EFEAE2'); INPUT = PatternFill('solid', fgColor='FFF7D6')
thin = Side(style='thin', color='D9D2C6')

wb = Workbook(); ws = wb.active; ws.title = 'Start here'
lines = [
    ('Studio OS: data for Haarsha Architects', Font(name=F, size=16, bold=True)),
    ('', None),
    ('How to fill this in', Font(name=F, size=12, bold=True)),
    ('1. Each tab is one kind of information: team, clients, projects, tasks, fees, invoices, payments, expenses, drawings, site changes, WhatsApp groups.', None),
    ('2. Row 1 is the column name, row 2 explains it, row 3 is an example (grey). Start typing from row 4 (yellow area).', None),
    ('3. Fill in the Team, Clients and Projects tabs first. Other tabs refer to them by ID or project code.', None),
    ('4. Dates: any normal format works (20/12/2026 or 2026-12-20). Amounts: plain numbers in rupees, e.g. 2880000.', None),
    ('5. Leave a cell blank if you don\'t know it. Don\'t delete the example row or the header rows.', None),
    ('6. If your data already exists in another Excel or Tally export, you can send that instead. It will be converted.', None),
    ('', None),
    ('Questions: Adithya, +91 90085 70526', Font(name=F, size=10, color='7A716A')),
]
for i, (t, f) in enumerate(lines, 1):
    c = ws.cell(row=i, column=1, value=t); c.font = f or Font(name=F, size=11)
ws.column_dimensions['A'].width = 120

for name, cols in SHEETS:
    s = wb.create_sheet(name)
    for j, (h, hint, ex, kind, opts) in enumerate(cols, 1):
        a = s.cell(row=1, column=j, value=h); a.font = Font(name=F, bold=True, color='FFFFFF'); a.fill = HEAD; a.alignment = Alignment(vertical='center', wrap_text=True)
        b = s.cell(row=2, column=j, value=hint); b.font = Font(name=F, italic=True, size=9, color='7A716A'); b.alignment = Alignment(wrap_text=True, vertical='top')
        c = s.cell(row=3, column=j, value=ex); c.font = Font(name=F, italic=True, color='7A716A'); c.fill = EX
        for r in range(FIRST_DATA_ROW, FIRST_DATA_ROW + 60):
            d = s.cell(row=r, column=j); d.fill = INPUT; d.font = Font(name=F); d.border = Border(bottom=thin)
            if kind == 'date': d.number_format = 'DD-MMM-YYYY'
            if kind == 'money': d.number_format = '#,##0'
        width = max(len(h), len(str(ex)) if ex is not None else 0, 14)
        s.column_dimensions[get_column_letter(j)].width = min(width + 4, 46)
        if opts:
            # Excel allows at most 255 characters in a typed-in list, so a long list goes on the hidden Lists sheet
            if len(','.join(opts)) > 200 or any(',' in o for o in opts):
                L = wb['Lists'] if 'Lists' in wb.sheetnames else wb.create_sheet('Lists')
                L.sheet_state = 'hidden'; col = L.max_column + 1 if L.max_row > 1 or L['A1'].value else 1
                for i, o in enumerate(opts, 1): L.cell(row=i, column=col, value=o)
                cl = get_column_letter(col); src = f"Lists!${cl}$1:${cl}${len(opts)}"
            else: src = '"' + ','.join(opts) + '"'
            dv = DataValidation(type='list', formula1=src, allow_blank=True, showErrorMessage=False)
            s.add_data_validation(dv); dv.add(f'{get_column_letter(j)}{FIRST_DATA_ROW}:{get_column_letter(j)}{FIRST_DATA_ROW + 500}')
    s.cell(row=3, column=len(cols) + 1, value='← example, leave as is').font = Font(name=F, size=9, italic=True, color='A64B3C')
    s.row_dimensions[1].height = 30; s.row_dimensions[2].height = 30
    s.freeze_panes = 'A4'
os.makedirs(os.path.dirname(OUT), exist_ok=True)
wb.save(OUT); print('wrote', os.path.abspath(OUT))
