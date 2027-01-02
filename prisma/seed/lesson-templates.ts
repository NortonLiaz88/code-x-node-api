import { Lesson, LessonRecord } from '../../src/lessons/lesson';
import { objectiveOf } from './lesson-objectives';

// The lessons of the Python courses. Units 1 to 3 of the beginner course
// ('On the Screen', 'Values and Operations', 'Variables') are written for the
// objectives a teacher approved; the lessons after them are older drafts,
// to be written again when their unit is made.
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
// repr shows them). A step whose program stops has `error`: the last line of
// the message, exactly as Python writes it, and `output` is then what was
// shown before. They come before the lessons that use what they explain.
// A multiple choice lesson about a program that stops has `expected_error`,
// for the tests only.
// In code completion the app offers every word of every option, split at
// spaces, so an option is one word unless the lesson is about its words.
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
  version = 1,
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
  version,
});

const UNCONFIRMED = 'unconfirmed';

export const lessonTemplates: Record<string, Lesson[]> = {
  python: [
    // Unit 1: show something on the screen.
    {
      template_name: 'explanation',
      level: 'beginner',
      topic: 'On the Screen',
      question: 'O print mostra um texto na tela',
      steps: [
        {
          title: 'Mostrar um texto',
          text: 'A linha `print("Olá")` mostra o texto Olá na tela. O `print` mostra o que está entre os parênteses dele.',
          code: '```python\nprint("Olá")\n```',
          output: 'Olá',
        },
        {
          title: 'As aspas',
          text: 'As aspas marcam onde o texto começa e onde ele termina. Elas não aparecem na tela.',
          code: '```python\nprint("Bom dia")\n```',
          output: 'Bom dia',
        },
        {
          title: 'Duas linhas',
          text: 'O Python executa (roda) as linhas na ordem em que estão escritas, de cima para baixo. Cada `print` mostra o seu texto em uma linha nova da tela.',
          code: '```python\nprint("Olá")\nprint("Bom dia")\n```',
          output: 'Olá\nBom dia',
        },
      ],
      record: draft('py-S2-2', 'S2', 'explain', {}, 2),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'On the Screen',
      question: 'O que este programa mostra com duas linhas de print?',
      code: '```python\nprint("Bom dia")\nprint("Tchau")\n```',
      answer: 'Bom dia\nTchau',
      alternatives: {
        a: 'Tchau\nBom dia',
        b: 'Bom dia Tchau',
        c: 'Bom dia\nTchau',
        d: 'Tchau',
      },
      explanations: {
        a: 'O Python roda as linhas de cima para baixo. Veja qual print está escrito primeiro no programa.',
        b: 'Cada print termina a sua linha na tela. O print seguinte começa em uma linha nova.',
        d: 'O segundo print não apaga o que o primeiro mostrou. O que já apareceu na tela continua lá.',
      },
      record: draft('py-S1-1', 'S1', 'predict', {
        a: UNCONFIRMED,
        b: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
    {
      template_name: 'code_organization',
      level: 'beginner',
      topic: 'On the Screen',
      question:
        'Coloque as linhas em ordem para o programa mostrar segunda, depois terça, depois quarta.',
      code_lines: ['print("quarta")', 'print("segunda")', 'print("terça")'],
      answer: 'print("segunda")\nprint("terça")\nprint("quarta")',
      expected_output: 'segunda\nterça\nquarta',
      explanations: {
        '1': 'A primeira linha do programa é a primeira que aparece na tela. Veja qual texto a pergunta pede primeiro.',
        '2': 'A segunda linha do programa é a segunda que aparece na tela. Veja qual texto a pergunta pede depois do primeiro.',
      },
      record: draft('py-S1-2', 'S1', 'order', {
        '1': UNCONFIRMED,
        '2': UNCONFIRMED,
      }),
    },
    {
      template_name: 'multiple_choice',
      level: 'beginner',
      topic: 'On the Screen',
      question: 'Qual destas linhas mostra o texto Olá na tela?',
      answer: 'print("Olá")',
      alternatives: {
        a: 'print = "Olá"',
        b: 'print(Olá)',
        c: '"Olá"',
        d: 'print("Olá")',
      },
      explanations: {
        a: 'Com o sinal =, esta linha não mostra nada na tela. O print mostra o que está entre os parênteses dele.',
        b: 'Sem aspas, o Python não entende Olá como um texto. Ele procura algo com o nome Olá, não encontra, e para com um erro.',
        c: 'Em um programa, um texto sozinho em uma linha não aparece na tela. Falta o print: é ele que mostra o texto.',
      },
      record: draft(
        'py-S2-3',
        'S2',
        'investigate',
        {
          a: 'usp:P_OF5',
          b: 'teacher:Vitor',
          c: UNCONFIRMED,
        },
        2,
      ),
    },
    {
      template_name: 'code_completion_exercise',
      level: 'beginner',
      topic: 'On the Screen',
      question: 'Complete o código para mostrar o texto Tchau na tela.',
      code: '```python\nprint(____)\n```',
      answer: '"Tchau"',
      alternatives: { a: 'Tchau', b: '"Tchau"', c: '"Tchau', d: '(Tchau)' },
      explanations: {
        a: 'Sem aspas, o Python não entende Tchau como um texto. Ele procura algo com o nome Tchau, não encontra, e para com um erro.',
        c: 'As aspas do começo marcam onde o texto começa. Aqui falta marcar onde ele termina, e o Python mostra um erro.',
        d: 'Os parênteses do print já estão no código. Mais um par de parênteses não transforma Tchau em um texto.',
      },
      record: draft(
        'py-S2-4',
        'S2',
        'complete',
        {
          a: 'teacher:Vitor',
          c: UNCONFIRMED,
          d: 'usp:OF2',
        },
        2,
      ),
    },
    {
      template_name: 'explanation',
      level: 'beginner',
      topic: 'On the Screen',
      question: 'O print com dois valores',
      steps: [
        {
          title: 'Dois valores em um print',
          text: 'Um `print` pode mostrar mais de um valor, como dois textos. Os valores ficam entre os parênteses, separados por uma vírgula.',
          code: '```python\nprint("Bom", "dia")\n```',
          output: 'Bom dia',
        },
        {
          title: 'O espaço entre os valores',
          text: 'Na tela, o `print` coloca um espaço entre os dois valores, na mesma linha. A vírgula não aparece.',
          code: '```python\nprint("Nota:", "oito")\n```',
          output: 'Nota: oito',
        },
        {
          title: 'Um número não usa aspas',
          text: 'Um valor também pode ser um número. O número 8 é escrito sem aspas; o texto `"Nota:"` fica entre aspas.',
          code: '```python\nprint("Nota:", 8)\n```',
          output: 'Nota: 8',
        },
      ],
      record: draft('py-S3-1', 'S3', 'explain', {}, 2),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'On the Screen',
      question: 'O que este programa mostra com uma vírgula dentro do print?',
      code: '```python\nprint("Preço:", 12)\n```',
      answer: 'Preço: 12',
      alternatives: {
        a: 'Preço: 12',
        b: 'Preço:12',
        c: 'Preço:, 12',
        d: 'Preço:\n12',
      },
      explanations: {
        b: 'O print coloca um espaço entre os valores que a vírgula separa. Na tela, há um espaço entre eles.',
        c: 'A vírgula separa os valores dentro do print. Ela faz parte do código e não aparece na tela.',
        d: 'Um único print mostra todos os seus valores na mesma linha. Uma linha nova começa só no print seguinte.',
      },
      record: draft(
        'py-S3-2',
        'S3',
        'predict',
        {
          b: UNCONFIRMED,
          c: UNCONFIRMED,
          d: UNCONFIRMED,
        },
        2,
      ),
    },
    {
      template_name: 'multiple_choice',
      level: 'beginner',
      topic: 'On the Screen',
      question: 'Qual destas linhas mostra Idade: 20 na tela?',
      answer: 'print("Idade:", 20)',
      alternatives: {
        a: 'print("Idade:" 20)',
        b: 'print("Idade:, 20")',
        c: 'print("Idade:", 20)',
        d: 'print("Idade:"), 20',
      },
      explanations: {
        a: 'Entre os dois valores falta o sinal que separa um do outro. Sem ele, o Python mostra um erro.',
        b: 'Aqui a vírgula está dentro das aspas, então ela faz parte do texto e aparece na tela.',
        d: 'O parêntese fecha o print antes do número. O print mostra só o que está entre os parênteses dele.',
      },
      record: draft(
        'py-S3-3',
        'S3',
        'investigate',
        {
          a: 'usp:OF4',
          b: UNCONFIRMED,
          d: UNCONFIRMED,
        },
        2,
      ),
    },
    // Unit 2: values and operations.
    {
      template_name: 'explanation',
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'Três tipos de valor',
      steps: [
        {
          title: 'Texto',
          text: 'Um texto fica entre aspas, como `"Ana"`. No Python, o tipo dos textos se chama `str`.',
          code: '```python\nprint("Ana")\n```',
          output: 'Ana',
        },
        {
          title: 'Número inteiro',
          text: 'Um número inteiro é escrito só com algarismos, como `7` ou `120`. No Python, o tipo dos números inteiros se chama `int`.',
          code: '```python\nprint(120)\n```',
          output: '120',
        },
        {
          title: 'Número decimal',
          text: 'Um número decimal tem um ponto no lugar da vírgula que se usa no Brasil: `2.5`, e não 2,5. No Python, o tipo dos números decimais se chama `float`.',
          code: '```python\nprint(2.5)\n```',
          output: '2.5',
        },
        {
          title: 'Um número entre aspas',
          text: 'Com aspas, `"7"` é um texto (`str`), e não um número. Na tela, `"7"` e `7` aparecem iguais; no programa, são valores de tipos diferentes.',
          code: '```python\nprint("7")\nprint(7)\n```',
          output: '7\n7',
        },
      ],
      record: draft('py-O1-2', 'O1', 'explain'),
    },
    {
      template_name: 'multiple_choice',
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'Qual destas opções é um texto (str) para o Python?',
      answer: '"20"',
      alternatives: { a: '20', b: '"20"', c: '2.0', d: 'vinte' },
      explanations: {
        a: 'Sem aspas, 20 é um número inteiro. O tipo dele é int.',
        c: 'Com o ponto, 2.0 é um número decimal. O tipo dele é float.',
        d: 'Sem aspas, o Python entende vinte como um nome, e não como um texto.',
      },
      record: draft(
        'py-O1-3',
        'O1',
        'investigate',
        {
          a: 'sorva:160',
          c: UNCONFIRMED,
          d: UNCONFIRMED,
        },
        2,
      ),
    },
    {
      template_name: 'multiple_choice',
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'No Python, qual é o nome do tipo do valor 7.0?',
      answer: 'float',
      alternatives: { a: 'float', b: 'int', c: 'decimal', d: 'str' },
      explanations: {
        b: 'O tipo int é o dos números inteiros, escritos só com algarismos. Veja o que há entre o 7 e o 0.',
        c: 'A palavra decimal é do português. A pergunta pede o nome que o Python usa.',
        d: 'O tipo str é o dos textos, que ficam entre aspas. Aqui não há aspas.',
      },
      record: draft('py-O1-5', 'O1', 'investigate', {
        b: UNCONFIRMED,
        c: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'O que este programa mostra com uma vírgula entre o 2 e o 5?',
      code: '```python\nprint(2,5)\n```',
      answer: '2 5',
      alternatives: { a: '2,5', b: '2.5', c: '25', d: '2 5' },
      explanations: {
        a: 'No Python, a vírgula separa dois valores dentro do print. Ela não aparece na tela.',
        b: 'O Python não troca a vírgula por um ponto. Para ele, a vírgula separa dois valores: aqui, dois números inteiros.',
        c: 'O print coloca um espaço entre os valores que a vírgula separa. Na tela, há um espaço entre eles.',
      },
      record: draft(
        'py-O1-4',
        'O1',
        'predict',
        {
          a: UNCONFIRMED,
          b: UNCONFIRMED,
          c: UNCONFIRMED,
        },
        2,
      ),
    },
    {
      template_name: 'explanation',
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'As contas no Python',
      steps: [
        {
          title: 'Os sinais das contas',
          text: 'O Python faz contas com `+` (soma), `-` (subtração), `*` (multiplicação) e `/` (divisão). O `print` mostra o resultado da conta.',
          code: '```python\nprint(7 + 3)\nprint(7 - 3)\nprint(7 * 3)\n```',
          output: '10\n4\n21',
        },
        {
          title: 'A divisão dá um número decimal',
          text: 'O resultado de `/` é sempre um número decimal (`float`), também quando a divisão é exata: `6 / 2` mostra 3.0.',
          code: '```python\nprint(6 / 2)\n```',
          output: '3.0',
        },
        {
          title: 'A ordem das contas',
          text: 'Como na matemática, o Python faz primeiro `*` e `/`, e depois `+` e `-`. Em `1 + 2 * 5`, ele calcula `2 * 5` e depois soma 1.',
          code: '```python\nprint(1 + 2 * 5)\n```',
          output: '11',
        },
        {
          title: 'O + com dois textos',
          text: 'Com dois textos, o `+` não faz uma soma: ele junta os dois, um logo depois do outro, sem espaço.',
          code: '```python\nprint("Ana" + "Lima")\n```',
          output: 'AnaLima',
        },
      ],
      record: draft('py-O2-2', 'O2', 'explain'),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'O que este programa mostra com uma soma e uma multiplicação?',
      code: '```python\nprint(2 + 3 * 4)\n```',
      answer: '14',
      alternatives: { a: '14', b: '20', c: '9', d: '2 + 3 * 4' },
      explanations: {
        b: 'Nesta conta, o Python não começa pelo sinal que está mais à esquerda. Veja qual dos dois sinais ele resolve primeiro.',
        c: 'O sinal * faz uma multiplicação, e não uma soma. Só o sinal + soma.',
        d: 'O print não mostra a conta como ela foi escrita. O Python calcula a conta e mostra só o resultado.',
      },
      record: draft(
        'py-O2-3',
        'O2',
        'predict',
        {
          b: UNCONFIRMED,
          c: UNCONFIRMED,
          d: UNCONFIRMED,
        },
        2,
      ),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'O que este programa mostra com uma divisão exata?',
      code: '```python\nprint(8 / 2)\n```',
      answer: '4.0',
      alternatives: { a: '4', b: '4.0', c: '8 / 2', d: '4,0' },
      explanations: {
        a: 'O resultado de / é sempre um número decimal. Veja como o Python escreve um número decimal na tela.',
        c: 'O print não mostra a conta como ela foi escrita. O Python calcula a conta e mostra só o resultado.',
        d: 'O Python escreve os números decimais com um ponto, e não com uma vírgula.',
      },
      record: draft(
        'py-O2-4',
        'O2',
        'predict',
        {
          a: UNCONFIRMED,
          c: UNCONFIRMED,
          d: UNCONFIRMED,
        },
        2,
      ),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'O que este programa mostra com a conta entre aspas?',
      code: '```python\nprint("2 + 3")\n```',
      answer: '2 + 3',
      alternatives: { a: '5', b: '"2 + 3"', c: '2 + 3', d: '23' },
      explanations: {
        a: 'O Python só faz uma conta com números. Veja o que as aspas fazem com o que está dentro delas.',
        b: 'As aspas marcam onde o texto começa e onde ele termina. Elas não aparecem na tela.',
        d: 'Aqui há um texto só. O sinal + está dentro das aspas, então ele não junta dois textos.',
      },
      record: draft('py-O1-6', 'O1', 'predict', {
        a: UNCONFIRMED,
        b: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
    {
      template_name: 'code_completion_exercise',
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'Complete o código para o programa mostrar 12 na tela.',
      code: '```python\nprint(6 ____ 2)\n```',
      answer: '*',
      alternatives: { a: 'x', b: '*', c: '/', d: '-' },
      explanations: {
        a: 'No Python, o sinal da multiplicação não é a letra x. Com ela, o Python mostra um erro.',
        c: 'Com /, o programa divide 6 por 2 e mostra 3.0. A pergunta pede outro resultado.',
        d: 'Com -, o programa subtrai 2 de 6 e mostra 4. A pergunta pede outro resultado.',
      },
      record: draft(
        'py-O2-5',
        'O2',
        'complete',
        {
          a: 'usp:P_AE2',
          c: 'usp:P_AE2',
          d: 'usp:P_AE2',
        },
        2,
      ),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'O que este programa mostra com dois textos e o sinal +?',
      code: '```python\nprint("2" + "3")\n```',
      answer: '23',
      alternatives: { a: '5', b: '2 + 3', c: '2 3', d: '23' },
      explanations: {
        a: 'Entre aspas, "2" e "3" são textos, e não números. Com dois textos, o sinal + não faz uma soma.',
        b: 'O print não mostra a conta como ela foi escrita. O Python resolve o + e mostra só o resultado.',
        c: 'O print coloca um espaço entre valores separados por uma vírgula. Este programa não tem vírgula entre os dois textos.',
      },
      record: draft(
        'py-O3-1',
        'O3',
        'predict',
        { a: 'sorva:160', b: UNCONFIRMED, c: UNCONFIRMED },
        3,
      ),
    },
    {
      template_name: 'multiple_choice',
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'Qual destas linhas mostra 5 na tela?',
      answer: 'print(2 + 3)',
      alternatives: {
        a: 'print("2" + "3")',
        b: 'print("2 + 3")',
        c: 'print(2 + 3)',
        d: 'print("2", "3")',
      },
      explanations: {
        a: 'Entre aspas, 2 e 3 são textos. Com dois textos, o sinal + junta um logo depois do outro.',
        b: 'Tudo o que está entre as aspas é um texto só. O Python mostra o texto como está escrito, sem fazer a conta.',
        d: 'A vírgula separa dois valores, e o print mostra os dois com um espaço entre eles. Nenhuma conta é feita.',
      },
      record: draft('py-O3-2', 'O3', 'investigate', {
        a: 'sorva:160',
        b: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
    {
      template_name: 'explanation',
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'Quando o Python para com um erro',
      steps: [
        {
          title: 'Uma conta que o Python não faz',
          text: 'O `+` soma dois números ou junta dois textos. Com um texto e um número, o Python para e mostra um erro: só é possível juntar `str` com `str`.',
          code: '```python\nprint("5" + 2)\n```',
          error: 'TypeError: can only concatenate str (not "int") to str',
        },
        {
          title: 'A última linha da mensagem',
          text: 'A mensagem vem em inglês. A última linha diz o nome do erro, `TypeError` (erro de tipo), e o motivo: a conta recebeu um `str` e um `int`.',
          code: '```python\nprint("5" + 2)\n```',
          error: 'TypeError: can only concatenate str (not "int") to str',
        },
        {
          title: 'O programa para na linha deste erro',
          text: 'O que as linhas anteriores mostraram continua na tela. As linhas que vêm depois do erro não rodam.',
          code: '```python\nprint("Início")\nprint("5" + 2)\nprint("Fim")\n```',
          output: 'Início',
          error: 'TypeError: can only concatenate str (not "int") to str',
        },
      ],
      record: draft('py-O4-1', 'O4', 'explain', {}, 2),
    },
    {
      template_name: 'multiple_choice',
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'O que acontece quando este programa roda?',
      code: '```python\nprint("10" + 5)\n```',
      expected_error: 'TypeError: can only concatenate str (not "int") to str',
      answer: 'O programa para e mostra um erro de tipo',
      alternatives: {
        a: 'O programa mostra 15 na tela',
        b: 'O programa mostra 105 na tela',
        c: 'O programa para e mostra um erro de tipo',
        d: 'O programa mostra 10 na tela e depois para com um erro',
      },
      explanations: {
        a: 'Entre aspas, "10" é um texto, e não um número. O Python só transforma um texto em número quando o programa pede.',
        b: 'O Python só transforma o número 5 em texto quando o programa pede. O sinal + junta só dois textos.',
        d: 'O Python calcula a conta inteira antes de mostrar o resultado. Aqui, a conta não tem um resultado para mostrar.',
      },
      record: draft(
        'py-O4-2',
        'O4',
        'predict',
        {
          a: 'sorva:160',
          b: 'progmiscon:PlusConcatenatesNumbers',
          d: UNCONFIRMED,
        },
        2,
      ),
    },
    {
      template_name: 'multiple_choice',
      level: 'beginner',
      topic: 'Values and Operations',
      question:
        "Este programa parou com um erro. A última linha da mensagem é: TypeError: unsupported operand type(s) for -: 'str' and 'int'. O que essa linha diz?",
      code: '```python\nprint("8" - 3)\n```',
      expected_error:
        "TypeError: unsupported operand type(s) for -: 'str' and 'int'",
      answer: 'A conta recebeu um texto e um número inteiro',
      alternatives: {
        a: 'A conta recebeu um texto e um número inteiro',
        b: 'A conta deu um resultado menor que zero',
        c: 'O nome print foi escrito com uma letra trocada',
        d: 'O Python não conhece o sinal de subtração',
      },
      explanations: {
        b: 'O sinal - na mensagem é o sinal da conta que o programa pediu. A conta não foi feita, então não há resultado.',
        c: 'A palavra TypeError quer dizer erro de tipo. A mensagem não cita o print.',
        d: 'O Python conhece o sinal de subtração: com dois números, ele faz a conta. Veja os tipos que a mensagem cita depois do sinal.',
      },
      record: draft(
        'py-O4-3',
        'O4',
        'investigate',
        {
          b: UNCONFIRMED,
          c: UNCONFIRMED,
          d: UNCONFIRMED,
        },
        2,
      ),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Values and Operations',
      question: 'O que este programa mostra com um texto e uma conta?',
      code: '```python\nprint("Total:", 2 + 3)\n```',
      answer: 'Total: 5',
      alternatives: {
        a: 'Total: 5',
        b: 'Total: 23',
        c: 'Total:5',
        d: 'Total: 2 + 3',
      },
      explanations: {
        b: 'O 2 e o 3 estão sem aspas, então são números. Com dois números, o sinal + faz uma soma.',
        c: 'O print coloca um espaço entre os valores que a vírgula separa. Na tela, há um espaço entre eles.',
        d: 'O Python calcula a conta antes de mostrar. Na tela aparece o resultado, e não a conta escrita.',
      },
      record: draft(
        'py-O2-6',
        'O2',
        'look-back',
        {
          b: UNCONFIRMED,
          c: UNCONFIRMED,
          d: UNCONFIRMED,
        },
        2,
      ),
    },
    // Unit 3: variables.
    {
      template_name: 'explanation',
      level: 'beginner',
      topic: 'Variables',
      question: 'Uma variável guarda um valor',
      steps: [
        {
          title: 'Guardar um valor',
          text: 'A linha `idade = 18` cria a variável `idade` e guarda nela o valor 18. No Python, o sinal `=` quer dizer "guarde".',
          code: '```python\nidade = 18\n```',
          variables: [{ name: 'idade', value: '18' }],
        },
        {
          title: 'Usar o valor guardado',
          text: 'O `print(idade)` mostra o valor guardado em `idade`: 18, e não a palavra idade. A variável precisa ser criada antes da linha que usa o valor dela.',
          code: '```python\nidade = 18\nprint(idade)\n```',
          output: '18',
          variables: [{ name: 'idade', value: '18' }],
        },
        {
          title: 'Guardar outro valor',
          text: 'Uma variável guarda um valor de cada vez. Depois da linha `idade = 19`, o valor 18 não está mais guardado.',
          code: '```python\nidade = 18\nidade = 19\nprint(idade)\n```',
          output: '19',
          variables: [{ name: 'idade', value: '19' }],
        },
      ],
      record: draft('py-V1-1', 'V1', 'explain', {}, 3),
    },
    {
      template_name: 'multiple_choice',
      level: 'beginner',
      topic: 'Variables',
      question: 'O que a linha nota = 8 faz?',
      answer: 'Guarda o valor 8 em nota',
      alternatives: {
        a: 'Mostra o valor 8 na tela',
        b: 'Compara nota com o valor 8',
        c: 'Guarda o valor 8 em nota',
        d: 'Diz que nota é sempre igual a 8',
      },
      explanations: {
        a: 'Quem mostra um valor na tela é o print. Esta linha não tem print.',
        b: 'Esta linha não faz uma comparação: ela não responde se nota e 8 são iguais. No Python, o sinal = tem outro uso.',
        d: 'O Python executa esta linha uma vez. Uma linha que vem depois pode mudar o que está em nota.',
      },
      record: draft(
        'py-V1-2',
        'V1',
        'investigate',
        {
          a: UNCONFIRMED,
          b: 'progmiscon:AssignCompares',
          d: UNCONFIRMED,
        },
        2,
      ),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Variables',
      question: 'O que este programa mostra com duas variáveis?',
      code: '```python\nnota = 6\nfaltas = 2\nnota = 9\nprint(nota, faltas)\n```',
      answer: '9 2',
      alternatives: { a: '6 2', b: '9 2', c: '15 2', d: '6 9 2' },
      explanations: {
        a: 'A terceira linha guarda um valor novo em nota. O print vem depois dela.',
        c: 'A terceira linha não faz uma soma. Ela guarda um valor no lugar do que estava em nota.',
        d: 'Uma variável guarda um valor de cada vez. Quando ela recebe um valor novo, o anterior deixa de estar guardado.',
      },
      record: draft('py-V1-3', 'V1', 'predict', {
        a: UNCONFIRMED,
        c: UNCONFIRMED,
        d: 'sorva:9',
      }),
    },
    {
      template_name: 'code_organization',
      level: 'beginner',
      topic: 'Variables',
      question:
        'Coloque as linhas em ordem para o programa mostrar Ana 20 na tela.',
      code_lines: ['print(nome, idade)', 'idade = 20', 'nome = "Ana"'],
      answer: 'nome = "Ana"\nidade = 20\nprint(nome, idade)',
      other_answers: ['idade = 20\nnome = "Ana"\nprint(nome, idade)'],
      expected_output: 'Ana 20',
      explanations: {
        '1': 'O print usa as duas variáveis. Uma variável precisa ser criada antes da linha que usa o valor dela.',
        '2': 'A segunda linha já usa as duas variáveis, mas só uma delas foi criada até ali.',
      },
      record: draft('py-V1-4', 'V1', 'order', {
        '1': 'usp:V1',
        '2': 'usp:V1',
      }),
    },
    {
      template_name: 'explanation',
      level: 'beginner',
      topic: 'Variables',
      question: 'O valor de uma variável em outra',
      steps: [
        {
          title: 'Guardar o valor de outra variável',
          text: 'A linha `inicio = pontos` guarda em `inicio` o valor que `pontos` tem quando a linha roda: 3. As duas variáveis ficam com o valor 3.',
          code: '```python\npontos = 3\ninicio = pontos\n```',
          variables: [
            { name: 'pontos', value: '3' },
            { name: 'inicio', value: '3' },
          ],
        },
        {
          title: 'Uma das variáveis muda',
          text: 'A linha `pontos = 7` muda só a variável `pontos`. A variável `inicio` continua com o valor 3: ela não muda quando a outra muda.',
          code: '```python\npontos = 3\ninicio = pontos\npontos = 7\nprint(inicio)\n```',
          output: '3',
          variables: [
            { name: 'pontos', value: '7' },
            { name: 'inicio', value: '3' },
          ],
        },
      ],
      record: draft('py-V2-2', 'V2', 'explain', {}, 2),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Variables',
      question: 'O que este programa mostra depois que x muda?',
      code: '```python\nx = 5\ny = x\nx = 8\nprint(y)\n```',
      answer: '5',
      alternatives: { a: '5', b: '8', c: '5 8', d: '13' },
      explanations: {
        b: 'A linha x = 8 muda só o x. Veja qual valor x tinha quando a linha y = x rodou.',
        c: 'Uma variável guarda um valor de cada vez. O print mostra só o valor que está em y.',
        d: 'Neste programa não há soma. As três primeiras linhas guardam um valor em uma variável.',
      },
      record: draft(
        'py-V2-1',
        'V2',
        'predict',
        {
          b: 'progmiscon:VariablesHoldExpressions',
          c: UNCONFIRMED,
          d: UNCONFIRMED,
        },
        3,
      ),
    },
    {
      template_name: 'multiple_choice',
      level: 'beginner',
      topic: 'Variables',
      question: 'Quais valores x e y guardam no fim deste programa?',
      code: '```python\nx = 2\ny = x\nx = 6\n```',
      answer: 'x guarda 6 e y guarda 2',
      alternatives: {
        a: 'x guarda 6 e y guarda 6',
        b: 'x guarda 2 e y guarda 2',
        c: 'x guarda 6 e y guarda 2',
        d: 'x guarda 2 e y guarda 6',
      },
      explanations: {
        a: 'A última linha muda só o x. O y recebeu um valor antes dessa linha, e não muda quando o x muda.',
        b: 'A última linha guarda um valor novo em x. O valor que x tinha antes deixa de estar guardado.',
        d: 'A variável que recebe o valor é a que está à esquerda do sinal =. A linha y = x guarda um valor em y, e não em x.',
      },
      record: draft(
        'py-V2-3',
        'V2',
        'investigate',
        {
          a: 'progmiscon:VariablesHoldExpressions',
          b: UNCONFIRMED,
          d: UNCONFIRMED,
        },
        2,
      ),
    },
    {
      template_name: 'explanation',
      level: 'beginner',
      topic: 'Variables',
      question: 'Uma variável muda a partir do próprio valor',
      steps: [
        {
          title: 'Primeiro a conta, depois guardar',
          text: 'Na linha `idade = idade + 1`, o Python primeiro calcula `idade + 1` com o valor atual, 18. Depois guarda o resultado, 19, em `idade`.',
          code: '```python\nidade = 18\nidade = idade + 1\nprint(idade)\n```',
          output: '19',
          variables: [{ name: 'idade', value: '19' }],
        },
        {
          title: 'Mudar duas vezes',
          text: 'Cada linha usa o valor que a variável tem naquele momento. Aqui, `pontos` passa de 10 para 15, e depois de 15 para 30.',
          code: '```python\npontos = 10\npontos = pontos + 5\npontos = pontos * 2\nprint(pontos)\n```',
          output: '30',
          variables: [{ name: 'pontos', value: '30' }],
        },
      ],
      record: draft('py-V3-2', 'V3', 'explain'),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Variables',
      question: 'O que este programa mostra quando a variável muda duas vezes?',
      code: '```python\nsaldo = 50\nsaldo = saldo - 20\nsaldo = saldo + 5\nprint(saldo)\n```',
      answer: '35',
      alternatives: { a: '50', b: '30', c: '55', d: '35' },
      explanations: {
        a: 'A segunda e a terceira linha guardam um valor novo em saldo. O print mostra o valor que está guardado no fim.',
        b: 'Depois da segunda linha ainda há a terceira, que também muda o saldo. Ela roda antes do print.',
        c: 'A terceira linha usa o valor que saldo tem naquele momento. A segunda linha já tinha mudado esse valor.',
      },
      record: draft('py-V3-3', 'V3', 'predict', {
        a: UNCONFIRMED,
        b: UNCONFIRMED,
        c: UNCONFIRMED,
      }),
    },
    {
      template_name: 'code_organization',
      level: 'beginner',
      topic: 'Variables',
      question: 'Coloque as linhas em ordem para o programa mostrar 6 na tela.',
      code_lines: ['print(x)', 'x = x + 1', 'x = 5'],
      answer: 'x = 5\nx = x + 1\nprint(x)',
      expected_output: '6',
      explanations: {
        '1': 'A primeira linha precisa criar a variável x. As outras duas linhas usam o valor que já está guardado nela.',
        '2': 'Com o print logo depois da primeira linha, o programa mostra 5. Para mostrar 6, o valor de x precisa mudar antes do print.',
      },
      record: draft('py-V3-1', 'V3', 'order', {
        '1': 'usp:V1',
        '2': UNCONFIRMED,
      }),
    },
    {
      template_name: 'explanation',
      level: 'beginner',
      topic: 'Variables',
      question: 'Nomes de variáveis',
      steps: [
        {
          title: 'O que um nome pode ter',
          text: 'Um nome de variável pode ter letras, algarismos e o sinal `_`. Ele não pode ter espaço: `nota_final` é um nome; `nota final` não é.',
          code: '```python\nnota_final = 9\nprint(nota_final)\n```',
          output: '9',
          variables: [{ name: 'nota_final', value: '9' }],
        },
        {
          title: 'O começo do nome',
          text: 'Um nome não pode começar com um algarismo. O Python aceita `nota2`, e não aceita `2nota`.',
          code: '```python\nnota2 = 7\nprint(nota2)\n```',
          output: '7',
          variables: [{ name: 'nota2', value: '7' }],
        },
        {
          title: 'Palavras reservadas',
          text: 'O Python reserva algumas palavras, como `class`. Com uma delas no lugar do nome, o programa não começa: aparece um erro de sintaxe (`SyntaxError`).',
          code: '```python\nclass = 5\n```',
          error: 'SyntaxError: invalid syntax',
        },
        {
          title: 'Maiúsculas e minúsculas',
          text: 'Para o Python, `Nota` e `nota` são dois nomes diferentes. Cada um é uma variável, com o seu valor.',
          code: '```python\nnota = 8\nNota = 5\nprint(nota, Nota)\n```',
          output: '8 5',
          variables: [
            { name: 'nota', value: '8' },
            { name: 'Nota', value: '5' },
          ],
        },
      ],
      record: draft('py-V4-1', 'V4', 'explain', {}, 2),
    },
    {
      template_name: 'multiple_choice',
      level: 'beginner',
      topic: 'Variables',
      question: 'Qual destes nomes de variável o Python aceita?',
      answer: 'nota_2',
      alternatives: { a: '2nota', b: 'nota 2', c: 'class', d: 'nota_2' },
      explanations: {
        a: 'Um nome não pode começar com um algarismo. O algarismo pode vir depois de uma letra.',
        b: 'Um nome não pode ter espaço. Com o espaço, o Python entende duas coisas separadas.',
        c: 'A palavra class é reservada pelo Python para outro uso. Ela não pode ser o nome de uma variável.',
      },
      record: draft('py-V4-2', 'V4', 'investigate', {
        a: UNCONFIRMED,
        b: UNCONFIRMED,
        c: 'progmiscon:NoReservedWords',
      }),
    },
    {
      template_name: 'code_completion_exercise',
      level: 'beginner',
      topic: 'Variables',
      question:
        'Complete o código com um nome de variável que o Python aceita.',
      code: '```python\n____ = 4.5\n```',
      answer: 'peso_total',
      alternatives: {
        a: 'peso-total',
        b: 'peso_total',
        c: '2peso',
        d: 'class',
      },
      explanations: {
        a: 'O sinal - é o sinal da subtração. O Python entende peso-total como uma conta entre dois nomes, e não como um nome só.',
        c: 'Um nome não pode começar com um algarismo. O algarismo pode vir depois de uma letra.',
        d: 'A palavra class é reservada pelo Python para outro uso. Ela não pode ser o nome de uma variável.',
      },
      record: draft(
        'py-V4-3',
        'V4',
        'complete',
        {
          a: UNCONFIRMED,
          c: UNCONFIRMED,
          d: 'usp:P_V2',
        },
        2,
      ),
    },
    {
      template_name: 'multiple_choice',
      options_are_output: true,
      level: 'beginner',
      topic: 'Variables',
      question: 'O que este programa mostra com um custo e uma quantidade?',
      code: '```python\ncusto = 4\nquantidade = 3\ntotal = custo * quantidade\nprint("Total:", total)\n```',
      answer: 'Total: 12',
      alternatives: {
        a: 'Total: 7',
        b: 'Total: 4 * 3',
        c: 'Total:12',
        d: 'Total: 12',
      },
      explanations: {
        a: 'O sinal * faz uma multiplicação, e não uma soma. Veja qual conta a terceira linha pede.',
        b: 'A variável total não guarda a conta. Ela guarda o resultado, que o Python calcula quando a terceira linha roda.',
        c: 'O print coloca um espaço entre os valores que a vírgula separa. Na tela, há um espaço entre eles.',
      },
      record: draft(
        'py-V1-5',
        'V1',
        'look-back',
        {
          a: UNCONFIRMED,
          b: 'progmiscon:VariablesHoldExpressions',
          c: UNCONFIRMED,
        },
        2,
      ),
    },
    // The lessons of the units that are not made yet, as they were.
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
        a: 'sorva:24',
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
        a: 'progmiscon:AssignmentCopiesObject',
        b: UNCONFIRMED,
        d: UNCONFIRMED,
      }),
    },
  ],
};
