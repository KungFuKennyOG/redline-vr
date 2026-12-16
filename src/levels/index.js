// Level registry. Each level folder exports `create(E)` from its index.js (loaded lazily, one chunk per level).
const loaders = import.meta.glob('./*/index.js');

const ALL = [
  {
    id: 'endless', num: '∞', title: 'EVERY DOOR', tagline: 'ANOTHER COUNTRY. ANOTHER HOUR. SAME BAD DAY.',
    blurb: 'An endless run. Every stairwell door opens somewhere else: Moscow rooftops, a Tokyo back street at midnight, a Tijuana market at sunset. Cross the room, survive what happens in it, take the next door. Die and you are back at door one in a second.',
  },
  {
    id: 'redline', num: '01', title: 'CODE BLUE', tagline: 'THEY STOPPED YOUR HEART. IT DIDN’T TAKE.',
    blurb: 'Meridian Medical, golden hour. You wake up on a gurney with a stranger’s implant in your chest and a gunship outside the window. Keep the heart pumping all the way to the street.',
  },
];
export const LEVELS = ALL.filter(l => !l.hidden);
export const levelById = (id) => ALL.find(l => l.id === id) || LEVELS[0];
export const findLevel = (id) => ALL.find(l => l.id === id) || null;
export function loadLevel(id) { const l = loaders[`./${id}/index.js`]; if (!l) throw new Error('unknown level ' + id); return l(); }
