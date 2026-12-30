// A few Python beginner lessons so a fresh stack has something to play.
// Multiple choice answers are the text of the right alternative; code
// completion answers are the right words joined without spaces, which is
// what the app sends back.
// `explanations` says, for each wrong alternative, why it doesn't fit: one or
// two calm sentences that don't give the right one away. The right
// alternative has none. The API shows one after a wrong answer.
export const lessonTemplates: Record<string, Record<string, unknown>[]> = {
  python: [
    {
      template_name: 'multiple_choice',
      level: 'beginner',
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
      level: 'beginner',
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
      template_name: 'code_completion_exercise',
      level: 'beginner',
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
      template_name: 'code_completion_exercise',
      level: 'beginner',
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
  ],
};
