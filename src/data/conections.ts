/**
 * Conections puzzles, in the shape the real game ships: four categories, four
 * words each, easiest first. A puzzle is deterministic from the day, so every
 * reader gets the same board and the shuffle in the page is seeded, not
 * Math.random.
 *
 * The traps are the craft here: most boards hide at least one word that a
 * wrong group would happily claim — HEEL in both chess commands and shoes,
 * GRILL in car parts and cooking, MAMMOTH in rodents and sizes. Groups are
 * written so two answers are never valid at once.
 */
export type ConectionGroup = {
  title: string
  words: [string, string, string, string]
}

export type Conection = {
  groups: [ConectionGroup, ConectionGroup, ConectionGroup, ConectionGroup]
}

export const CONECTIONS: Conection[] = [
  {
    groups: [
      { title: 'KINDS OF STORMS', words: ['SQUALL', 'TORNADO', 'BLIZZARD', 'MONSOON'] },
      { title: 'CHESS PIECES', words: ['ROOK', 'BISHOP', 'PAWN', 'KNIGHT'] },
      { title: 'PARTS OF A SHOE', words: ['TONGUE', 'LACE', 'HEEL', 'SOLE'] },
      { title: '___ CHECK', words: ['REALITY', 'SPELLING', 'BACKGROUND', 'CREDIT'] },
    ],
  },
  {
    groups: [
      { title: 'PLANETS', words: ['VENUS', 'MARS', 'SATURN', 'NEPTUNE'] },
      { title: 'DOG COMMANDS', words: ['SIT', 'STAY', 'HEEL', 'ROLLOVER'] },
      { title: 'SCHOOL SUBJECTS', words: ['ALGEBRA', 'HISTORY', 'CHEMISTRY', 'DRAMA'] },
      { title: '___ PLAN', words: ['GAME', 'LESSON', 'ACTION', 'FLOOR'] },
    ],
  },
  {
    groups: [
      { title: 'SEA CREATURES', words: ['OCTOPUS', 'JELLYFISH', 'STARFISH', 'SEAHORSE'] },
      { title: 'MYTHICAL CREATURES', words: ['DRAGON', 'UNICORN', 'GRIFFIN', 'KRAKEN'] },
      { title: 'SUPERHERO ALTER EGO SURNAMES', words: ['KENT', 'STARK', 'BANNER', 'WAYNE'] },
      { title: 'COFFEE ORDERS', words: ['LATTE', 'MOCHA', 'DRIP', 'ESPRESSO'] },
    ],
  },
  {
    groups: [
      { title: 'SHADES OF GREEN', words: ['EMERALD', 'OLIVE', 'MINT', 'SAGE'] },
      { title: 'SOUNDS A PHONE MAKES', words: ['RING', 'BUZZ', 'CHIME', 'PING'] },
      { title: 'HERBS', words: ['THYME', 'BASIL', 'SAGE', 'MINT'] },
      { title: 'KINDS OF ROLLS', words: ['DRUM', 'SUSHI', 'CINNAMON', 'DINNER'] },
    ],
  },
  {
    groups: [
      { title: 'BOARD GAMES', words: ['CLUE', 'RISK', 'SORRY', 'LIFE'] },
      { title: 'MUSIC GENRES', words: ['JAZZ', 'PUNK', 'FOLK', 'SKA'] },
      { title: 'KINDS OF BOARDS', words: ['SKATE', 'SNOW', 'KEY', 'DIVE'] },
      { title: 'TENNIS CALLS', words: ['ACE', 'FAULT', 'LET', 'DEUCE'] },
    ],
  },
  {
    groups: [
      { title: 'PARTS OF A CAR', words: ['HOOD', 'TRUNK', 'BUMPER', 'GRILL'] },
      { title: 'COOKING METHODS', words: ['ROAST', 'STEAM', 'SAUTE', 'GRILL'] },
      { title: 'SMALL AMOUNTS', words: ['DASH', 'PINCH', 'DROP', 'SPLASH'] },
      { title: 'WAYS TO ORDER EGGS', words: ['POACHED', 'SCRAMBLED', 'FRIED', 'BOILED'] },
    ],
  },
  {
    groups: [
      { title: 'KINDS OF BEANS', words: ['KIDNEY', 'PINTO', 'LIMA', 'JELLY'] },
      { title: 'BOOK GENRES', words: ['MYSTERY', 'ROMANCE', 'HORROR', 'WESTERN'] },
      { title: 'PARTS OF A BOOK', words: ['SPINE', 'INDEX', 'JACKET', 'FOREWORD'] },
      { title: '___ BOOK', words: ['FACE', 'TEXT', 'NOTE', 'PLAY'] },
    ],
  },
  {
    groups: [
      { title: 'OCEANS', words: ['PACIFIC', 'ATLANTIC', 'ARCTIC', 'INDIAN'] },
      { title: 'ZODIAC SIGNS', words: ['LEO', 'ARIES', 'VIRGO', 'PISCES'] },
      { title: 'GEMSTONES', words: ['RUBY', 'OPAL', 'JADE', 'AMBER'] },
      { title: '___ FISH', words: ['SWORD', 'GOLD', 'STAR', 'CLOWN'] },
    ],
  },
  {
    groups: [
      { title: 'KITCHEN APPLIANCES', words: ['BLENDER', 'TOASTER', 'MIXER', 'KETTLE'] },
      { title: 'PARTS OF A HOUSE', words: ['PORCH', 'ATTIC', 'EAVE', 'FLOOR'] },
      { title: 'WAYS TO SAY MOVE', words: ['BUDGE', 'SHIFT', 'RELOCATE', 'STIR'] },
      { title: '___ HOUSE', words: ['LIGHT', 'MOUSE', 'FIRE', 'WORK'] },
    ],
  },
  {
    groups: [
      { title: 'PLAYING CARDS', words: ['HEART', 'SPADE', 'CLUB', 'DIAMOND'] },
      { title: 'DANCE STYLES', words: ['TANGO', 'WALTZ', 'SALSA', 'FLAMENCO'] },
      { title: 'CHIPS AND DIPS', words: ['GUAC', 'HUMMUS', 'QUESO', 'SALSA'] },
      { title: 'WAYS TO SAY COLD', words: ['CHILLY', 'FRIGID', 'FROSTY', 'ICY'] },
    ],
  },
  {
    groups: [
      { title: 'RODENTS', words: ['RAT', 'GERBIL', 'CAPYBARA', 'CHINCHILLA'] },
      { title: 'KEYBOARD KEYS', words: ['SHIFT', 'TAB', 'ESCAPE', 'ENTER'] },
      { title: 'WAYS TO SAY BIG', words: ['HUGE', 'GIANT', 'MAMMOTH', 'TITANIC'] },
      { title: '___ PHONE', words: ['SMART', 'HEAD', 'MICRO', 'HOME'] },
    ],
  },
  {
    groups: [
      { title: 'CANDY', words: ['GUMMY', 'CARAMEL', 'NOUGAT', 'TAFFY'] },
      { title: '___ WAY', words: ['MILKY', 'MID', 'HIGH', 'RUN'] },
      { title: 'UNITS OF TIME', words: ['SECOND', 'MINUTE', 'HOUR', 'DECADE'] },
      { title: 'SECOND ___', words: ['NATURE', 'WIND', 'GUESS', 'HAND'] },
    ],
  },
  {
    groups: [
      { title: 'LAB EQUIPMENT', words: ['BEAKER', 'FLASK', 'GOGGLES', 'FUNNEL'] },
      { title: 'PARTS OF A BICYCLE', words: ['PEDAL', 'SPOKE', 'CHAIN', 'HANDLEBAR'] },
      { title: '___ STICK', words: ['LIP', 'YARD', 'CANDLE', 'JOY'] },
      { title: 'KINDS OF SMELLS', words: ['AROMA', 'STENCH', 'SCENT', 'FRAGRANCE'] },
    ],
  },
  {
    groups: [
      { title: 'NAVIGATION TOOLS', words: ['COMPASS', 'MAP', 'SEXTANT', 'GPS'] },
      { title: 'MATH TERMS', words: ['RADIUS', 'QUOTIENT', 'SUM', 'PRODUCT'] },
      { title: 'SCHOOL SUPPLIES', words: ['ERASER', 'RULER', 'STAPLER', 'PROTRACTOR'] },
      { title: 'THINGS THAT COME IN DOZENS', words: ['EGGS', 'DONUTS', 'ROSES', 'MONTHS'] },
    ],
  },
  {
    groups: [
      { title: 'PIZZA TOPPINGS', words: ['PEPPERONI', 'MUSHROOM', 'OLIVE', 'PINEAPPLE'] },
      { title: 'PARTS OF A MUSHROOM', words: ['CAP', 'GILL', 'STEM', 'SPORE'] },
      { title: 'KINDS OF CAPS', words: ['BOTTLE', 'KNEE', 'GRADUATION', 'DUNCE'] },
      { title: 'WAYS TO SAY SMALL', words: ['TINY', 'WEE', 'PETITE', 'MICROSCOPIC'] },
    ],
  },
  {
    groups: [
      { title: 'GOLF TERMS', words: ['BIRDIE', 'BOGEY', 'EAGLE', 'PAR'] },
      { title: 'BIRDS', words: ['ROBIN', 'SPARROW', 'FALCON', 'PIGEON'] },
      { title: 'PARTS OF A PARAGRAPH', words: ['TOPIC', 'INDENT', 'TRANSITION', 'CONCLUSION'] },
      { title: '___ PARADE', words: ['RAINBOW', 'NEWS', 'DREAM', 'MERMAID'] },
    ],
  },
  {
    groups: [
      { title: 'NUTS', words: ['ALMOND', 'CASHEW', 'PECAN', 'PISTACHIO'] },
      { title: 'TOOLS', words: ['HAMMER', 'WRENCH', 'PLIERS', 'DRILL'] },
      { title: 'BALLET MOVES', words: ['PLIE', 'PIROUETTE', 'ARABESQUE', 'CHASSE'] },
      { title: 'EYE COLORS', words: ['BROWN', 'BLUE', 'GREEN', 'HAZEL'] },
    ],
  },
  {
    groups: [
      { title: 'US COINS', words: ['PENNY', 'NICKEL', 'DIME', 'QUARTER'] },
      { title: 'PARTS OF AN EGG', words: ['YOLK', 'SHELL', 'WHITE', 'MEMBRANE'] },
      { title: 'WAYS TO SAY LOUD', words: ['BLARING', 'THUNDEROUS', 'DEAFENING', 'PIERCING'] },
      { title: 'SEWING SUPPLIES', words: ['NEEDLE', 'THREAD', 'THIMBLE', 'PIN'] },
    ],
  },
  {
    groups: [
      { title: 'MAGIC WORDS', words: ['PRESTO', 'HOCUS', 'SHAZAM', 'ABRA'] },
      { title: 'FASTENERS', words: ['ZIPPER', 'SNAP', 'VELCRO', 'BUCKLE'] },
      { title: 'CAMERA MODES', words: ['PORTRAIT', 'PANORAMA', 'SELFIE', 'BURST'] },
      { title: 'STUDY SESSIONS', words: ['CRAM', 'REVIEW', 'ALL-NIGHTER', 'FLASHCARDS'] },
    ],
  },
  {
    groups: [
      { title: 'SIGNS OF SPRING', words: ['BLOSSOM', 'POLLEN', 'THAW', 'TULIP'] },
      { title: 'EATING UTENSILS', words: ['FORK', 'SPOON', 'CHOPSTICKS', 'SPORK'] },
      { title: 'WAYS TO SAY FREE', words: ['GRATIS', 'COMP', 'PROBONO', 'ONTHEHOUSE'] },
      { title: '___ SPOON', words: ['GREASY', 'LOVING', 'WOODEN', 'SILVER'] },
    ],
  },
]
