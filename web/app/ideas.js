// A ready-made first plan, so nobody starts from a blank page. No AI: common jobs, timed backwards
// from the big moment and shared between the people who are helping, with no one in two places at once.
//   [what, minutes before the big moment, how long it takes, tag, more]
const EVERY = [
  ['Buy the groceries', 570, 75, 'food', { food: true, buy: true }], ['Tidy the house', 450, 60, 'house'], ['Prepare the food', 330, 90, 'food', { food: true }],
  ['Put the drinks in the fridge', 240, 15, 'food', { food: true }], ['Pick up the guests', 180, 60, 'travel'], ['Set the table', 75, 30, 'house'], ['Get dressed', 45, 30, 'people', { you: true }],
];
const MORE = {
  Christmas: [['Put the turkey in the oven', 345, 240, 'food', { food: true, oven: true }], ['Wrap the last presents', 400, 45, 'gifts'], ['Hang the lights', 270, 40, 'house']],
  'New Year': [['Hang the decorations', 270, 40, 'house'], ['Make the playlist', 210, 20, 'people'], ['Call the family far away', 120, 20, 'people']],
  Birthday: [['Collect the birthday cake', 300, 45, 'food', { food: true, buy: true }], ['Blow up the balloons', 150, 30, 'house'], ['Wrap the present', 210, 20, 'gifts']],
  Thanksgiving: [['Put the turkey in the oven', 345, 240, 'food', { food: true, oven: true }], ['Make the dessert', 480, 60, 'food', { food: true }]],
  'Family visit': [['Make up the spare beds', 390, 40, 'house'], ['Check when everyone arrives', 600, 15, 'people']],
};
const q = (n) => Math.round(n / 15) * 15;

/** @returns {{title:string,start:number,minutes:number,owner:string,tag:string,food:boolean,hands_off:boolean,cost:number|null,on:boolean}[]} */
export function firstPlan({ kind, time, people = [], earliest = 420 }) {
  const list = [...EVERY, ...(MORE[kind] ?? [])].sort((a, b) => b[1] - a[1]), room = Math.max(60, time - earliest), squeeze = Math.min(1, room / list[0][1]);
  const busy = Object.fromEntries(['You', ...people].map((p) => [p, []])), out = [];
  for (const [title, before, long, tag, x = {}] of list) {
    const minutes = x.oven ? long : Math.max(10, Math.round(long * Math.max(squeeze, 0.5) / 5) * 5); let start = Math.max(earliest, q(time - before * squeeze));
    if (x.oven) { if (start + minutes > time) continue; }
    // Whoever has the least to do gets it. If everybody is busy then, it waits until somebody is free.
    const free = (p) => !busy[p].some(([a, b]) => start < b && a < start + minutes), who = () => (x.you ? ['You'] : Object.keys(busy)).filter(free).sort((a, b) => busy[a].reduce((n, [s, e]) => n + e - s, 0) - busy[b].reduce((n, [s, e]) => n + e - s, 0))[0];
    let owner = x.oven ? 'You' : who(); while (!owner && start + minutes + 15 <= time) { start += 15; owner = who(); }
    if (!owner || start + minutes > time) continue;
    if (!x.oven) busy[owner].push([start, start + minutes]);
    out.push({ title, start, minutes, owner, tag, food: !!x.food, hands_off: !!x.oven, cost: x.buy ? null : 0, on: true });
  }
  return out.sort((a, b) => a.start - b.start);
}
