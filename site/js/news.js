// The devlog: dated, true, short. `when` hides a post until the game actually has the thing (checked against the live game).
// Newest first. The "what changed" card above these is written by the game itself (changes.js).
export const NEWS = [
  { date: '2026-12-13', tag: 'Pacing', title: 'Gears now come in one signal at a time',
    body: 'Two gears are loose from the start. Then Dispatch picks up a Gear Runner, an Outerscope label safe you have to drill while the horde comes, a gear dropped in a hot zone, and the last one bolted to the Gear Warden. Boost a signal relay and the next one comes in a minute sooner.',
    link: 'site/how-to-play.html#gears' },
  { date: '2026-12-13', tag: 'Balance', title: 'Tuned by a bot that plays the whole night',
    body: 'Our playtest bot runs full 18-minute nights at about 300x speed. Before the pacing pass, bots either escaped in under six minutes or died by four. Now a good run fills the night and extracts around 13 to 15 minutes in.',
    link: 'site/how-to-play.html#measured' },
  { date: '2026-12-13', tag: 'World', title: 'Welcome to Atlanta',
    body: 'Peachtree, Zone 6, Bankhead, West End, Buckhead, Cabbagetown, Buford Hwy and MARTA. It started at the Outerscope Records party in the Spire, and the label execs drink blood now.',
    link: 'site/world.html' },
  { date: '2026-12-13', tag: 'Controls', title: 'Play it on a gamepad', when: (F) => F.wired && F.wired.pad,
    body: 'Any standard controller plays the whole game: sticks to move and aim, triggers to sprint and fire, face buttons for the spells, and the menus follow the d-pad.',
    link: 'site/how-to-play.html#controls' },
  { date: '2026-12-13', tag: 'Cast', title: 'The 48',
    body: 'The story bible now covers every character on the concept sheets: the band, their entourage, the Swap, the dead, the Deluxe, the Outerscope Court and the Terminus pack. Each one is getting a 3D model built from the sheets.',
    link: 'site/bestiary.html#the48' },
];
