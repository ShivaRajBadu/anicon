// Which click sound an icon makes. A sound that fits what the icon shows comes first: a
// camera clicks its shutter, a coin chimes, a pen scribbles. An icon with no sound of
// its own takes the one that fits its motion.
//
// A pair of words is tried before single words (`lock-open` unlocks). After that the first
// word of the name that has a sound decides, so every `file-…` icon rustles like paper
// and every `message-…` icon sounds like a message, whatever was added to it.

// sound: the words (or pairs of words) in an icon name that ask for it.
const BY_WORD = {
  unlock: 'unlock lock-open keyhole-open',
  lock: 'lock padlock keyhole key vault',
  ring: 'phone alarm telephone',
  ding: 'bell concierge bike bicycle notification',
  alert: 'alert warning exclamation siren ban hazard sos',
  success: 'check checks checkbox checklist verified',
  coin: 'coin coins dollar euro pound yen rupee ruble bitcoin currency cent franc lira peso won shekel piggy cash banknote banknotes wallet receipt moneybag pig-money',
  shutter: 'camera aperture webcam screenshot capture photo polaroid',
  zap: 'zap bolt lightning plug charging electric',
  drop: 'droplet droplets drop raindrop rain drizzle faucet bath pool wash ripple',
  beat: 'heart hearts heartbeat pulse activity stethoscope',
  scribble: 'pen pencil pencils edit signature brush paintbrush highlighter highlight eraser writing ballpen',
  trash: 'trash delete bin garbage',
  sparkle: 'sparkles sparkle wand magic star stars gem diamond crown confetti firework fireworks award trophy medal',
  boing: 'ball basketball football volleyball tennis baseball spring trampoline bounce',
  horn: 'car truck bus taxi van tractor caravan train tram scooter motorbike ambulance firetruck bulldozer forklift',
  chirp: 'bird dove owl twitter',
  pluck: 'music guitar piano playlist headphones headset disc vinyl metronome eighth-note eighth-notes',
  knock: 'hammer gavel axe pickaxe door drum drumstick anvil',
  message: 'message messages chat speech bubble',
  paper: 'file files document page newspaper clipboard note notes notepad sticky scroll book books notebook mail mails envelope article news',
  beep: 'scan barcode qr qrcode nfc contactless',
  blip: 'bot robot cpu microchip ai binary gamepad joystick',
  clink: 'wine beer glass martini cocktail champagne cup mug bottle milk',
  ratchet: 'cog settings wrench tool tools screwdriver',
  ticktock: 'clock timer watch hourglass stopwatch history time hour hours',
  click: 'mouse pointer cursor click switch lightbulb bulb lamp flashlight power keyboard calculator',
  whoosh: 'send plane rocket share forward export upload wind fan air',
  swoop: 'download import inbox',
  rattle: 'dice dices die',
};

// sound: the motions it goes with. A motion that is not listed pops.
const BY_MOTION = {
  ding: 'ring',
  sparkle: 'twinkle',
  beat: 'beat',
  whoosh: 'spin spin-pop roll flip flip-y through drive slide',
  rattle: 'shake wiggle',
  wobble: 'jelly sway swing float drift flicker squeeze',
  click: 'press tap',
  tick: 'draw nudge write grow-x grow-y fall rise fade blink flash burst search lift',
};

// An icon whose name means something else here than its words say.
const BY_NAME = {
  bolt: 'ratchet', // the hex bolt; in every other name a bolt is lightning
};

// A word can sit in a name that means something else: a baseball hat is not a ball.
// Next to one of these words, the word asks for no sound.
const NOT_WITH = {
  ball: ['christmas', 'crystal', 'wrecking'],
  baseball: ['hat'],
  football: ['goal', 'helmet'],
  tennis: ['racket'],
  fan: ['handheld'],
  disc: ['slot', 'golf'],
  bus: ['topology'],
  star: ['topology'],
  drop: ['drag'],
  bell: ['curve'],
  binary: ['non'],
  bubble: ['tea', 'chart'],
  tools: ['kitchen'],
};

const index = (table) => new Map(Object.entries(table).flatMap(([sound, words]) => words.split(' ').map((word) => [word, sound])));
const WORDS = index(BY_WORD);
const MOTIONS = index(BY_MOTION);

/** The sound of the icon called `name` that plays `motion`. */
export function soundOf(name, motion) {
  if (Object.hasOwn(BY_NAME, name)) return BY_NAME[name];
  const words = name.split('-');
  // An icon that shows something switched off sounds like a switch going off.
  if (words.includes('off')) return 'down';
  const pairs = words.slice(1).map((word, i) => `${words[i]}-${word}`);
  for (const word of [...pairs, ...words]) {
    if (WORDS.has(word) && !NOT_WITH[word]?.some((other) => words.includes(other))) return WORDS.get(word);
  }
  return MOTIONS.get(motion) || 'pop';
}
