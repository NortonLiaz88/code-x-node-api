// What the beginner Python course teaches, in the order it is taught.
// The source is the course map in the code-x repository,
// docs/lessons/python-beginner.md: change it there first, with a teacher, and
// then here. On 2026-12-31 Vitor, the project's teacher, approved the 11
// objectives of units 1 to 3 (S1 to S3, O1 to O4, V1 to V4), and the lessons
// of those units are written for them. The objectives of the other units are
// still a proposal.
// `curriculum` is the topic in CS2023, Software Development Fundamentals,
// unit A. `reading` is the chapter of the textbook the objective follows.
// A lesson names its objective by `id` in its record.
export type LessonObjective = {
  id: string;
  text: string;
  curriculum: string[];
  reading: string[];
};

const TP = (chapter: number) => `Think Python 3e, ch. ${chapter}`;
const IME_ITERATION =
  'Como Pensar como um Cientista da Computação (IME-USP), Mais sobre iteração';
const A = (...topics: number[]) =>
  topics.map((topic) => `CS2023 SDF-A.${topic}`);

export const lessonObjectives: LessonObjective[] = [
  // 1. Show something on the screen
  {
    id: 'S1',
    text: 'Dizer o que um programa com duas ou três linhas de `print` mostra, em ordem',
    curriculum: A(4, 10),
    reading: [TP(2)],
  },
  {
    id: 'S2',
    text: 'Completar um `print` que mostra um texto',
    curriculum: A(4),
    reading: [TP(2)],
  },
  {
    id: 'S3',
    text: 'Dizer o que o `print` mostra com dois valores separados por vírgula',
    curriculum: A(4),
    reading: [TP(2)],
  },
  // 2. Values and operations
  {
    id: 'O1',
    text: 'Diferenciar um texto, um número inteiro e um número decimal, e dar a eles os nomes do Python: `str`, `int`, `float`',
    curriculum: A(1),
    reading: [TP(1)],
  },
  {
    id: 'O2',
    text: 'Calcular o que uma operação mostra, como `2 + 3 * 4`, ou `6 / 2`, que mostra `3.0`',
    curriculum: A(1),
    reading: [TP(1)],
  },
  {
    id: 'O3',
    text: 'Dizer o que o `+` faz com dois números e com dois textos',
    curriculum: A(1),
    reading: [TP(1)],
  },
  {
    id: 'O4',
    text: 'Dizer que o Python para com um erro quando uma operação recebe o tipo de valor que não serve, e achar o motivo na última linha da mensagem',
    curriculum: A(9),
    reading: [TP(1)],
  },
  // 3. Variables
  {
    id: 'V1',
    text: 'Dizer qual valor uma variável guarda depois de cada linha',
    curriculum: A(1, 10),
    reading: [TP(2)],
  },
  {
    id: 'V2',
    text: 'Dizer o que acontece com `y` quando `x` muda depois de `y = x`',
    curriculum: A(1),
    reading: [TP(2)],
  },
  {
    id: 'V3',
    text: 'Acompanhar uma variável que muda a partir do próprio valor, como em `x = x + 1`',
    curriculum: A(1),
    reading: [TP(7)],
  },
  {
    id: 'V4',
    text: 'Escolher um nome que o Python aceita',
    curriculum: A(1),
    reading: [TP(2)],
  },
  // 4. Read what a person types
  {
    id: 'I1',
    text: 'Dizer que o `input` sempre entrega um texto',
    curriculum: A(4),
    reading: [TP(5)],
  },
  {
    id: 'I2',
    text: 'Transformar esse texto em número com `int` ou `float` antes de uma soma',
    curriculum: A(1, 4),
    reading: [TP(1), TP(5)],
  },
  // 5. Decide
  {
    id: 'D1',
    text: 'Dizer se uma comparação é `True` ou `False`, e diferenciar `==` de `=`',
    curriculum: A(1, 2),
    reading: [TP(5)],
  },
  {
    id: 'D2',
    text: 'Dizer quais linhas pertencem a um `if` pelo recuo, e o que roda depois dele',
    curriculum: A(2, 10),
    reading: [TP(5)],
  },
  {
    id: 'D3',
    text: 'Acompanhar `if`, `elif` e `else`',
    curriculum: A(2),
    reading: [TP(5)],
  },
  {
    id: 'D4',
    text: 'Juntar ou inverter condições com `and`, `or` e `not`',
    curriculum: A(2),
    reading: [TP(5)],
  },
  // 6. Repeat a known number of times
  {
    id: 'F1',
    text: 'Dizer quais valores a variável recebe em `for i in range(3)`',
    curriculum: A(2),
    reading: [TP(3)],
  },
  {
    id: 'F2',
    text: 'Acompanhar um total que cresce dentro de um laço',
    curriculum: A(2, 10),
    reading: [TP(7)],
  },
  {
    id: 'F3',
    text: 'Diferenciar, pelo recuo, as linhas que se repetem das que rodam uma vez, depois do laço',
    curriculum: A(2),
    reading: [TP(3)],
  },
  {
    id: 'F4',
    text: 'Acompanhar um laço com um `if` dentro dele',
    curriculum: A(2, 10),
    reading: [TP(7)],
  },
  // 7. Repeat until something changes
  {
    id: 'W1',
    text: 'Dizer quando um `while` para',
    curriculum: A(2),
    reading: [IME_ITERATION],
  },
  {
    id: 'W2',
    text: 'Achar por que um `while` nunca para',
    curriculum: A(2, 9),
    reading: [IME_ITERATION],
  },
];

export const objectiveOf = (id: string) =>
  lessonObjectives.find((objective) => objective.id === id);
