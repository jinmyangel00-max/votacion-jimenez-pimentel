import { getState, commit, ready, newId, generateReceipt } from '../server/store.js';

const FIRST_NAMES = [
  'María', 'José', 'Ana', 'Luis', 'Camila', 'Diego', 'Valeria', 'Sebastián', 'Lucía', 'Mateo',
  'Fernanda', 'Adrián', 'Sofía', 'Carlos', 'Daniela', 'Jorge', 'Paula', 'Miguel', 'Andrea', 'Ricardo',
  'Karla', 'Bruno', 'Nicole', 'Álvaro', 'Renata', 'Iván', 'Gabriela', 'Emilio', 'Mariana', 'Pablo',
  'Alessandra', 'Rodrigo', 'Xiomara', 'Fabián', 'Milagros', 'Cristian', 'Noelia', 'Óscar', 'Bianca', 'Sergio'
];
const LAST_NAMES = [
  'López', 'Ruiz', 'Díaz', 'Ramírez', 'Torres', 'Flores', 'Vargas', 'Castillo', 'Mendoza', 'Rojas',
  'Sánchez', 'Chávez', 'Gutiérrez', 'Paredes', 'Ríos', 'Salazar', 'Córdova', 'Herrera', 'Campos', 'Navarro'
];
const GRADES = ['1', '2', '3', '4', '5'];
const SECTIONS = ['A', 'B', 'C', 'D'];

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

await ready();
const state = getState();
if (state.students.length > 0 || state.votes.length > 0) {
  console.error('El sistema ya tiene datos (estudiantes o votos). El demo solo se ejecuta sobre una base vacía.');
  console.error('Si quieres reiniciar, borra data/election.json con el servidor detenido.');
  process.exit(1);
}

const lists = [
  {
    id: 'lista-1',
    name: 'Lista Unión Estudiantil',
    slogan: 'Juntos por una escuela más grande.',
    color: '#2f6fed',
    candidates: [
      { role: 'Alcalde', name: 'María Fernanda López Ruiz' },
      { role: 'Vicealcalde', name: 'Diego Alonso Ramírez Torres' }
    ]
  },
  {
    id: 'lista-2',
    name: 'Lista Nueva Generación',
    slogan: 'Ideas frescas, resultados reales.',
    color: '#d64545',
    candidates: [
      { role: 'Alcalde', name: 'Camila Valeria Flores Díaz' },
      { role: 'Vicealcalde', name: 'Sebastián Mateo Vargas Ríos' }
    ]
  },
  {
    id: 'lista-3',
    name: 'Lista Voces del Colegio',
    slogan: 'Tu voz, nuestra fuerza.',
    color: '#1f9d63',
    candidates: [
      { role: 'Alcalde', name: 'Lucía Fernanda Mendoza Rojas' },
      { role: 'Vicealcalde', name: 'Adrián José Castillo Paredes' }
    ]
  }
];

const students = [];
let docCounter = 70000001;
for (const grade of GRADES) {
  for (const section of SECTIONS) {
    for (let i = 0; i < 70; i += 1) {
      students.push({
        id: newId(),
        doc: String(docCounter++),
        docKey: String(docCounter - 1),
        name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)} ${pick(LAST_NAMES)}`,
        grade,
        section,
        pin: '',
        votedAt: null,
        voteId: null,
        createdAt: new Date().toISOString()
      });
    }
  }
}

const openedAt = new Date(Date.now() - 3.5 * 60 * 60 * 1000).toISOString();
const votes = [];
const weights = [0.38, 0.34, 0.28];

for (const student of students) {
  if (Math.random() > 0.72) continue;
  const roll = Math.random();
  let listId = lists[2].id;
  if (roll < weights[0]) listId = lists[0].id;
  else if (roll < weights[0] + weights[1]) listId = lists[1].id;
  const at = new Date(Date.now() - Math.random() * 3.2 * 60 * 60 * 1000).toISOString();
  const vote = { id: newId(), studentId: student.id, listId, at, receipt: generateReceipt() };
  votes.push(vote);
  student.votedAt = at;
  student.voteId = vote.id;
}

await commit((s) => {
  s.students = students;
  s.votes = votes;
  s.lists = lists;
  s.election = { status: 'open', openedAt, closedAt: null };
});

console.log(`Demo creado: ${students.length} estudiantes, ${votes.length} votos simulados.`);
console.log('Contraseña del panel: jimenez2026 (o la que hayas definido en ADMIN_PASSWORD).');
