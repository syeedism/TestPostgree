/** Quiz for the maintenance screen. The right answer is written first and never sent until the player has answered. */
/** Points for the 1st, 2nd, 3rd... right answer in a row; the last value repeats. A wrong answer starts again. */
export const STREAK_POINTS = [4, 6, 8, 10, 12];
export const quizPoints = (streak: number) => STREAK_POINTS[Math.min(streak, STREAK_POINTS.length - 1)];

export const QUESTIONS: [string, string, string, string, string][] = [
  ['Which planet is known as the Red Planet?', 'Mars', 'Venus', 'Jupiter', 'Saturn'],
  ['Which is the largest ocean?', 'Pacific', 'Atlantic', 'Indian', 'Arctic'],
  ['How many cards are in a standard deck without jokers?', '52', '48', '54', '50'],
  ['What is the capital of Japan?', 'Tokyo', 'Osaka', 'Kyoto', 'Nagoya'],
  ['Which animal is the fastest on land?', 'Cheetah', 'Lion', 'Horse', 'Antelope'],
  ['What is 7 × 8?', '56', '54', '64', '48'],
  ['Which metal is liquid at room temperature?', 'Mercury', 'Iron', 'Silver', 'Copper'],
  ['How many continents are there?', '7', '5', '6', '8'],
  ['Which gas do plants take in from the air?', 'Carbon dioxide', 'Oxygen', 'Helium', 'Hydrogen'],
  ['What is the capital of Australia?', 'Canberra', 'Sydney', 'Melbourne', 'Perth'],
  ['In which sport is a shuttlecock used?', 'Badminton', 'Tennis', 'Squash', 'Cricket'],
  ['How many players does a football (soccer) team have on the pitch?', '11', '10', '9', '12'],
  ['Which is the longest river in South America?', 'Amazon', 'Paraná', 'Orinoco', 'Magdalena'],
  ['What is the chemical symbol for gold?', 'Au', 'Ag', 'Gd', 'Go'],
  ['Which country gave the Statue of Liberty to the USA?', 'France', 'Spain', 'Italy', 'Britain'],
  ['What is the largest mammal?', 'Blue whale', 'Elephant', 'Giraffe', 'Hippopotamus'],
  ['How many sides does a hexagon have?', '6', '5', '7', '8'],
  ['Which planet is closest to the Sun?', 'Mercury', 'Venus', 'Earth', 'Mars'],
  ['What is the capital of Egypt?', 'Cairo', 'Alexandria', 'Giza', 'Luxor'],
  ['At what temperature does water boil at sea level?', '100 °C', '90 °C', '80 °C', '120 °C'],
  ['Which is the highest mountain above sea level?', 'Everest', 'K2', 'Kilimanjaro', 'Denali'],
  ['In poker, which hand is highest?', 'Royal flush', 'Four of a kind', 'Full house', 'Straight'],
  ['What colour do you get by mixing blue and yellow paint?', 'Green', 'Purple', 'Orange', 'Brown'],
  ['How many minutes are in a day?', '1,440', '1,240', '1,640', '2,400'],
  ['Which organ pumps blood?', 'Heart', 'Liver', 'Lung', 'Kidney'],
  ['Which country is famous for the pyramids of Giza?', 'Egypt', 'Mexico', 'Peru', 'Greece'],
  ['What is the capital of Canada?', 'Ottawa', 'Toronto', 'Vancouver', 'Montreal'],
  ['Which is the smallest prime number?', '2', '1', '3', '5'],
  ['What do bees make?', 'Honey', 'Silk', 'Milk', 'Wool'],
  ['Which instrument usually has 88 keys?', 'Piano', 'Organ', 'Accordion', 'Harp'],
  ['Which crypto was created first?', 'Bitcoin', 'Ethereum', 'Litecoin', 'Dogecoin'],
  ['What is the capital of Cyprus?', 'Nicosia', 'Limassol', 'Larnaca', 'Paphos'],
  ['How many strings does a standard guitar have?', '6', '4', '5', '7'],
  ['Which is the largest hot desert?', 'Sahara', 'Gobi', 'Kalahari', 'Thar'],
  ['What is 15% of 200?', '30', '15', '20', '35'],
  ['Which animal is called the ship of the desert?', 'Camel', 'Donkey', 'Horse', 'Ox'],
  ['How many rings are on the Olympic flag?', '5', '4', '6', '7'],
  ['Which language has the most native speakers?', 'Mandarin Chinese', 'English', 'Arabic', 'French'],
  ['What is frozen water called?', 'Ice', 'Steam', 'Dew', 'Fog'],
  ['In chess, which piece moves in an L shape?', 'Knight', 'Bishop', 'Rook', 'Queen'],
];

/** Shuffled choices for one question, plus where the right one ended up. */
export function buildQuestion(index: number, randomInt: (n: number) => number) {
  const [question, ...answers] = QUESTIONS[index];
  const order = [0, 1, 2, 3];
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { question, choices: order.map((i) => answers[i]), correct: order.indexOf(0) };
}
