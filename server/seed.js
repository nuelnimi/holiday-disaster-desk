// A made-up family, so anyone can try the desk without typing in their own life first.
const t = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

export function seedFor(today) {
  const d = new Date(today.getTime() + 864e5);
  return {
    event_name: 'The Big Holiday Dinner',
    event_date: d.toISOString().slice(0, 10),
    currency: '₦',
    tasks: [
      { id: 'tsk_market', title: 'Buy rice, vegetables and drinks', start: t('09:00'), minutes: 75, cost: 12000, owner: 'You', food: true, tag: 'food' },
      { id: 'tsk_turkey', title: 'Turkey goes in the oven', start: t('10:45'), minutes: 240, cost: 0, owner: 'You', food: true, hands_off: true, tag: 'food' },
      { id: 'tsk_dessert', title: 'Collect the yule log from Sweet Tooth', start: t('14:00'), minutes: 45, cost: 9500, owner: 'You', food: true, tag: 'food' },
      { id: 'tsk_table', title: 'Set the table for eight', start: t('15:30'), minutes: 30, cost: 0, owner: 'Tunde', tag: 'house' },
      { id: 'tsk_lights', title: 'Untangle and hang the lights', start: t('16:15'), minutes: 40, cost: 0, owner: 'Ada', tag: 'house' },
      { id: 'tsk_pickup', title: 'Pick up Aunt Ruth from the airport', start: t('17:15'), minutes: 90, cost: 4000, owner: 'You', tag: 'travel' },
      { id: 'tsk_dinner', title: 'Dinner is served', start: t('19:00'), minutes: 120, cost: 0, owner: 'Everyone', locked: true },
    ],
    constraints: [
      { id: 'con_budget', kind: 'budget', text: '₦45,000 left to spend', data: { left: 45000 } },
      { id: 'con_nuts', kind: 'allergy', text: 'Mom is allergic to nuts', data: { who: 'Mom', avoid: 'nuts' } },
      { id: 'con_dinner', kind: 'deadline', text: 'Everything must be ready by 7:00 pm', data: { by: t('19:00') } },
      { id: 'con_tunde', kind: 'window', text: 'Tunde has the car until 4:00 pm', data: { owner: 'Tunde', until: t('16:00'), words: ['drive', 'pick up', 'collect', 'airport'] } },
    ],
    memories: [
      { id: 'mem_nuts', tag: 'health', text: 'Mom is allergic to nuts. Even a little almond flour made her ill in 2019.' },
      { id: 'mem_trifle', tag: 'food', text: 'The fruit trifle we made at home for dessert last year cost ₦6,500, took 40 minutes and nobody left any.' },
      { id: 'mem_bello', tag: 'food', text: 'Mrs Bello on the corner sells a party tray of roast chicken, jollof rice and grilled vegetables for ₦14,000. It feeds twelve as a main dish, has no nuts, and is ready one hour after you call.' },
      { id: 'mem_bisi', tag: 'people', text: 'Auntie Bisi next door has a gas oven that works without power, and a car. She helps for free and loves to be asked.' },
      { id: 'mem_ruth_knee', tag: 'family', text: 'Aunt Ruth has a bad knee. She cannot stand around waiting at the airport.' },
      { id: 'mem_ruth_early', tag: 'family', text: 'Aunt Ruth’s flights often land early. Her number is saved as “Ruth (Loud)”.' },
      { id: 'mem_tunde', tag: 'people', text: 'Tunde has the car until 4 pm, never minds an airport run, and his tank is already full, so it costs nothing.' },
      { id: 'mem_femi', tag: 'food', text: 'Uncle Femi is vegetarian. He was given a bread roll in 2022 and still brings it up.' },
      { id: 'mem_bakery', tag: 'shops', text: 'Mama Ngozi’s bakery sells a sponge cake for ₦7,000. Everything there is made in a kitchen that uses peanuts.' },
      { id: 'mem_market', tag: 'shops', text: 'The market gets impossible after 11 am. Go early or do not go.' },
      { id: 'mem_grandpa', tag: 'family', text: 'Grandpa has to eat by 7:30 pm because of his tablets.' },
      { id: 'mem_power', tag: 'house', text: 'The power usually goes at about 6 pm. The generator needs ₦5,000 of fuel to last the evening.' },
      { id: 'mem_ada', tag: 'people', text: 'Ada is quick and reliable, but do not let her near the oven.' },
      { id: 'mem_lights', tag: 'house', text: 'The lights take twice as long as you think. They always do.' },
    ],
  };
}
