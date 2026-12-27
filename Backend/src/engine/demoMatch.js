// Made-up teams and players for the always-live demo match.
const chargers = [
  'Aarav Menon', 'Rohan Kulkarni', 'Dev Bhatia', 'Kabir Nair', 'Ishaan Rawat', 'Neel Shetty',
  'Arjun Pillai', 'Vivaan Joshi', 'Manav Gill', 'Yash Thakur', 'Zaid Mirza',
];
const falcons = [
  'Sameer Qureshi', 'Nikhil Rao', 'Tarun Bose', 'Farhan Sheikh', 'Aditya Sen', 'Karan Malik',
  'Pranav Iyer', 'Harsh Vora', 'Imran Lodhi', 'Siddharth Roy', 'Omkar Patil',
];

export const demoMatch = {
  id: 'demo',
  name: 'Coastal Chargers vs Desert Falcons',
  maxOvers: 5,
  loops: true, // a new game starts as soon as one ends
  // The last five players bowl one over each.
  teams: [
    { name: 'Coastal Chargers', players: chargers, bowlers: chargers.slice(6) },
    { name: 'Desert Falcons', players: falcons, bowlers: falcons.slice(6) },
  ],
};
