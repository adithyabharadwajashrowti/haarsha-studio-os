"""Column definitions shared by the Excel template generator and the importer.
Each sheet: (sheet name, [(column header, hint, example value, kind, options)])
kinds: text, num, money, pct, date, yn, choice, list, id
"""
STAGES = ['New Inquiry', 'Initial Consultation', 'Concept Development', 'Schematic Design', 'Design Development', 'Detailed Drawings',
          'Client Approval', 'Statutory Approvals', 'Tendering', 'Construction / Site Execution', 'Completed', 'On Hold']
ROLES = ['Principal Architect', 'Studio Administrator', 'Associate Architect', 'Senior Architect', 'Project Architect', 'Project Coordinator',
         'Site Architect', 'Junior Architect', 'Intern', 'Interior Designer', 'Drafting Team', 'BIM / CAD Team', '3D Visualiser', 'Accounts Manager',
         'Marketing Team', 'Site Inspector']
CATS = ['Residential', 'Interior Design', 'Commercial', 'Institutional', 'Landscape', 'Hospitality', 'Healthcare']
CONTACT_CATS = ['Existing Client', 'Prospective Client', 'Property Owner', 'Developer', 'Consultant', 'Contractor', 'Vendor', 'Supplier', 'Business Partner']
TASK_STATUS = ['To do', 'In progress', 'In review', 'Done']
PRI = ['Low', 'Medium', 'High', 'Urgent', 'Planned']
TASK_CATS = ['Architectural Design', 'Concept Development', 'Drafting', '3D Visualization', 'Interior Design', 'Documentation', 'Client Coordination',
             'Site Supervision', 'Consultant Coordination', 'Administration']
INCOME_CATS = ['Architectural Consultancy Fees', 'Design Development Fees', 'Interior Design Fees', 'Project Management Fees', 'Site Supervision Fees',
               'Visualization Fees', 'Other Professional Fees']
EXP_CATS = ['Salaries', 'Software Subscriptions', 'Office Expenses', 'Travel', 'Site Visits', 'Consultants', 'Photography', 'Printing', 'Marketing',
            'Materials and Models', 'Other Operational Expenses']
DISC = ['Architectural', 'Structural', 'Electrical', 'Plumbing', 'Automation', 'HVAC', 'Interior', 'Landscape']
CH_STEPS = ['Logged', 'Client confirmed', 'Drawings revised', 'Verified at site']

SHEETS = [
    ('Team', [
        ('ID', 'Short unique code for the person. Used in other sheets.', 'tm-ananya', 'id', None),
        ('Name', 'Full name', 'Ananya Rao', 'text', None),
        ('Role', 'Pick from the list', 'Senior Architect', 'choice', ROLES),
        ('Email', 'Used to sign in', 'ananya@haarsha.in', 'text', None),
        ('WhatsApp number', 'With country code', '+91 98450 00000', 'text', None),
    ]),
    ('Clients and contacts', [
        ('ID', 'Short unique code', 'c-rao', 'id', None),
        ('Name', 'Person or company', 'Nikhil and Shreya Rao', 'text', None),
        ('Category', 'Pick from the list', 'Existing Client', 'choice', CONTACT_CATS),
        ('Phone', '', '+91 98450 10001', 'text', None),
        ('Email', '', 'nikhil.rao@example.com', 'text', None),
        ('Address', '', 'JP Nagar 7th Phase, Bengaluru', 'text', None),
        ('Looked after by', 'Team ID', 'tm-vikram', 'text', None),
        ('Notes', 'Anything useful', 'Prefers WhatsApp over calls', 'text', None),
    ]),
    ('Projects', [
        ('Project code', 'Unique, e.g. HA-25-011', 'HA-25-011', 'id', None),
        ('Project name', '', 'JP Nagar Courtyard House', 'text', None),
        ('Category', 'Pick from the list', 'Residential', 'choice', CATS),
        ('Client ID', 'From the Clients sheet', 'c-rao', 'text', None),
        ('Current stage', 'Pick from the list', 'Construction / Site Execution', 'choice', STAGES),
        ('Site address', '', 'JP Nagar 7th Phase', 'text', None),
        ('Site area (sq ft)', '', 3000, 'num', None),
        ('Built-up area (sq ft)', '', 6200, 'num', None),
        ('Project budget (₹)', 'Client\'s construction budget', 32000000, 'money', None),
        ('Total fee (₹)', 'Agreed professional fee, before GST', 2880000, 'money', None),
        ('Start date', '', '2025-08-05', 'date', None),
        ('Target completion', '', '2027-05-20', 'date', None),
        ('Project lead', 'Team ID', 'tm-vikram', 'text', None),
        ('Other team members', 'Team IDs, comma separated', 'tm-karthik, tm-divya', 'list', None),
        ('Consultants', 'Names, comma separated', 'Sthira Structural, BuildRight Contractors', 'list', None),
        ('Priority', 'Pick from the list', 'High', 'choice', PRI),
        ('Description', 'One or two lines', 'G+2 villa around a central courtyard with a terrace pool.', 'text', None),
    ]),
    ('Milestones', [
        ('Project code', '', 'HA-25-011', 'text', None),
        ('Milestone', '', 'Structure complete', 'text', None),
        ('Due date', '', '2027-01-15', 'date', None),
        ('Done?', 'Yes or No', 'No', 'yn', ['Yes', 'No']),
    ]),
    ('Tasks', [
        ('Project code', 'Leave blank for studio tasks', 'HA-25-011', 'text', None),
        ('Task', '', 'Issue staircase details', 'text', None),
        ('Assigned to', 'Team ID', 'tm-divya', 'text', None),
        ('Due date', '', '2026-12-28', 'date', None),
        ('Status', 'Pick from the list', 'To do', 'choice', TASK_STATUS),
        ('Priority', 'Pick from the list', 'High', 'choice', PRI),
        ('Type of work', 'Pick from the list', 'Drafting', 'choice', TASK_CATS),
    ]),
    ('Fee schedule', [
        ('Project code', '', 'HA-25-011', 'text', None),
        ('Stage name', 'As written in the fee agreement', 'Design development', 'text', None),
        ('Share of fee (%)', '', 20, 'pct', None),
        ('Amount (₹)', 'Optional. Leave blank to use the share', '', 'money', None),
        ('Claimable when project reaches', 'Pick from the list', 'Design Development', 'choice', STAGES),
        ('Invoice number', 'If already invoiced', 'HA/26-104', 'text', None),
    ]),
    ('Invoices', [
        ('Invoice number', 'Unique', 'HA/26-104', 'id', None),
        ('Project code', '', 'HA-25-011', 'text', None),
        ('Invoice date', '', '2026-06-08', 'date', None),
        ('Due date', '', '2026-06-23', 'date', None),
        ('Description', '', 'Design development', 'text', None),
        ('Amount before GST (₹)', '', 576000, 'money', None),
        ('GST %', '', 18, 'num', None),
        ('Sent to client?', 'Yes or No', 'Yes', 'yn', ['Yes', 'No']),
        ('Fee category', 'Pick from the list', 'Architectural Consultancy Fees', 'choice', INCOME_CATS),
    ]),
    ('Payments', [
        ('Invoice number', 'From the Invoices sheet', 'HA/26-104', 'text', None),
        ('Date received', '', '2026-06-20', 'date', None),
        ('Amount received (₹)', 'Including GST', 679680, 'money', None),
        ('Mode', '', 'NEFT', 'choice', ['NEFT', 'RTGS', 'UPI', 'Cheque', 'Cash']),
    ]),
    ('Expenses', [
        ('Date', '', '2026-11-03', 'date', None),
        ('Category', 'Pick from the list', 'Consultants', 'choice', EXP_CATS),
        ('Amount (₹)', '', 150000, 'money', None),
        ('Project code', 'Blank for studio expenses', 'HA-25-011', 'text', None),
        ('Note', '', 'Structural consultant fee', 'text', None),
    ]),
    ('Drawings', [
        ('Project code', '', 'HA-25-011', 'text', None),
        ('Drawing number', '', 'A-101', 'text', None),
        ('Title', '', 'Ground floor plan', 'text', None),
        ('Discipline', 'Pick from the list', 'Architectural', 'choice', DISC),
        ('Revision', '', 'R3', 'text', None),
        ('Released on', '', '2026-10-12', 'date', None),
        ('Built at site on', 'Blank if not built yet', '2026-11-11', 'date', None),
        ('Note', '', '', 'text', None),
    ]),
    ('Site changes', [
        ('Project code', '', 'HA-25-011', 'text', None),
        ('Date', '', '2026-12-12', 'date', None),
        ('Raised by', '', 'Nikhil Rao (client)', 'text', None),
        ('What changed', '', 'Granite instead of kota stone on the staircase', 'text', None),
        ('Affects', 'Disciplines, comma separated', 'Architectural', 'list', None),
        ('Status', 'Pick from the list', 'Client confirmed', 'choice', CH_STEPS),
        ('Drawings affected', 'Numbers, comma separated', 'A-501', 'list', None),
    ]),
    ('WhatsApp groups', [
        ('Project code', '', 'HA-25-011', 'text', None),
        ('Group name', '', 'HA · JP Nagar Courtyard House', 'text', None),
    ]),
]
FIRST_DATA_ROW = 4   # row 1 headers, row 2 hints, row 3 example
