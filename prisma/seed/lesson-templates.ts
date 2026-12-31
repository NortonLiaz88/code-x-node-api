import { Lesson, LessonRecord } from '../../src/lessons/lesson';
import { objectiveOf } from './lesson-objectives';

// A few Python beginner lessons so a fresh stack has something to play.
// Multiple choice answers are the text of the right alternative; code
// completion answers are the right words joined without spaces, which is
// what the app sends back.
// `explanations` says, for each wrong alternative, why it doesn't fit: one or
// two calm sentences that don't give the right one away. The right
// alternative has none. The API shows one after a wrong answer.
// `options_are_output` marks "What does this code show?" lessons: every
// alternative is a screen the program could print, and the app draws it as
// one. A test runs each program and compares what it prints with `answer`.
// `explanation` lessons are read, not answered: 2 to 4 `steps`, each with a
// title, one or two sentences and, when it helps, a program with what it
// prints (`output`) and the variables it leaves (`variables`, as Python's
// repr shows them). They come before the lessons that use what they explain.
// `code_organization` lessons give the lines of a program out of order.
// `answer` is the finished program, and `explanations` says, by the position
// of the first line that isn't in its place, what the program still needs,
// without quoting the line that goes there. A test runs every program here,
// and every other order of the lines, so that only `answer` shows
// `expected_output`.
// Every lesson has a `record`: its objective in the course map
// (lesson-objectives.ts), where that comes from, the mistake behind each
// wrong option, who wrote and who reviewed it, and its status. Students get
// none of it but the status. A mistake is 'unconfirmed' until a catalogue or
// a teacher names it. All of these are drafts: AI wrote them and nobody has
// reviewed them. Only a lesson with status 'official' reaches students in
// production, and a test refuses that status without the approvals
// (src/lessons/lesson-record.ts).
// Change the question, the code, an option or an explanation and the
// record's `version` goes up by one; its `id` never changes.
// The seed finds a lesson again by its question, so no two may be equal.
// Students get them in this order. The app groups the path by `topic`, so
// lessons of a topic stay together.
// What every draft here has in common until someone reviews it.
const draft = (
  id: string,
  objective: string | null,
  step: LessonRecord['step'],
  mistakes: LessonRecord['mistakes'] = {},
): LessonRecord => ({
  id,
  objective,
  step,
  curriculum: objective ? objectiveOf(objective).curriculum : [],
  reading: objective ? objectiveOf(objective).reading : [],
  mistakes,
  writtenBy: 'AI draft',
  reviews: [],
  status: 'draft',
  version: 1,
});

const UNCONFIRMED = 'unconfirmed';

export const lessonTemplates: Record<string, Lesson[]> = {
  python: [
    {
      template_name: 'code_completion_exercise',
      level: 'beginner',
      topic: 'Basic Input/Output',
      question: 'Complete o código para mostrar "Olá" na tela.',
      code: '```python\n____("Olá")\n```',
      answer: 'print',
      alternatives: { a: 'print', b: 'input', c: 'len', d: 'echo' },
      explanations: {
        b: 'input espera a pessoa digitar algo no teclado. A pergunta pede para mostrar um texto na tela.',
        c: 'len conta quantos caracteres um texto tem: para "Olá", o resultado é 3. Ele não mostra o texto na tela.',
        d: 'echo existe em outras linguagens, mas não no Python. Aqui, a função que mostra um texto na tela tem outro nome.',
      },
      record: draft('py-S2-1', 'S2', 'complete', {
        b: UNCONFIRMED,
        c: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
    {
      template_name: 'explanation',
      level: 'beginner',
      topic: 'Variables and Data Types',
      question: 'Uma variável guarda um valor',
      steps: [
        {
          title: 'Guardar um valor',
          text: 'A linha `idade = 18` cria a variável `idade` e guarda nela o valor 18. O sinal `=` quer dizer "guarde".',
          code: '```python\nidade = 18\n```',
          variables: [{ name: 'idade', value: '18' }],
        },
        {
          title: 'Usar o valor guardado',
          text: 'O `print(idade)` mostra o valor que está guardado em `idade`. Na tela aparece 18, e não a palavra idade.',
          code: '```python\nidade = 18\nprint(idade)\n```',
          output: '18',
          variables: [{ name: 'idade', value: '18' }],
        },
        {
          title: 'Mudar o valor',
          text: 'A linha `idade = idade + 1` calcula 18 + 1 e guarda o resultado em `idade`. O valor 18 dá lugar ao 19.',
          code: '```python\nidade = 18\nidade = idade + 1\nprint(idade)\n```',
          output: '19',
          variables: [{ name: 'idade', value: '19' }],
        },
      ],
      record: draft('py-V1-1', 'V1', 'explain'),
    },
    {
      template_name: 'multiple_choice',
      level: 'beginner',
      topic: 'Variables and Data Types',
      question: 'Qual destes é um tipo de dado para números inteiros?',
      answer: 'int',
      alternatives: { a: 'str', b: 'bool', c: 'int', d: 'list' },
      explanations: {
        a: 'str guarda textos, como "Olá" ou "abc". Números inteiros usam outro tipo.',
        b: 'bool guarda só dois valores: True ou False. Para números como 7 ou 120 existe outro tipo.',
        d: 'list guarda vários valores juntos, em sequência. A pergunta pede o tipo de um único número inteiro.',
      },
      record: draft('py-O1-1', 'O1', 'investigate', {
        a: UNCONFIRMED,
        b: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
    {
      template_name: 'multiple_choice',
      level: 'beginner',
      topic: 'Variables and Data Types',
      question: 'O que este código mostra na tela?',
      code: '```python\nx = 2\nprint(x * 3)\n```',
      answer: '6',
      alternatives: { a: '5', b: '6', c: '23', d: 'x * 3' },
      explanations: {
        a: '5 seria o resultado de somar 2 e 3. Neste código, o sinal * faz uma multiplicação.',
        c: '23 apareceria se o código colocasse o 2 e o 3 lado a lado, como textos. Aqui x guarda um número, e o sinal * faz uma conta com ele.',
        d: 'O print não mostra a conta como ela foi escrita. O Python primeiro calcula x * 3 e mostra só o resultado.',
      },
      record: draft('py-O2-1', 'O2', 'predict', {
        a: UNCONFIRMED,
        c: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Variables and Data Types',
      question: 'O que este programa mostra depois que x muda?',
      code: '```python\nx = 5\ny = x\nx = 8\nprint(y)\n```',
      answer: '5',
      alternatives: { a: '5', b: '8', c: 'x', d: '13' },
      explanations: {
        b: 'A linha x = 8 muda só o x. O y guardou o valor que x tinha quando a linha y = x rodou.',
        c: 'O print mostra o valor guardado em y, e não o nome de uma variável.',
        d: 'Não há soma neste programa. Cada linha só guarda um valor em uma variável.',
      },
      record: draft('py-V2-1', 'V2', 'predict', {
        b: 'progmiscon:VariablesHoldExpressions',
        c: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Variables and Data Types',
      question: 'O que este programa mostra com dois textos e o sinal +?',
      code: '```python\na = "2"\nb = "3"\nprint(a + b)\n```',
      answer: '23',
      alternatives: { a: '5', b: '2 + 3', c: '2\n3', d: '23' },
      explanations: {
        a: 'As aspas fazem de "2" e "3" textos, não números. Com textos, o sinal + coloca um depois do outro.',
        b: 'O print não mostra a conta escrita. O Python primeiro resolve a + b e mostra só o resultado.',
        c: 'Só há um print neste programa, e ele mostra o resultado em uma única linha.',
      },
      record: draft('py-O3-1', 'O3', 'predict', {
        a: UNCONFIRMED,
        b: UNCONFIRMED,
        c: UNCONFIRMED,
      }),
    },
    {
      template_name: 'code_organization',
      level: 'beginner',
      topic: 'Variables and Data Types',
      question: 'Coloque as linhas em ordem para o programa mostrar 6 na tela.',
      code_lines: ['print(x)', 'x = x + 1', 'x = 5'],
      answer: 'x = 5\nx = x + 1\nprint(x)',
      expected_output: '6',
      explanations: {
        '1': 'A primeira linha precisa criar a variável x. As outras duas linhas usam o valor que já está guardado nela.',
        '2': 'Com o print logo depois da primeira linha, o programa mostra 5. Para mostrar 6, o valor de x precisa mudar antes do print.',
      },
      record: draft('py-V3-1', 'V3', 'order', {
        '1': UNCONFIRMED,
        '2': UNCONFIRMED,
      }),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Control Structures',
      question: 'O que este programa mostra quando a nota é 7?',
      code: '```python\nnota = 7\nif nota >= 6:\n    print("passou")\nprint("fim")\n```',
      answer: 'passou\nfim',
      alternatives: { a: 'passou', b: 'passou\nfim', c: 'fim', d: '7\nfim' },
      explanations: {
        a: 'A última linha não está dentro do if. Ela roda sempre, com ou sem a condição.',
        c: 'Confira a condição do if. A variável nota vale 7: compare 7 com 6.',
        d: 'O print mostra o texto que está entre aspas. Ele não mostra o valor de nota.',
      },
      record: draft('py-D2-1', 'D2', 'predict', {
        a: UNCONFIRMED,
        c: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
    {
      template_name: 'explanation',
      level: 'beginner',
      topic: 'Control Structures',
      question: 'O for repete linhas',
      steps: [
        {
          title: 'Repetir uma linha',
          text: 'O `for` repete as linhas que estão com recuo abaixo dele. Com `range(3)`, ele repete 3 vezes.',
          code: '```python\nfor i in range(3):\n    print("oi")\n```',
          output: 'oi\noi\noi',
        },
        {
          title: 'A variável do laço',
          text: 'A cada volta, `i` guarda um número novo: primeiro 0, depois 1, depois 2. O `range(3)` começa no 0 e para antes do 3.',
          code: '```python\nfor i in range(3):\n    print(i)\n```',
          output: '0\n1\n2',
          variables: [{ name: 'i', value: '2' }],
        },
        {
          title: 'Uma variável que muda a cada volta',
          text: 'A linha com recuo roda 3 vezes e, em cada volta, soma 10 a `total`. O `print` está sem recuo: ele roda uma vez, depois do laço.',
          code: '```python\ntotal = 0\nfor i in range(3):\n    total = total + 10\nprint(total)\n```',
          output: '30',
          variables: [
            { name: 'total', value: '30' },
            { name: 'i', value: '2' },
          ],
        },
      ],
      record: draft('py-F1-1', 'F1', 'explain'),
    },
    {
      template_name: 'code_completion_exercise',
      level: 'beginner',
      topic: 'Control Structures',
      question: 'Complete o laço para repetir 3 vezes.',
      code: '```python\nfor i in ____(3):\n    print(i)\n```',
      answer: 'range',
      alternatives: { a: 'list', b: 'range', c: 'loop', d: 'repeat' },
      explanations: {
        a: 'list cria uma lista a partir de algo que já tem vários itens. Com o número 3 sozinho, o Python não consegue criar a lista.',
        c: 'loop não é uma função do Python. O laço aqui já é o for; falta a função que gera os números que ele percorre.',
        d: 'repeat não é uma função pronta do Python. Aqui, o for precisa de uma função que gere uma sequência de números.',
      },
      record: draft('py-F1-2', 'F1', 'complete', {
        a: UNCONFIRMED,
        c: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Control Structures',
      question: 'O que este laço mostra na tela?',
      code: '```python\nfor i in range(3):\n    print(i)\n```',
      answer: '0\n1\n2',
      alternatives: { a: '1\n2\n3', b: '0\n1\n2\n3', c: '0\n1\n2', d: '3' },
      explanations: {
        a: 'O range começa a contar do 0, não do 1. Veja qual é o primeiro valor de i.',
        b: 'range(3) para antes do 3. O número entre parênteses não entra na contagem.',
        d: 'O print está dentro do for, então ele roda uma vez em cada volta. Conte quantas voltas o laço dá.',
      },
      record: draft('py-F1-3', 'F1', 'predict', {
        a: UNCONFIRMED,
        b: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
    {
      template_name: 'code_organization',
      level: 'beginner',
      topic: 'Control Structures',
      question:
        'Coloque as linhas em ordem para o programa mostrar 6, a soma de 0, 1, 2 e 3.',
      code_lines: [
        'print(soma)',
        '    soma = soma + i',
        'soma = 0',
        'for i in range(4):',
      ],
      answer: 'soma = 0\nfor i in range(4):\n    soma = soma + i\nprint(soma)',
      expected_output: '6',
      explanations: {
        '1': 'O laço soma números a uma variável. Ela precisa existir, com um valor inicial, antes de o laço começar.',
        '2': 'Depois de criar a variável, vem o laço. A linha do for abre o laço, e a linha com recuo fica logo abaixo dela.',
        '3': 'A linha logo abaixo do for precisa ter recuo: é ela que o laço repete. A linha sem recuo roda uma vez, depois do laço.',
      },
      record: draft('py-F2-1', 'F2', 'order', {
        '1': UNCONFIRMED,
        '2': UNCONFIRMED,
        '3': UNCONFIRMED,
      }),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'intermediate',
      topic: 'Functions and Methods',
      question: 'O que este programa mostra com um print dentro da função?',
      code: '```python\ndef dobro(n):\n    print("calculando")\n    return n * 2\n\nresultado = dobro(4)\nprint(resultado)\n```',
      answer: 'calculando\n8',
      alternatives: {
        a: '8',
        b: 'calculando\n8',
        c: 'calculando',
        d: '8\ncalculando',
      },
      explanations: {
        a: 'A função também tem um print. Ele roda quando dobro(4) é chamada, antes do return.',
        c: 'O return devolve um valor, que fica em resultado. A última linha mostra esse valor.',
        d: 'A função roda inteira antes de resultado receber o valor. Veja qual print acontece primeiro.',
      },
      record: draft('py-int-1', null, 'predict', {
        a: UNCONFIRMED,
        c: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'intermediate',
      topic: 'Arrays and Lists',
      question: 'O que este programa mostra depois do append?',
      code: '```python\na = [1, 2]\nb = a\nb.append(3)\nprint(a)\n```',
      answer: '[1, 2, 3]',
      alternatives: { a: '[1, 2]', b: '[3]', c: '[1, 2, 3]', d: '3' },
      explanations: {
        a: 'A linha b = a não copia a lista. Os dois nomes passam a ser da mesma lista.',
        b: 'O append coloca um item no fim da lista. Os itens que já estavam nela continuam lá.',
        d: 'O print mostra a lista inteira, com colchetes, e não só o último item.',
      },
      record: draft('py-int-2', null, 'predict', {
        a: UNCONFIRMED,
        b: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
  ],
};
