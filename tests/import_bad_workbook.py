import openpyxl, shutil
src='/home/claude/haarsha-studio-os/templates/Studio OS - data templates.xlsx'
wb=openpyxl.load_workbook(src)
def rows(sheet, data):
    ws=wb[sheet]
    for i,r in enumerate(data): 
        for j,v in enumerate(r): ws.cell(row=4+i, column=1+j, value=v)
EXPECT=[]
def X(tag): EXPECT.append(tag)
rows('Team',[['tm-harsha','Harsha Ravindra Prasad','Principal Architect','harsha@haarsha.in','+91 99000 00001'],
 ['tm-anu','Anu','Senior Architect','anu@haarsha','+91 99000 00002'],            # T1 bad email
 ['tm-anu','Anu Two','Junior Architect','anu2@haarsha.in',''],                    # T2 duplicate id
 ['tm-ravi','Ravi','Chief Wizard','ravi@haarsha.in',''],                          # T3 role not in list
 ['tm-x','','Site Engineer','x@haarsha.in','']])                                  # T4 missing name
rows('Clients and contacts',[['c-a','Asha Client','Existing Client','+91 98450 10001','asha@example.com','JP Nagar','tm-harsha',''],
 ['c-b','','Existing Client','+91 98450 10002','','','tm-harsha',''],           # C1 missing name
 ['c-c','Phone Bad','Existing Client','call me','','','tm-harsha',''],          # C2 phone not a number
 ['c-d','Owner Bad','Existing Client','+91 98450 10004','','','tm-nobody','']]) # C3 unknown owner
rows('Projects',[['HA-1','Good Project','Residential','c-a','Design Development','JP Nagar',3000,6000,30000000,2000000,'2026-01-05','2027-01-05','tm-harsha','','','High'],
 ['HA-2','Ends before start','Residential','c-a','Design Development','x',0,0,0,1000000,'2026-06-01','2026-01-01','tm-harsha','','','High'],   # P1
 ['HA-3','Impossible date','Residential','c-a','Design Development','x',0,0,0,1000000,'31/02/2026','','tm-harsha','','','High'],          # P2
 ['HA-4','Negative fee','Residential','c-a','Design Development','x',0,0,0,-5000,'2026-01-01','','tm-harsha','','','High'],               # P3
 ['HA-5','Text fee','Residential','c-a','Design Development','x',0,0,0,'twenty lakh','2026-01-01','','tm-harsha','','','High'],          # P4
 ['HA-6','Unknown client','Residential','c-zz','Design Development','x',0,0,0,1000000,'2026-01-01','','tm-harsha','','','High'],          # P5
 ['HA-1','Duplicate code','Residential','c-a','Design Development','x',0,0,0,1000000,'2026-01-01','','tm-harsha','','','High'],           # P6
 ['HA-7','','Residential','c-a','Design Development','x',0,0,0,1000000,'2026-01-01','','tm-harsha','','','High'],                         # P7 missing name
 ['HA-8','Far future','Residential','c-a','Design Development','x',0,0,0,1000000,'2205-01-01','','tm-harsha','','','High'],              # P8 year 2205
 ['HA-9','Bad stage','Residential','c-a','Halfway done','x',0,0,0,1000000,'2026-01-01','','tm-harsha','','','High']])                    # P9 stage not in list
rows('Milestones',[['HA-1','Plinth','2026-08-01','maybe']])                                                                                     # M1 Done? not yes/no
rows('Tasks',[['HA-1','Good task','tm-harsha','2026-12-30','To do','High','Drafting'],
 ['HA-404','Unknown project','tm-harsha','2026-12-30','To do','High','Drafting'],   # K1
 ['HA-1','Unknown person','tm-zz','2026-12-30','To do','High','Drafting'],          # K2
 ['HA-1','Bad status','tm-harsha','2026-12-30','Finished','High','Drafting'],       # K3
 ['HA-1','','tm-harsha','2026-12-30','To do','High','Drafting']])                   # K4 missing title
rows('Invoices',[['HA/26-1','HA-1','2026-02-01','2026-02-15','Advance',200000,18,'Yes','Architectural Consultancy Fees'],
 ['HA/26-1','HA-1','2026-03-01','2026-03-15','Duplicate number',100000,18,'Yes','Architectural Consultancy Fees'],   # I1
 ['HA/26-2','HA-1','2026-03-01','2026-02-01','Due before date',100000,18,'Yes','Architectural Consultancy Fees'],    # I2
 ['HA/26-3','HA-1','2026-03-01','2026-03-15','Odd GST',100000,7,'Yes','Architectural Consultancy Fees'],             # I3
 ['HA/26-4','HA-1','2026-03-01','2026-03-15','Zero amount',0,18,'Yes','Architectural Consultancy Fees'],             # I4
 ['HA/26-5','HA-1','2026-03-01','2026-03-15','Negative',-100000,18,'Yes','Architectural Consultancy Fees'],          # I5
 ['HA/26-6','HA-404','2026-03-01','2026-03-15','Unknown project',100000,18,'Yes','Architectural Consultancy Fees']]) # I6
rows('Payments',[['HA/26-1','2026-02-10',100000,'NEFT'],
 ['HA/26-999','2026-02-10',100000,'NEFT'],    # Y1 unknown invoice
 ['HA/26-1','2026-02-10',-5000,'NEFT'],       # Y2 negative
 ['HA/26-1','2025-01-01',1000,'NEFT'],        # Y3 before invoice date
 ['HA/26-1','2026-02-12',500000,'NEFT'],      # Y4 overpaid (total 236000)
 ['HA/26-1','2026-02-12',0,'NEFT']])          # Y5 zero
rows('Expenses',[['2026-11-03','Consultants','about 5k','HA-1','text amount'],   # E1
 ['','Consultants',5000,'HA-1','no date'],                                      # E2
 ['2026-11-03','Consultants',5000,'HA-404','unknown project']])                 # E3
rows('Drawings',[['HA-1','A-101','Ground floor plan','Architectural','R1','2026-10-12',''],
 ['HA-1','A-101','Ground floor plan again','Architectural','R1','2026-10-13',''],  # D1 same number+revision twice
 ['HA-404','A-102','x','Architectural','R0','2026-10-12','']])                     # D2 unknown project
for s in ['Fee schedule','Site changes','WhatsApp groups']: pass
wb.save('/tmp/imp2/bad.xlsx'); print('saved')
