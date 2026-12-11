/* Data — PRC AELE Subject Blueprint (Resolution 04, 2026 & 2010 TOS)
   Edit weights, schedules, or alias mappings here when PRC updates exam programs. */

export const SUBJECT_CATEGORIES = [
  {
    id: 'day1',
    name: 'Day 1 — Foundations & Flight Physics',
    subtitle: 'Mathematics (10%) & Aerodynamics (25%)',
    totalWeight: 35,
    typicalItemsLabel: '35% combined PRC weight',
    typicalTimeLabel: '3–4 hrs per subject',
    defaultOfficialItems: 50,
    defaultTimeMinutes: 180,
  },
  {
    id: 'day2',
    name: 'Day 2 — Structures & Fabrication',
    subtitle: 'Structures & Design (20%) & Construction, Repair & Modification (15%)',
    totalWeight: 35,
    typicalItemsLabel: '35% combined PRC weight',
    typicalTimeLabel: '3–4 hrs per subject',
    defaultOfficialItems: 50,
    defaultTimeMinutes: 180,
  },
  {
    id: 'day3',
    name: 'Day 3 — Propulsion & Professional Practice',
    subtitle: 'Power Plant (20%) & Economics, Management, Laws & Ethics (10%)',
    totalWeight: 30,
    typicalItemsLabel: '30% combined PRC weight',
    typicalTimeLabel: '3–4 hrs per subject',
    defaultOfficialItems: 50,
    defaultTimeMinutes: 180,
  },
];

export const SUBJECTS = [
  {
    id: 'math',
    code: 'MA',
    name: 'Mathematics',
    shortName: 'Mathematics',
    category: 'day1',
    weight: 10,
    officialItemCount: 50,
    officialTimeMinutes: 180,
    timeAllocationLabel: '3 hrs',
    minTimeMinutes: 60,
    maxTimeMinutes: 180,
    description: 'Algebra, trigonometry, bearings, analytic geometry, calculus, differential equations, and engineering probability.',
  },
  {
    id: 'aero',
    code: 'AD',
    name: 'Aerodynamics',
    shortName: 'Aerodynamics',
    category: 'day1',
    weight: 25,
    officialItemCount: 50,
    officialTimeMinutes: 240,
    timeAllocationLabel: '4 hrs',
    minTimeMinutes: 60,
    maxTimeMinutes: 240,
    description: 'Standard atmosphere, airfoil & wing theory, subsonic/compressible flow, nozzles, flight performance, stability & control.',
  },
  {
    id: 'structures',
    code: 'ST',
    name: 'Aircraft Structures and Design',
    shortName: 'Structures & Design',
    category: 'day2',
    weight: 20,
    officialItemCount: 50,
    officialTimeMinutes: 240,
    timeAllocationLabel: '4 hrs',
    minTimeMinutes: 60,
    maxTimeMinutes: 240,
    description: 'Strength of materials, beams, shear flow, trusses, buckling, flight load factors, and airframe structural design.',
  },
  {
    id: 'construction',
    code: 'CR',
    name: 'Aircraft Construction, Repair and Modification',
    shortName: 'Construction & Repair',
    category: 'day2',
    weight: 15,
    officialItemCount: 50,
    officialTimeMinutes: 180,
    timeAllocationLabel: '3 hrs',
    minTimeMinutes: 60,
    maxTimeMinutes: 180,
    description: 'Aerospace metallurgy, composites, sheet-metal fabrication, weight & balance, NDT, corrosion control, and repair standards.',
  },
  {
    id: 'powerplant',
    code: 'PP',
    name: 'Aircraft Power Plant',
    shortName: 'Power Plant',
    category: 'day3',
    weight: 20,
    officialItemCount: 50,
    officialTimeMinutes: 240,
    timeAllocationLabel: '4 hrs',
    minTimeMinutes: 60,
    maxTimeMinutes: 240,
    description: 'Thermodynamics, reciprocating & gas turbine engines, propellers, jet/rocket propulsion, fuel efficiency, and performance.',
  },
  {
    id: 'ethics',
    code: 'EE',
    name: 'Engineering Economics and Management, Laws and Ethics',
    shortName: 'Econ, Laws & Ethics',
    category: 'day3',
    weight: 10,
    officialItemCount: 50,
    officialTimeMinutes: 180,
    timeAllocationLabel: '3 hrs',
    minTimeMinutes: 60,
    maxTimeMinutes: 180,
    description: 'PD 1570 Aeronautical Engineering Decree, RA 9497 / CAAP / PCAR, ICAO, engineering economy, management, and ethics.',
  },
];

export function getSubjectById(id) {
  return SUBJECTS.find((s) => s.id === id) || null;
}

export function resolveSubjectId(input) {
  if (!input) return null;
  const cleaned = String(input).trim().toLowerCase();
  if (!cleaned) return null;

  const exact = SUBJECTS.find(
    (s) =>
      s.id === cleaned ||
      s.code.toLowerCase() === cleaned ||
      s.name.toLowerCase() === cleaned ||
      s.shortName.toLowerCase() === cleaned
  );
  if (exact) return exact.id;

  const aliasMap = {
    'mathematics': 'math',
    'math': 'math',
    'aerodynamics': 'aero',
    'aero': 'aero',
    'structures': 'structures',
    'structure': 'structures',
    'aircraft design': 'structures',
    'construction': 'construction',
    'repair': 'construction',
    'modification': 'construction',
    'powerplant': 'powerplant',
    'power plant': 'powerplant',
    'propulsion': 'powerplant',
    'ethics': 'ethics',
    'economics': 'ethics',
    'economy': 'ethics',
    'management': 'ethics',
    'laws': 'ethics',
    'air law': 'ethics',
    'pd 1570': 'ethics',
  };

  for (const [alias, id] of Object.entries(aliasMap)) {
    if (cleaned.includes(alias)) return id;
  }
  return null;
}

export function getCategoryById(id) {
  return SUBJECT_CATEGORIES.find((c) => c.id === id) || null;
}
