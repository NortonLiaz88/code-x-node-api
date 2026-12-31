import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

// Interface for CodeOrganization schema document type
export type CodeOrganizationDocument = Document & CodeOrganization;

@Schema({ versionKey: false })
export class CodeOrganization {
  @Prop({
    type: String,
    required: true,
    description:
      'Este é o enunciado da questão. Diz o que o programa pronto mostra na tela',
  })
  question: string;

  @Prop({
    type: [String],
    required: true,
    description:
      'As linhas do programa, na ordem em que o estudante as vê primeiro: de 3 a 6, nunca em uma ordem certa. O recuo faz parte da linha.',
  })
  code_lines: string[];

  @Prop({
    type: String,
    required: true,
    description: 'O programa pronto: as mesmas linhas, unidas com "\\n"',
  })
  answer: string;

  @Prop({
    type: [String],
    required: false,
    description:
      'Outras ordens igualmente certas, quando duas linhas podem trocar de lugar e o programa mostra o mesmo.',
  })
  other_answers?: string[];

  @Prop({
    type: String,
    required: true,
    description: 'O que o programa pronto mostra, sem a última quebra de linha',
  })
  expected_output: string;

  @Prop({
    type: Object,
    required: false,
    description:
      'O que falta ao programa, pela posição (a partir de 1) da primeira linha fora do lugar, até a penúltima.',
  })
  explanations?: Record<string, string>;
}

export const CodeOrganizationSchema =
  SchemaFactory.createForClass(CodeOrganization);

// Interface for MultipleChoiceExercise schema document type
export type MultipleChoiceExerciseDocument = Document & MultipleChoiceExercise;

@Schema({ versionKey: false })
export class MultipleChoiceExercise {
  @Prop({ type: String, required: true, description: 'Enunciado da questão' })
  question: string;

  @Prop({
    type: String,
    required: false,
    description:
      'Este é o código para este exercício, deve estar em formato markdown',
  })
  code?: string;

  @Prop({
    type: String,
    required: true,
    description: 'Esta é a resposta correta para este exercício',
  })
  answer: string;

  @Prop({
    type: {
      a: { type: String, required: true },
      b: { type: String, required: true },
      c: { type: String, required: true },
      d: { type: String, required: true },
    },
    required: true,
    description: 'Esta é a lista de alternativas para este exercício.',
  })
  alternatives: Record<'a' | 'b' | 'c' | 'd', string>;

  @Prop({
    type: Boolean,
    required: false,
    description:
      'As alternativas são telas que o programa em code poderia mostrar. A certa é o que ele mostra de verdade.',
  })
  options_are_output?: boolean;

  @Prop({
    type: Object,
    required: false,
    description:
      'Por que cada alternativa errada está errada, pela letra. A alternativa certa não tem explicação.',
  })
  explanations?: Partial<Record<'a' | 'b' | 'c' | 'd', string>>;
}

export const MultipleChoiceExerciseSchema = SchemaFactory.createForClass(
  MultipleChoiceExercise,
);

// Interface for CodeCompletionExercise schema document type
export type CodeCompletionExerciseDocument = Document & CodeCompletionExercise;

@Schema({ versionKey: false })
export class CodeCompletionExercise {
  @Prop({
    type: String,
    required: true,
    description: 'Este é o enunciado da questão',
  })
  question: string;

  @Prop({
    type: String,
    required: false,
    description:
      'Este é o código a ser completado. Considere que deve estar em markdown',
  })
  code?: string;

  @Prop({
    type: String,
    required: true,
    description:
      'Este é o trecho correto de código que completa o código requerido',
  })
  answer: string;

  @Prop({
    type: {
      a: { type: String, required: true },
      b: { type: String, required: true },
      c: { type: String, required: true },
      d: { type: String, required: true },
    },
    required: true,
    description:
      'Esta é a lista de alternativas para este exercício, deve conter trechos de código que podem completar o código.',
  })
  alternatives: Record<'a' | 'b' | 'c' | 'd', string>;

  @Prop({
    type: Object,
    required: false,
    description:
      'Por que cada alternativa errada está errada, pela letra. A alternativa certa não tem explicação.',
  })
  explanations?: Partial<Record<'a' | 'b' | 'c' | 'd', string>>;
}

export const CodeCompletionExerciseSchema = SchemaFactory.createForClass(
  CodeCompletionExercise,
);

export type ExplanationStep = {
  // One short line.
  title: string;
  // One or two sentences, up to 160 characters. Code goes between backticks.
  text: string;
  // Markdown, like the code of the other lessons.
  code?: string;
  // What the code prints, without the last line break.
  output?: string;
  // The variables after the code ran, each value as Python's repr shows it.
  variables?: { name: string; value: string }[];
};

// Interface for ExplanationLesson schema document type
export type ExplanationLessonDocument = Document & ExplanationLesson;

// Something to read before the lessons that use it. It has no answer.
@Schema({ versionKey: false })
export class ExplanationLesson {
  @Prop({
    type: String,
    required: true,
    description: 'O título da explicação, que é também o nome dela na trilha',
  })
  question: string;

  @Prop({
    type: [
      {
        title: { type: String, required: true },
        text: { type: String, required: true },
        code: { type: String, required: false },
        output: { type: String, required: false },
        variables: {
          type: [{ name: String, value: String }],
          required: false,
          default: undefined,
        },
      },
    ],
    required: true,
    description: 'De 2 a 4 passos, na ordem em que são lidos',
  })
  steps: ExplanationStep[];
}

export const ExplanationLessonSchema =
  SchemaFactory.createForClass(ExplanationLesson);
