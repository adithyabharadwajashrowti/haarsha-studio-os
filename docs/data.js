// Demo seed data for Haarsha Studio OS.
// Everything here is fictional sample data EXCEPT the published facts of
// Brick Veil, Attavar Residence and Studio Luxe (from haarshaarchitects.com)
// and the principal architect's name.
window.HA = window.HA || {};
(function () {
  const T0 = new Date(); T0.setHours(0, 0, 0, 0);
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const D = o => iso(new Date(T0.getFullYear(), T0.getMonth(), T0.getDate() + o));
  const M = (mAgo, day) => iso(new Date(T0.getFullYear(), T0.getMonth() - mAgo, day || 10));
  HA.iso = iso; HA.T0 = T0;

  HA.CATS = ['Residential', 'Interior Design', 'Commercial', 'Institutional', 'Landscape', 'Hospitality', 'Healthcare'];
  HA.STAGES = ['New Inquiry', 'Initial Consultation', 'Concept Development', 'Schematic Design', 'Design Development', 'Detailed Drawings', 'Client Approval', 'Statutory Approvals', 'Tendering', 'Construction / Site Execution', 'Completed'];
  HA.EXTRA_STATUS = ['On Hold', 'Archived'];
  HA.ROLES = ['Principal Architect', 'Studio Administrator', 'Associate Architect', 'Senior Architect', 'Project Architect', 'Project Coordinator', 'Site Architect', 'Junior Architect', 'Intern', 'Interior Designer', 'Drafting Team', 'BIM / CAD Team', '3D Visualiser', 'Accounts Manager', 'Marketing Team', 'Site Inspector'];
  HA.CONTACT_CATS = ['Prospective Client', 'Existing Client', 'Property Owner', 'Developer', 'Consultant', 'Contractor', 'Vendor', 'Supplier', 'Business Partner'];
  HA.LEAD_STAGES = ['New Inquiry', 'Initial Consultation', 'Brief Received', 'Proposal Sent', 'Negotiation', 'Project Confirmed', 'Not Proceeding'];
  HA.APPT_TYPES = ['Initial Client Consultation', 'Design Discussion', 'Concept Presentation', 'Design Review', 'Client Approval Meeting', 'Site Visit', 'Contractor Meeting', 'Consultant Meeting', 'Internal Design Review', 'Project Handover'];
  HA.TASK_CATS = ['Architectural Design', 'Concept Development', 'Drafting', '3D Visualization', 'Interior Design', 'Documentation', 'Client Coordination', 'Site Supervision', 'Consultant Coordination', 'Administration'];
  HA.TASK_STATUS = ['To do', 'In progress', 'In review', 'Done'];
  HA.INCOME_CATS = ['Architectural Consultancy Fees', 'Design Development Fees', 'Interior Design Fees', 'Project Management Fees', 'Site Supervision Fees', 'Visualization Fees', 'Other Professional Fees'];
  HA.EXP_CATS = ['Salaries', 'Software Subscriptions', 'Office Expenses', 'Travel', 'Site Visits', 'Consultants', 'Photography', 'Printing', 'Marketing', 'Materials and Models', 'Other Operational Expenses'];
  HA.DOC_CATS = ['Client Briefs', 'Architectural Drawings', 'Floor Plans', 'Elevations', 'Sections', 'Structural Drawings', 'Interior Drawings', '3D Renders', 'Site Reports', 'Consultant Documents', 'Approvals', 'Contracts', 'Proposals', 'Invoices', 'Bills', 'Project Handover Documents'];
  HA.ACCESS = ['Whole studio', 'Project team', 'Principal and admin'];
  HA.PRI = ['Low', 'Medium', 'High', 'Urgent'];
  // task priorities from the practice manual: stored values stay as they were, the screens show P1-P5
  HA.TASK_PRI = [['Urgent', 'P1 Critical: site stoppage or critical issue (now)'], ['High', 'P2 High: urgent drawing or client commitment (24 hours)'],
    ['Medium', 'P3 Medium: scheduled deliverable (3 days)'], ['Low', 'P4 Routine: documentation (7 days)'], ['Planned', 'P5 Planned: research and design development']];
  HA.priLabel = v => ({ Urgent: 'P1 Critical', High: 'P2 High', Medium: 'P3 Medium', Low: 'P4 Routine', Planned: 'P5 Planned' })[v] || String(v || '');

  HA.seed = function () {
    const team = [
      { id: 'u1', name: 'Harsha Ravindra Prasad', role: 'Principal Architect', email: 'principal@studio.example', color: '#9a5b3d', real: 1 },
      { id: 'u2', name: 'Ananya Rao', role: 'Senior Architect', email: 'ananya@studio.example', color: '#57735c' },
      { id: 'u3', name: 'Vikram Shetty', role: 'Project Architect', email: 'vikram@studio.example', color: '#4f6f8c' },
      { id: 'u4', name: 'Meera Iyer', role: 'Interior Designer', email: 'meera@studio.example', color: '#b07a3a' },
      { id: 'u5', name: 'Karthik Naidu', role: 'Junior Architect', email: 'karthik@studio.example', color: '#6d5b8c' },
      { id: 'u6', name: 'Divya Hegde', role: 'Drafting Team', email: 'divya@studio.example', color: '#3f7f7a' },
      { id: 'u7', name: 'Suresh Gowda', role: 'Accounts Manager', email: 'accounts@studio.example', color: '#7a6a55' },
      { id: 'u8', name: 'Pooja Menon', role: 'Marketing Team', email: 'pooja@studio.example', color: '#a0506a' },
      { id: 'u9', name: 'Ramesh Kulkarni', role: 'Studio Administrator', email: 'admin@studio.example', color: '#5c6670' }
    ];
    const C = (id, name, cat, extra) => Object.assign({ id, name, cat, email: '', phone: '', addr: '', owner: 'u2', req: '', style: '', loc: '', budget: 0, ptype: '', source: '', notes: '', follow: '', history: [], created: D(-200) }, extra);
    const contacts = [
      C('c1', 'Nikhil and Shreya Rao', 'Existing Client', { email: 'nikhil.rao@mail.example', phone: '+91 98450 10001', addr: 'JP Nagar 7th Phase, Bengaluru', owner: 'u3', req: 'G+2 family home around a central courtyard with a terrace pool', style: 'Warm contemporary, exposed brick', loc: 'JP Nagar', budget: 32000000, ptype: 'Residential', source: 'Referral', follow: D(6), created: M(16) }),
      C('c2', 'Kaveri Hospitality Pvt Ltd', 'Existing Client', { email: 'projects@kaverihosp.example', phone: '+91 80 4100 2002', addr: 'Kanakapura Road', owner: 'u1', req: '20-key boutique retreat with spa and event lawn', style: 'Tropical modern, local stone', loc: 'Kanakapura Road', budget: 180000000, ptype: 'Hospitality', source: 'Website', follow: D(3), created: M(7) }),
      C('c3', 'Dr. Anjali Murthy', 'Existing Client', { email: 'anjali.murthy@mail.example', phone: '+91 98860 10003', addr: 'Jayanagar 4th Block', owner: 'u4', req: 'Dental and diagnostics clinic fit-out across two floors', style: 'Calm, clinical, timber accents', loc: 'Jayanagar', budget: 9500000, ptype: 'Healthcare', source: 'Instagram', created: M(9) }),
      C('c4', 'Sunrise Developers', 'Developer', { email: 'design@sunrisedev.example', phone: '+91 80 4100 2004', addr: 'Banashankari 3rd Stage', owner: 'u3', req: 'Mixed-use: retail at ground, offices above', style: 'Clean facade, performance glazing', loc: 'Banashankari', budget: 140000000, ptype: 'Commercial', source: 'Repeat client', follow: D(1), created: M(10) }),
      C('c5', 'Vidya Vikas Trust', 'Existing Client', { email: 'trust@vidyavikas.example', phone: '+91 80 4100 2005', addr: 'Uttarahalli', owner: 'u2', req: 'Library and classroom block for an existing school', style: 'Daylit, robust materials', loc: 'Uttarahalli', budget: 60000000, ptype: 'Institutional', source: 'Referral', created: M(6) }),
      C('c6', 'Arjun Mehta', 'Prospective Client', { email: 'arjun.m@mail.example', phone: '+91 99000 10006', owner: 'u1', req: 'Weekend villa on a 1-acre plot', style: 'Minimal, courtyard living', loc: 'Sarjapur', budget: 25000000, ptype: 'Residential', source: 'Website', follow: D(2), created: D(-21) }),
      C('c7', 'Lakshmi Prasad', 'Property Owner', { email: 'lakshmi.p@mail.example', phone: '+91 99000 10007', owner: 'u4', req: 'Full interiors for a 3 BHK apartment', style: 'Indian modern, cane and brass', loc: 'Indiranagar', budget: 6000000, ptype: 'Interior Design', source: 'Instagram', created: M(4) }),
      C('c8', 'Greenleaf Tech Park', 'Prospective Client', { email: 'facilities@greenleaf.example', phone: '+91 80 4100 2008', owner: 'u2', req: 'Courtyard and roof gardens for two office blocks', style: 'Native planting, low water', loc: 'Whitefield', budget: 8000000, ptype: 'Landscape', source: 'LinkedIn', follow: D(4), created: D(-30) }),
      C('c9', 'Sthira Structural Consultants', 'Consultant', { email: 'office@sthira.example', phone: '+91 80 4100 2009', owner: 'u3', notes: 'Structural consultant on JP Nagar and Sunrise.' }),
      C('c10', 'BuildRight Contractors', 'Contractor', { email: 'site@buildright.example', phone: '+91 98450 10010', owner: 'u3', notes: 'Civil contractor, JP Nagar Courtyard House.' }),
      C('c11', 'Stoneworks Bengaluru', 'Supplier', { email: 'sales@stoneworks.example', phone: '+91 98450 10011', owner: 'u4', notes: 'Granite, sandstone and terrazzo.' }),
      C('c12', 'Lumen Lighting Studio', 'Vendor', { email: 'hello@lumen.example', phone: '+91 98450 10012', owner: 'u4' }),
      C('c13', 'Prism Photography', 'Business Partner', { email: 'shoots@prism.example', phone: '+91 98450 10013', owner: 'u8', notes: 'Architectural photography for portfolio shoots.' }),
      C('c14', 'Rohan Desai', 'Prospective Client', { email: 'rohan.d@mail.example', phone: '+91 99000 10014', owner: 'u4', req: 'Specialty coffee café, 1,200 sq ft', style: 'Industrial, terrazzo', loc: 'Banashankari', budget: 3500000, ptype: 'Interior Design', source: 'Walk-in', follow: D(0), created: D(-9) }),
      C('c15', 'Kavya and Sameer Joshi', 'Prospective Client', { email: 'kavya.j@mail.example', phone: '+91 99000 10015', owner: 'u5', req: 'Renovation of a 1990s bungalow', style: 'Keep the old red-oxide floors', loc: 'Basavanagudi', budget: 12000000, ptype: 'Residential', source: 'Website', created: D(-3) }),
      C('c16', 'Private client', 'Existing Client', { owner: 'u1', notes: 'Published portfolio project. Contact details kept private.', ptype: 'Residential', loc: 'HSR Layout', created: M(80) }),
      C('c17', 'Prakash Jain', 'Existing Client', { email: 'prakash.j@mail.example', phone: '+91 99000 10017', owner: 'u2', req: 'Luxury residence on a corner plot', loc: 'Sadashivanagar', budget: 70000000, ptype: 'Residential', source: 'Referral', created: M(11) }),
      C('c18', 'Nandini Ventures', 'Prospective Client', { email: 'nandini@ventures.example', phone: '+91 99000 10018', owner: 'u1', req: '12-room boutique hotel', loc: 'Coorg', budget: 90000000, ptype: 'Hospitality', source: 'Publication feature', created: D(-14) }),
      C('c19', 'Dr. Ravi Kumar', 'Prospective Client', { email: 'ravi.k@mail.example', phone: '+91 99000 10019', owner: 'u4', req: 'Eye clinic interiors', loc: 'Malleshwaram', budget: 7000000, ptype: 'Healthcare', source: 'Referral', follow: D(1), created: D(-25) }),
      C('c20', 'Meghna Pillai', 'Prospective Client', { email: 'meghna.p@mail.example', owner: 'u5', req: 'Farmhouse', loc: 'Doddaballapur', budget: 15000000, ptype: 'Residential', source: 'Instagram', created: D(-40) }),
      C('c21', 'Orbit Coworking', 'Prospective Client', { email: 'space@orbit.example', phone: '+91 80 4100 2021', owner: 'u3', req: 'Coworking floor fit-out, 9,000 sq ft', loc: 'Koramangala', budget: 20000000, ptype: 'Commercial', source: 'LinkedIn', created: D(-1) }),
      C('c22', 'Attavar family', 'Existing Client', { owner: 'u1', notes: 'Published portfolio project.', ptype: 'Residential', loc: 'Banashankari 2nd Stage', created: M(90) }),
      C('c23', 'Fashion retail client', 'Existing Client', { owner: 'u1', notes: 'Published portfolio project.', ptype: 'Interior Design', created: M(40) })
    ];
    contacts.forEach(c => { if (c.cat !== 'Consultant' && c.cat !== 'Contractor' && c.cat !== 'Vendor' && c.cat !== 'Supplier' && c.cat !== 'Business Partner') c.history = [{ d: c.created, t: 'Contact created (' + (c.source || 'manual') + ')', by: c.owner }]; });
    contacts.find(c => c.id === 'c1').history.push({ d: D(-12), t: 'Call: confirmed Schuco windows over uPVC; asked for a revised window schedule.', by: 'u3' });
    contacts.find(c => c.id === 'c2').history.push({ d: D(-6), t: 'Meeting: liked spa option B. Wants the cost plan before schematic sign-off.', by: 'u1' });
    contacts.find(c => c.id === 'c6').history.push({ d: D(-8), t: 'Site walk at Sarjapur. Proposal sent same week.', by: 'u1' });

    const P = (id, code, name, cat, cid, stage, x) => Object.assign({ id, code, name, cat, client: cid, stage, desc: '', site: '', siteArea: 0, bua: 0, budget: 0, fee: 0, start: D(-100), end: D(300), principal: 'u1', team: [], consultants: [], priority: 'Medium', stages: HA.STAGES.slice(), incomeCat: 'Architectural Consultancy Fees', hue: 30 }, x);
    const projects = [
      P('p1', 'HA-18-004', 'Brick Veil', 'Residential', 'c16', 'Completed', { real: 1, desc: 'Four-storey home on a quadrilateral plot, clad in brick and liquid stone; the brick envelope gives the house its name.', site: 'HSR Layout, Bengaluru', siteArea: 2400, bua: 7000, budget: 0, fee: 2240000, start: '2018-03-01', end: '2021-03-31', team: ['u1'], consultants: ['Structural consultant', 'Photography credit on website'], priority: 'Low', hue: 18 }),
      P('p2', 'HA-25-011', 'JP Nagar Courtyard House', 'Residential', 'c1', 'Construction / Site Execution', { desc: 'G+2 villa around a central courtyard with a terrace pool.', site: 'JP Nagar 7th Phase', siteArea: 3000, bua: 6200, budget: 32000000, fee: 2880000, start: M(16, 5), end: D(150), team: ['u3', 'u5', 'u6'], consultants: ['Sthira Structural Consultants', 'BuildRight Contractors'], priority: 'High', hue: 22 }),
      P('p3', 'HA-26-003', 'Kaveri Hills Retreat', 'Hospitality', 'c2', 'Schematic Design', { desc: '20-key boutique retreat with spa and event lawn on a 2-acre slope.', site: 'Kanakapura Road', siteArea: 87000, bua: 24000, budget: 180000000, fee: 6720000, start: M(5, 1), end: D(700), team: ['u1', 'u2', 'u6'], consultants: ['Landscape consultant (TBD)'], priority: 'High', hue: 120, incomeCat: 'Architectural Consultancy Fees' }),
      P('p4', 'HA-26-001', 'Murthy Dental and Diagnostics', 'Healthcare', 'c3', 'Construction / Site Execution', { desc: 'Clinic fit-out over two floors: reception, four operatories, imaging and a lab.', site: 'Jayanagar 4th Block', bua: 3200, budget: 9500000, fee: 1440000, start: M(8, 3), end: D(40), team: ['u4', 'u5'], consultants: ['Lumen Lighting Studio'], priority: 'High', hue: 200, incomeCat: 'Interior Design Fees' }),
      P('p5', 'HA-25-014', 'Sunrise Business Centre', 'Commercial', 'c4', 'Statutory Approvals', { desc: 'Mixed-use building: retail at ground, four office floors above.', site: 'Banashankari 3rd Stage', siteArea: 4000, bua: 11000, budget: 140000000, fee: 4800000, start: M(10, 2), end: D(620), team: ['u3', 'u2', 'u6'], consultants: ['Sthira Structural Consultants', 'MEP consultant'], priority: 'Medium', hue: 210 }),
      P('p6', 'HA-26-005', 'Vidya Vikas Library Block', 'Institutional', 'c5', 'Design Development', { desc: 'Daylit library and eight classrooms added to an existing campus.', site: 'Uttarahalli', siteArea: 20000, bua: 18000, budget: 60000000, fee: 2560000, start: M(5, 15), end: D(480), team: ['u2', 'u5'], consultants: [], priority: 'Medium', hue: 90 }),
      P('p7', 'HA-26-008', 'Indiranagar Apartment Interiors', 'Interior Design', 'c7', 'Client Approval', { desc: 'Full interiors for a 3 BHK apartment: joinery, lighting and loose furniture.', site: 'Indiranagar', bua: 1850, budget: 6000000, fee: 1200000, start: M(3, 1), end: D(120), team: ['u4'], consultants: ['Lumen Lighting Studio'], priority: 'Medium', hue: 40, incomeCat: 'Interior Design Fees', stages: ['New Inquiry', 'Initial Consultation', 'Concept Development', 'Design Development', 'Detailed Drawings', 'Client Approval', 'Construction / Site Execution', 'Completed'] }),
      P('p8', 'HA-26-012', 'Greenleaf Courtyard Gardens', 'Landscape', 'c8', 'Initial Consultation', { desc: 'Courtyard and roof gardens for two office blocks.', site: 'Whitefield', siteArea: 5000, budget: 8000000, fee: 640000, start: D(20), end: D(240), team: ['u2'], priority: 'Low', hue: 110 }),
      P('p9', 'HA-26-013', 'Banashankari Café', 'Interior Design', 'c14', 'New Inquiry', { desc: 'Specialty coffee café, 1,200 sq ft.', site: 'Banashankari', bua: 1200, budget: 3500000, fee: 400000, start: D(35), end: D(150), team: ['u4'], priority: 'Low', hue: 30, incomeCat: 'Interior Design Fees' }),
      P('p10', 'HA-25-009', 'Sadashivanagar Residence', 'Residential', 'c17', 'On Hold', { desc: 'Luxury residence on a corner plot. Paused by client pending land documents.', site: 'Sadashivanagar', siteArea: 6000, bua: 9800, budget: 70000000, fee: 3520000, start: M(11, 4), end: D(400), team: ['u2'], priority: 'Low', hue: 15 }),
      P('p11', 'HA-19-002', 'Attavar Residence', 'Residential', 'c22', 'Completed', { real: 1, desc: 'G+4 family home: 5 car parks and a common lobby at ground, a 2.5 BHK floor each for the younger son, elder son and parents, and a top floor with home theatre, terrace garden and guest room.', site: 'Banashankari 2nd Stage, Bengaluru', siteArea: 2400, bua: 9000, fee: 1920000, start: '2019-01-01', end: '2021-12-31', team: ['u1'], priority: 'Low', hue: 28 }),
      P('p12', 'HA-23-010', 'Studio Luxe', 'Interior Design', 'c23', 'Completed', { real: 1, desc: 'Fashion retail interior: exposed concrete with gold fixtures, designer alcoves, a wooden colonnade, a central lounge and vintage-style trial rooms.', site: 'Bengaluru', fee: 960000, start: M(30, 1), end: M(22, 28), team: ['u1', 'u4'], priority: 'Low', hue: 45, incomeCat: 'Interior Design Fees' })
    ];

    let mid = 0, tid = 0;
    const milestones = [], tasks = [];
    const MS = (pid, name, due, done) => { const id = 'm' + (++mid); milestones.push({ id, pid, name, due, done: !!done }); return id; };
    const TK = (pid, mId, title, who, due, status, cat, pri, extra) => tasks.push(Object.assign({ id: 't' + (++tid), title, desc: '', pid, mid: mId, who, pri: pri || 'Medium', due, status, cat, subs: [], comments: [], archived: false, created: D(-30) }, extra));
    // p2
    let a = MS('p2', 'Structure complete', D(25)), b = MS('p2', 'Window and door package', D(45)), c = MS('p2', 'Handover', D(150));
    MS('p2', 'Building plan approval', D(-200), 1);
    TK('p2', a, 'Check 2nd floor slab reinforcement before pour', 'u3', D(2), 'In progress', 'Site Supervision', 'Urgent', { subs: [{ t: 'Review S-201 R1 with contractor', done: true }, { t: 'Site inspection', done: false }, { t: 'Sign pour card', done: false }], comments: [{ by: 'u3', t: 'Contractor wants to pour Tuesday.', d: D(-1) }] });
    TK('p2', a, 'Issue staircase details', 'u6', D(-2), 'To do', 'Drafting', 'High');
    TK('p2', b, 'Window schedule revision for Schuco', 'u5', D(6), 'In progress', 'Documentation', 'Medium');
    TK('p2', b, 'Get three quotes for main door', 'u5', D(12), 'To do', 'Client Coordination', 'Medium');
    TK('p2', a, 'Weekly site report', 'u3', D(-6), 'Done', 'Site Supervision', 'Medium');
    TK('p2', a, 'Column layout check, 1st floor', 'u3', D(-20), 'Done', 'Site Supervision', 'High');
    TK('p2', c, 'Pool waterproofing spec', 'u6', D(30), 'To do', 'Documentation', 'Low');
    // p3
    a = MS('p3', 'Schematic design sign-off', D(18)); b = MS('p3', 'Cost plan', D(28)); MS('p3', 'Concept approved', D(-40), 1);
    TK('p3', a, 'Spa block option B plans', 'u2', D(4), 'In progress', 'Architectural Design', 'High');
    TK('p3', a, 'Site sections across the slope', 'u6', D(8), 'To do', 'Drafting', 'Medium');
    TK('p3', a, 'Aerial view render', 'u5', D(10), 'To do', '3D Visualization', 'Medium');
    TK('p3', b, 'Brief QS on area statement', 'u1', D(3), 'To do', 'Consultant Coordination', 'High');
    TK('p3', a, 'Key plan and room matrix', 'u2', D(-10), 'Done', 'Architectural Design', 'Medium');
    // p4
    a = MS('p4', 'Furniture install', D(8)); b = MS('p4', 'Handover', D(40)); MS('p4', 'Civil and MEP complete', D(-15), 1);
    TK('p4', a, 'Confirm dental chair delivery date', 'u4', D(1), 'In progress', 'Client Coordination', 'Urgent');
    TK('p4', a, 'Reception joinery snag list', 'u4', D(5), 'To do', 'Site Supervision', 'High');
    TK('p4', b, 'Signage artwork approval', 'u5', D(15), 'To do', 'Interior Design', 'Medium');
    TK('p4', a, 'Lighting focus on site', 'u4', D(-3), 'Done', 'Site Supervision', 'Medium');
    TK('p4', a, 'Operatory joinery details', 'u4', D(-25), 'Done', 'Interior Design', 'High');
    TK('p4', b, 'As-built drawings', 'u5', D(35), 'To do', 'Drafting', 'Low');
    // p5
    a = MS('p5', 'Plan sanction', D(22)); b = MS('p5', 'Tender drawings', D(70)); MS('p5', 'Elevation approved', D(-30), 1); MS('p5', 'Submit fire NOC set', D(-12));
    TK('p5', a, 'Respond to BBMP query on setbacks', 'u3', D(-1), 'In progress', 'Documentation', 'Urgent');
    TK('p5', a, 'Fire NOC drawings', 'u6', D(9), 'To do', 'Drafting', 'High');
    TK('p5', b, 'Facade glazing spec with consultant', 'u2', D(30), 'To do', 'Consultant Coordination', 'Medium');
    TK('p5', a, 'Area statement update', 'u6', D(-12), 'Done', 'Documentation', 'Medium');
    // p6
    a = MS('p6', 'Design development review', D(14)); MS('p6', 'Concept approved by trust', D(-50), 1);
    TK('p6', a, 'Library roof daylight study', 'u2', D(7), 'In progress', 'Architectural Design', 'Medium');
    TK('p6', a, 'Classroom furniture layouts', 'u5', D(11), 'To do', 'Architectural Design', 'Medium');
    TK('p6', a, 'Structural grid coordination', 'u2', D(-4), 'In review', 'Consultant Coordination', 'High');
    // p7
    a = MS('p7', 'Client approval of joinery', D(5)); b = MS('p7', 'Site start', D(20));
    TK('p7', a, 'Material board for living room', 'u4', D(3), 'In review', 'Interior Design', 'High');
    TK('p7', a, 'Wardrobe internals options', 'u4', D(4), 'To do', 'Interior Design', 'Medium');
    TK('p7', b, 'Contractor BOQ', 'u7', D(14), 'To do', 'Administration', 'Medium');
    TK('p7', a, 'Living room render', 'u5', D(-5), 'Done', '3D Visualization', 'Medium');
    // p8, p9
    a = MS('p8', 'Fee proposal', D(5));
    TK('p8', a, 'Prepare landscape fee proposal', 'u2', D(5), 'To do', 'Administration', 'Medium');
    a = MS('p9', 'First meeting', D(2));
    TK('p9', a, 'Collect café brief and menu plan', 'u4', D(2), 'To do', 'Client Coordination', 'Medium');
    TK('p5', a, 'Prepare BBMP scrutiny fee challan', '', D(3), 'To do', 'Administration', 'High');
    TK('p3', b, 'Order stone and timber samples for spa', '', D(5), 'To do', 'Interior Design', 'Medium');
    // studio tasks
    TK('', '', 'Renew rendering software licences', 'u9', D(10), 'To do', 'Administration', 'Medium');
    TK('', '', 'Update website portfolio with Studio Luxe photos', 'u8', D(-4), 'In progress', 'Documentation', 'Medium');
    TK('', '', 'File GST return for the month', 'u7', D(1), 'To do', 'Administration', 'High');

    const appts = [];
    let aid = 0;
    const AP = (type, title, date, time, pid, cid, who, loc, status, notes) => appts.push({ id: 'a' + (++aid), type, title, date, time, dur: 60, pid, cid, who, loc, notes: notes || '', remind: '1 day before', status: status || 'Scheduled', attended: status === 'Completed' ? who.slice() : [] });
    AP('Site Visit', 'Slab inspection', D(1), '10:00', 'p2', 'c1', ['u3'], 'JP Nagar site');
    AP('Site Visit', 'Joinery snag walk', D(0), '10:00', 'p4', 'c3', ['u4'], 'Jayanagar clinic');
    AP('Design Review', 'Library roof options with Ananya', D(0), '16:30', 'p6', '', ['u1', 'u2'], 'Studio');
    AP('Concept Presentation', 'Spa block options', D(3), '15:00', 'p3', 'c2', ['u1', 'u2'], 'Studio, Banashankari');
    AP('Client Approval Meeting', 'Joinery and materials sign-off', D(5), '11:30', 'p7', 'c7', ['u4'], 'Client home, Indiranagar');
    AP('Initial Client Consultation', 'Café brief', D(2), '17:00', 'p9', 'c14', ['u4'], 'Studio, Banashankari');
    AP('Consultant Meeting', 'Structure coordination', D(4), '12:00', 'p5', 'c9', ['u3', 'u2'], 'Video call');
    AP('Internal Design Review', 'Weekly studio pin-up', D(6), '16:00', '', '', ['u1', 'u2', 'u3', 'u4', 'u5', 'u6'], 'Studio');
    AP('Site Visit', 'Furniture install check', D(8), '10:30', 'p4', 'c3', ['u4'], 'Jayanagar clinic');
    AP('Design Review', 'Library roof daylight', D(9), '14:00', 'p6', 'c5', ['u2'], 'Vidya Vikas campus');
    AP('Contractor Meeting', 'Window package', D(12), '11:00', 'p2', 'c10', ['u3', 'u5'], 'JP Nagar site');
    AP('Initial Client Consultation', 'Landscape walk-through', D(15), '09:30', 'p8', 'c8', ['u2'], 'Whitefield');
    AP('Project Handover', 'Clinic handover', D(40), '11:00', 'p4', 'c3', ['u1', 'u4'], 'Jayanagar clinic');
    AP('Design Discussion', 'Villa brief', D(-8), '16:00', '', 'c6', ['u1'], 'Sarjapur plot', 'Completed', 'Client wants a single-level plan.');
    AP('Site Visit', 'Column check', D(-20), '10:00', 'p2', 'c1', ['u3'], 'JP Nagar site', 'Completed');
    AP('Client Approval Meeting', 'Elevation approval', D(-30), '12:00', 'p5', 'c4', ['u1', 'u3'], 'Sunrise office', 'Completed');
    AP('Design Review', 'Living room render review', D(-4), '15:00', 'p7', 'c7', ['u4'], 'Video call', 'Completed');
    AP('Concept Presentation', 'Hotel concept intro', D(-2), '11:00', '', 'c18', ['u1'], 'Video call', 'Completed');

    const visits = [
      { id: 'v1', pid: 'p2', date: D(-20), who: 'u3', purpose: 'Column layout check, 1st floor', notes: 'Two columns shifted 40 mm; contractor to correct before shuttering.', status: 'Completed' },
      { id: 'v2', pid: 'p2', date: D(-6), who: 'u3', purpose: 'Weekly progress', notes: '1st floor slab curing. Staircase waist slab pending.', status: 'Completed' },
      { id: 'v3', pid: 'p4', date: D(-3), who: 'u4', purpose: 'Lighting focus', notes: 'Adjusted 6 downlights in operatories.', status: 'Completed' },
      { id: 'v7', pid: 'p4', date: D(0), who: 'u4', purpose: 'Joinery snag walk', notes: '', status: 'Planned' },
      { id: 'v4', pid: 'p2', date: D(1), who: 'u3', purpose: 'Slab reinforcement inspection', notes: '', status: 'Planned' },
      { id: 'v5', pid: 'p4', date: D(8), who: 'u4', purpose: 'Furniture install check', notes: '', status: 'Planned' },
      { id: 'v6', pid: 'p6', date: D(9), who: 'u2', purpose: 'Survey existing roof', notes: '', status: 'Planned' }
    ];

    // invoices: [pid, monthsAgo, subtotal, paidShare, label, sent]
    const invSpec = [
      ['p2', 14, 288000, 1, 'Advance on appointment'], ['p5', 10, 480000, 1, 'Advance on appointment'],
      ['p2', 11, 576000, 1, 'Concept and schematic design'], ['p2', 8, 576000, 1, 'Design development'], ['p2', 5, 432000, 1, 'Construction drawings, part 1'], ['p2', 1, 432000, 0, 'Construction drawings, part 2'],
      ['p5', 9, 960000, 1, 'Concept stage'], ['p5', 4, 720000, 1, 'Schematic design'], ['p5', 0, 720000, 0, 'Approval drawings', 1],
      ['p4', 7, 432000, 1, 'Design and BOQ'], ['p4', 3, 360000, 1, 'Interiors stage 2'], ['p4', 2, 360000, 0.4, 'Interiors stage 3'],
      ['p3', 4, 1344000, 1, 'Advance on appointment'], ['p3', 1, 1008000, 0.5, 'Concept design'],
      ['p6', 4, 512000, 1, 'Concept design'], ['p6', 2, 384000, 1, 'Schematic design'],
      ['p7', 2, 240000, 1, 'Concept and space planning'], ['p7', 0, 240000, 0, 'Design development', 0],
      ['p10', 10, 704000, 1, 'Concept design'], ['p6', 0, 384000, 1, 'Design development, part 1'], ['p10', 6, 528000, 0, 'Schematic design']
    ];
    const invoices = invSpec.map((s, i) => {
      const p = projects.find(x => x.id === s[0]); const date = M(s[1], 8); const dd = new Date(date); dd.setDate(dd.getDate() + 15);
      const total = Math.round(s[2] * 1.18); const pays = [];
      if (s[3] > 0) { const pd = new Date(date); pd.setDate(pd.getDate() + 12); pays.push({ d: iso(pd > T0 ? T0 : pd), amt: Math.round(total * s[3]), mode: i % 3 ? 'NEFT' : 'UPI' }); }
      return { id: 'i' + (i + 1), no: 'HA/' + (date.slice(2, 4)) + '-' + String(101 + i), cid: p.client, pid: p.id, date, due: iso(dd), items: [{ d: s[4], amt: s[2] }], gst: 18, cat: p.incomeCat, sent: s[5] === undefined ? true : !!s[5], payments: pays };
    });

    const expenses = []; let eid = 0;
    const EX = (date, cat, amt, pid, note) => expenses.push({ id: 'e' + (++eid), date, cat, amt, pid: pid || '', note: note || '' });
    for (let m = 11; m >= 0; m--) { EX(M(m, 1), 'Salaries', 420000, '', 'Studio payroll'); EX(M(m, 3), 'Office Expenses', 70000, '', 'Rent, power, internet'); EX(M(m, 5), 'Software Subscriptions', m % 6 === 0 ? 240000 : 38000, '', m % 6 === 0 ? 'Annual CAD and rendering licences' : 'Cloud and SaaS'); }
    EX(M(9, 12), 'Consultants', 180000, 'p5', 'Structural consultant, concept'); EX(M(5, 14), 'Consultants', 150000, 'p2', 'Structural consultant'); EX(M(2, 18), 'Consultants', 90000, 'p3', 'Survey and contour mapping');
    EX(M(6, 20), 'Printing', 24000, 'p5', 'Approval drawing sets'); EX(M(1, 9), 'Printing', 18000, 'p5', 'Revised sanction sets');
    EX(M(3, 11), 'Site Visits', 16000, 'p2', 'Site travel, quarter'); EX(M(1, 22), 'Travel', 22000, 'p3', 'Site trips, Kanakapura');
    EX(M(2, 4), 'Materials and Models', 45000, 'p3', 'Massing model'); EX(M(4, 16), 'Photography', 60000, 'p12', 'Portfolio shoot'); EX(M(1, 2), 'Marketing', 35000, '', 'Instagram promotion'); EX(M(0, 4), 'Site Visits', 9000, 'p4', 'Site travel');

    const docs = []; let did = 0;
    const DC = (name, cat, pid, cid, rev, by, date, tags, access, size) => { const revs = []; const r = +rev.slice(1); for (let k = 0; k <= r; k++) revs.push({ rev: 'R' + k, date: k === r ? date : D(-(r - k) * 20 - 30), by, note: k === 0 ? 'First issue' : 'Revised per comments' }); docs.push({ id: 'd' + (++did), name, cat, pid, cid, tags, rev, by, date, access: access || 'Project team', size: size || '2.4 MB', revs }); };
    DC('A-101 Ground floor plan.pdf', 'Floor Plans', 'p2', 'c1', 'R3', 'u6', D(-70), ['IFC'], 'Project team', '1.8 MB');
    DC('A-102 First floor plan.pdf', 'Floor Plans', 'p2', 'c1', 'R2', 'u6', D(-70), ['IFC']);
    DC('A-301 Elevations.pdf', 'Elevations', 'p2', 'c1', 'R4', 'u5', D(-30), ['Approved']);
    DC('S-201 Second floor slab.pdf', 'Structural Drawings', 'p2', 'c1', 'R1', 'u3', D(-7), ['IFC', 'Consultant']);
    DC('Site report week 49.pdf', 'Site Reports', 'p2', 'c1', 'R0', 'u3', D(-6), ['Weekly']);
    DC('Consultancy agreement, signed.pdf', 'Contracts', 'p2', 'c1', 'R0', 'u1', M(16, 10), ['Signed'], 'Principal and admin');
    DC('Spa block option B.pdf', 'Architectural Drawings', 'p3', 'c2', 'R1', 'u2', D(-5), ['Options']);
    DC('Aerial concept render.jpg', '3D Renders', 'p3', 'c2', 'R0', 'u5', D(-40), ['Concept'], 'Whole studio', '6.1 MB');
    DC('Client brief.pdf', 'Client Briefs', 'p3', 'c2', 'R0', 'u1', M(5, 3), ['Brief']);
    DC('Fee proposal.pdf', 'Proposals', 'p3', 'c2', 'R1', 'u1', M(5, 8), ['Fees'], 'Principal and admin');
    DC('Operatory joinery details.pdf', 'Interior Drawings', 'p4', 'c3', 'R1', 'u4', D(-25), ['IFC']);
    DC('Reception render.jpg', '3D Renders', 'p4', 'c3', 'R2', 'u5', D(-90), ['Approved'], 'Whole studio', '4.2 MB');
    DC('Site plan, sanction set.pdf', 'Approvals', 'p5', 'c4', 'R5', 'u6', D(-20), ['Submitted']);
    DC('Typical floor plan.pdf', 'Floor Plans', 'p5', 'c4', 'R3', 'u6', D(-20), ['Submitted']);
    DC('Section A-A.pdf', 'Sections', 'p5', 'c4', 'R2', 'u6', D(-20), ['Submitted']);
    DC('Library roof daylight study.pdf', 'Architectural Drawings', 'p6', 'c5', 'R0', 'u2', D(-2), ['Study']);
    DC('Living room material board.pdf', 'Interior Drawings', 'p7', 'c7', 'R1', 'u4', D(-3), ['For approval']);
    DC('Brick Veil handover set.pdf', 'Project Handover Documents', 'p1', 'c16', 'R0', 'u1', '2021-03-31', ['Archive'], 'Principal and admin', '12 MB');

    const templates = [
      { id: 'tp1', name: 'Architectural Consultancy Agreement', body: 'ARCHITECTURAL CONSULTANCY AGREEMENT\n\nThis agreement is made on {{date}} between {{client_name}} ("the Client") and {{studio}} ("the Architect"), represented by {{principal}}.\n\n1. Project: {{project_name}} at {{site}}.\n2. Scope: architectural design from concept to completion, as set out in Schedule A.\n3. Professional fee: {{fee}} plus GST, payable at the stages in Schedule B.\n4. Deliverables, revisions and timelines: as agreed in writing for each stage.\n5. Copyright in drawings remains with the Architect.\n6. Termination: either party may terminate with 30 days written notice; fees for completed stages remain payable.\n\nSigned for the Client: ____________________\nSigned for the Architect: ____________________' },
      { id: 'tp2', name: 'Design Service Proposal', body: 'DESIGN SERVICE PROPOSAL\n\nPrepared for {{client_name}} on {{date}}\nProject: {{project_name}}, {{site}}\n\nOur understanding of the brief:\n{{requirements}}\n\nScope of services:\n- Concept design and presentations\n- Design development and working drawings\n- Statutory approval drawings\n- Periodic site supervision\n\nProfessional fee: {{fee}} plus GST.\n\n{{principal}}\n{{studio}}' },
      { id: 'tp3', name: 'Client Brief Form', body: 'CLIENT BRIEF\n\nClient: {{client_name}}\nProject: {{project_name}}\nSite: {{site}}\nDate: {{date}}\n\nRequirements: {{requirements}}\nPreferred style: {{style}}\nEstimated budget: {{budget}}\n\nRooms and spaces needed:\n\nMust-haves:\n\nThings to avoid:\n' },
      { id: 'tp4', name: 'Project Fee Proposal', body: 'FEE PROPOSAL\n\n{{client_name}} · {{project_name}} · {{date}}\n\nTotal professional fee: {{fee}} plus GST\n\nStage-wise payment:\n- On appointment: 15%\n- Concept approval: 15%\n- Schematic design: 15%\n- Design development: 20%\n- Working drawings: 20%\n- Site supervision and handover: 15%\n\n{{principal}}, {{studio}}' },
      { id: 'tp5', name: 'Site Visit Report', body: 'SITE VISIT REPORT\n\nProject: {{project_name}}\nSite: {{site}}\nDate: {{date}}\nVisited by:\n\nWork in progress:\n\nObservations:\n\nInstructions to contractor:\n\nNext visit:' },
      { id: 'tp6', name: 'Meeting Minutes', body: 'MINUTES OF MEETING\n\nProject: {{project_name}}\nClient: {{client_name}}\nDate: {{date}}\nAttendees:\n\nPoints discussed:\n1.\n2.\n\nDecisions:\n\nAction items (who, by when):\n' },
      { id: 'tp7', name: 'Design Approval Form', body: 'DESIGN APPROVAL\n\nI, {{client_name}}, approve the design for {{project_name}} as presented on {{date}}, including the drawings listed below.\n\nDrawings approved:\n\nComments:\n\nSignature: ____________________' },
      { id: 'tp8', name: 'Project Handover Form', body: 'PROJECT HANDOVER\n\nProject: {{project_name}}, {{site}}\nClient: {{client_name}}\nHandover date: {{date}}\n\nDocuments handed over:\n- As-built drawings\n- Warranties and manuals\n- Approvals and certificates\n\nPending snags:\n\nReceived by: ____________________' },
      { id: 'tp9', name: 'Consultant Agreement', body: 'CONSULTANT AGREEMENT\n\nBetween {{studio}} and ____________________ (the Consultant)\nProject: {{project_name}}, {{site}}\nDate: {{date}}\n\nScope of consultancy:\nFee:\nDeliverables and timelines:\nCoordination: the Consultant will attend coordination meetings called by the Architect.\n\nSigned: ____________________' }
    ];

    const portfolio = [
      { id: 'pf1', pid: 'p1', name: 'Brick Veil', cat: 'Residential', loc: 'HSR Layout, Bengaluru', desc: projects[0].desc, specs: 'Site 2,400 sq ft · Built 7,000 sq ft · 2018 to 2021', credits: 'Photography: Shamanth Patil · Styling: Shruthi Rastogi', featured: true, pub: 'Published', photos: 6, real: 1 },
      { id: 'pf2', pid: 'p11', name: 'Attavar Residence', cat: 'Residential', loc: 'Banashankari 2nd Stage, Bengaluru', desc: projects[10].desc, specs: 'Site 2,400 sq ft · Built 9,000 sq ft · 2019 to 2021', credits: '', featured: true, pub: 'Published', photos: 7, real: 1 },
      { id: 'pf3', pid: 'p12', name: 'Studio Luxe', cat: 'Interior Design', loc: 'Bengaluru', desc: projects[11].desc, specs: 'Facts on the website page belong to Brick Veil; correct figures needed', credits: '', featured: false, pub: 'Needs update', photos: 6, real: 1 },
      { id: 'pf4', pid: 'p4', name: 'Murthy Dental and Diagnostics', cat: 'Healthcare', loc: 'Jayanagar', desc: 'Clinic interior (demo).', specs: '3,200 sq ft', credits: '', featured: false, pub: 'Draft', photos: 0 },
      { id: 'pf5', pid: 'p7', name: 'Indiranagar Apartment', cat: 'Interior Design', loc: 'Indiranagar', desc: 'Apartment interiors (demo).', specs: '1,850 sq ft', credits: '', featured: false, pub: 'Draft', photos: 0 }
    ];
    const campaigns = [
      { id: 'cp1', name: 'Brick Veil feature push', obj: 'Get the project published in two design magazines', platform: 'Publications', pid: 'p1', budget: 20000, start: D(-30), end: D(30), who: 'u8', status: 'Active', results: 'One magazine shortlisted the story.' },
      { id: 'cp2', name: 'Instagram: process series', obj: 'Show the studio at work; 3 posts a week', platform: 'Instagram', pid: '', budget: 35000, start: D(-45), end: D(45), who: 'u8', status: 'Active', results: '+640 followers, 22 enquiries' },
      { id: 'cp3', name: 'Website portfolio refresh', obj: 'Fix broken category pages and add 10 projects', platform: 'Website', pid: '', budget: 60000, start: D(5), end: D(60), who: 'u8', status: 'Planned', results: '' },
      { id: 'cp4', name: 'IIA awards submission', obj: 'Submit Attavar Residence', platform: 'Awards', pid: 'p11', budget: 15000, start: D(-90), end: D(-60), who: 'u8', status: 'Completed', results: 'Submitted; results in March.' }
    ];
    const content = [
      { id: 'ct1', date: D(1), platform: 'Instagram', title: 'Brick Veil facade detail reel', pid: 'p1', status: 'Scheduled' },
      { id: 'ct2', date: D(3), platform: 'Instagram', title: 'Studio pin-up behind the scenes', pid: '', status: 'Draft' },
      { id: 'ct3', date: D(6), platform: 'Website', title: 'Add Attavar Residence gallery', pid: 'p11', status: 'Draft' },
      { id: 'ct4', date: D(8), platform: 'Instagram', title: 'Clinic reception: before and after', pid: 'p4', status: 'Idea' },
      { id: 'ct5', date: D(-2), platform: 'LinkedIn', title: 'Hiring: project architect', pid: '', status: 'Published' },
      { id: 'ct6', date: D(12), platform: 'Publication', title: 'Brick Veil story to magazine', pid: 'p1', status: 'Draft' },
      { id: 'ct7', date: D(15), platform: 'Instagram', title: 'Kaveri Hills concept sketch', pid: 'p3', status: 'Idea' }
    ];
    const ideas = [
      { id: 'id1', t: 'Material library tour video', col: 'Ideas' }, { id: 'id2', t: 'Case study: courtyard homes in Bengaluru', col: 'Ideas' },
      { id: 'id3', t: 'Monthly site diary on Instagram stories', col: 'Planned' }, { id: 'id4', t: 'Principal talk at BMS School of Architecture', col: 'Planned' },
      { id: 'id5', t: 'New studio photography', col: 'Done' }
    ];
    const leads = [
      { id: 'l1', cid: 'c6', title: 'Sarjapur weekend villa', stage: 'Proposal Sent', owner: 'u1', value: 2000000, created: D(-21), notes: [{ d: D(-8), t: 'Proposal sent: ₹20 L fee.', by: 'u1' }] },
      { id: 'l2', cid: 'c8', title: 'Greenleaf gardens', stage: 'Project Confirmed', owner: 'u2', value: 400000, created: D(-30), pid: 'p8', notes: [] },
      { id: 'l3', cid: 'c14', title: 'Banashankari café', stage: 'Initial Consultation', owner: 'u4', value: 250000, created: D(-9), pid: 'p9', notes: [] },
      { id: 'l4', cid: 'c15', title: 'Basavanagudi bungalow renovation', stage: 'New Inquiry', owner: 'u5', value: 900000, created: D(-3), notes: [] },
      { id: 'l5', cid: 'c18', title: 'Coorg boutique hotel', stage: 'Brief Received', owner: 'u1', value: 3600000, created: D(-14), notes: [{ d: D(-2), t: 'Intro call done; brief received.', by: 'u1' }] },
      { id: 'l6', cid: 'c19', title: 'Malleshwaram eye clinic', stage: 'Negotiation', owner: 'u4', value: 560000, created: D(-25), notes: [{ d: D(-5), t: 'Client asked for 10% off the fee.', by: 'u4' }] },
      { id: 'l7', cid: 'c20', title: 'Doddaballapur farmhouse', stage: 'Not Proceeding', owner: 'u5', value: 1200000, created: D(-40), notes: [{ d: D(-20), t: 'Client postponed indefinitely.', by: 'u5' }] },
      { id: 'l8', cid: 'c21', title: 'Koramangala coworking floor', stage: 'New Inquiry', owner: 'u3', value: 1000000, created: D(-1), notes: [] }
    ];
    const approvals = [
      { id: 'ap1', kind: 'Design approval', title: 'Spa block option B: schematic plans', pid: 'p3', by: 'u2', created: D(-4), due: D(0), detail: 'Ananya needs your sign-off before the plans go to Kaveri Hospitality on the 22nd. Option B moves the spa downhill and saves about 40 m of retaining wall.', status: 'Pending' },
      { id: 'ap2', kind: 'Variation', title: 'Change order: granite stair cladding (+₹1.2 L to client)', pid: 'p2', by: 'u3', created: D(-2), due: D(2), detail: 'The client asked for granite instead of kota on the staircase. Contractor quote adds ₹1.2 L. Needs your approval before it goes to the client.', status: 'Pending' },
      { id: 'ap3', kind: 'Expense', title: 'MEP consultant fee ₹3.5 L', pid: 'p5', by: 'u3', created: D(-6), due: D(-1), detail: 'Fire NOC drawings cannot be finished without MEP inputs. Vikram has a quote of ₹3.5 L from the consultant.', status: 'Pending' },
      { id: 'ap4', kind: 'Fee proposal', title: 'Coorg boutique hotel: fee proposal ₹36 L', pid: '', by: 'u2', created: D(-1), due: D(4), detail: 'Ananya has drafted the fee proposal for Nandini Ventures and needs your go-ahead to send it. 4% of an estimated ₹9 Cr project cost.', status: 'Pending' },
      { id: 'ap5', kind: 'Escalation', title: 'Karthik has 6 open tasks across 4 projects', pid: '', by: 'u2', created: D(-1), due: D(1), detail: 'Ananya flags that Karthik cannot finish the Kaveri render and the Vidya Vikas layouts this week. Suggest moving one to Divya.', status: 'Pending' },
      { id: 'ap6', kind: 'Design approval', title: 'Living room material board R1', pid: 'p7', by: 'u4', created: D(-3), due: D(1), detail: 'Meera wants your approval on the cane and brass palette before the client meeting on the 24th.', status: 'Pending' }
    ];
    const waits = [
      { id: 'w1', pid: 'p7', cid: 'c7', what: 'Approval of joinery drawings', since: D(-8), resolved: false },
      { id: 'w2', pid: 'p3', cid: 'c2', what: 'Comments on the cost plan brief', since: D(-6), resolved: false },
      { id: 'w3', pid: 'p2', cid: 'c1', what: 'Choice of main door from three quotes', since: D(-3), resolved: false },
      { id: 'w4', pid: 'p10', cid: 'c17', what: 'Land documents to restart the project', since: D(-75), resolved: false }
    ];
    const activity = [];
    let acid = 0;
    const AC = (d, type, t, pid, by) => activity.push({ id: 'ac' + (++acid), d, type, t, pid: pid || '', by });
    AC(D(-1) + 'T18:10', 'inquiry', 'New inquiry: Orbit Coworking, Koramangala coworking floor', '', 'u9');
    AC(D(-2) + 'T12:30', 'approval', 'Kaveri Hospitality approved the concept direction for the spa block', 'p3', 'u1');
    AC(D(-3) + 'T16:05', 'drawing', 'Living room material board revised to R1', 'p7', 'u4');
    AC(D(-3) + 'T11:00', 'visit', 'Site visit completed: lighting focus at the clinic', 'p4', 'u4');
    AC(D(-4) + 'T10:20', 'payment', 'Payment received on HA/26 invoice for Vidya Vikas Library Block', 'p6', 'u7');
    AC(D(-5) + 'T15:40', 'task', 'Task completed: Living room render', 'p7', 'u5');
    AC(D(-6) + 'T17:00', 'visit', 'Site visit completed: weekly progress at JP Nagar', 'p2', 'u3');
    AC(D(-7) + 'T13:00', 'drawing', 'S-201 Second floor slab issued for construction', 'p2', 'u3');
    AC(D(-9) + 'T10:00', 'project', 'New project created: Banashankari Café', 'p9', 'u4');

    return { v: 3, approvals, waits, resolved: {}, assigned: {}, team, contacts, leads, projects, milestones, tasks, appts, visits, invoices, expenses, docs, templates, portfolio, campaigns, content, ideas, activity,
      settings: { studio: 'Haarsha Architects', gst: 18, prefix: 'HA/', currency: 'INR', addr: '3004/1, 2nd Main Rd, Siddanna Layout, Banashankari Stage II, Bengaluru 560070', defaultStages: HA.STAGES.slice() },
      me: 'u1', read: [], seq: 500 };
  };
})();
