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
// The seed finds a lesson again by its question, so no two may be equal.
// Students get them in this order. The app groups the path by `topic`, so
// lessons of a topic stay together.
export const lessonTemplates: Record<string, Record<string, unknown>[]> = {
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
    },
  ],
};
